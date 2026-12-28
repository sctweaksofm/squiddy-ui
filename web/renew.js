const $ = id => document.getElementById(id);

let basePlans = [];
let defaultProPlans = [];
let proPlans = [];
let proPricePerPhone = 15;
let proTiers = { single: 15, starter: 10, fleet: 8, enterprise: 6 };
let configured = false;
let cryptoConfigured = false;
let stripeConfigured = false;
let activeMode = 'base'; // 'base' | 'pro'
let inspectedInfo = null;
let fleetPhones = [];
const selectedProIds = new Set();
const extraRawKeys = new Map(); // licenseId -> rawKey
let activePromo = null;
let promoAlreadyUsed = false;

function evaluateActivePromo({ isPro, isLifetime }) {
  if (!activePromo) return { applies: false, pct: 0, reason: '' };
  if (activePromo.applyTo === 'first_only' && promoAlreadyUsed) {
    return { applies: false, pct: 0, reason: `Code ${activePromo.code} is first-payment only and was already used on this account.` };
  }
  if (activePromo.productScope === 'base_only' && isPro) {
    return { applies: false, pct: 0, reason: `Code ${activePromo.code} applies to Squiddy Base plans only (switch to Renew Base tab).` };
  }
  if (activePromo.productScope === 'pro_only' && !isPro) {
    return { applies: false, pct: 0, reason: `Code ${activePromo.code} applies to Squiddy Pro only (switch to Squiddy Pro tab).` };
  }
  if (activePromo.planScope === 'monthly_only' && isLifetime) {
    return { applies: false, pct: 0, reason: `Code ${activePromo.code} applies to Monthly / Timed plans only (not Lifetime).` };
  }
  if (activePromo.planScope === 'lifetime_only' && !isLifetime) {
    return { applies: false, pct: 0, reason: `Code ${activePromo.code} applies to Lifetime upgrades only (choose Upgrade to Lifetime).` };
  }
  return { applies: true, pct: Number(activePromo.percentOff || 0), reason: '' };
}

function calcDiscounted(grossUSD, evalRes) {
  const gross = Number(grossUSD || 0);
  if (!evalRes || !evalRes.applies || !(evalRes.pct > 0) || !(gross > 0)) {
    return { gross, paid: gross, saved: 0, applied: false, pct: 0 };
  }
  const grossCents = Math.round(gross * 100);
  const discCents = Math.round((grossCents * evalRes.pct) / 100);
  const paidCents = Math.max(100, grossCents - discCents);
  const actualSaved = Math.max(0, grossCents - paidCents);
  return {
    gross,
    paid: paidCents / 100,
    saved: actualSaved / 100,
    applied: actualSaved > 0,
    pct: evalRes.pct,
  };
}

function renderPromoFeedback(customError = '', ctxOverride = null) {
  const fb = $('promo-feedback');
  const clearBtn = $('promo-clear-btn');
  const applyBtn = $('promo-apply-btn');
  if (clearBtn) clearBtn.hidden = !activePromo;
  if (applyBtn) applyBtn.textContent = activePromo ? 'Update' : 'Apply';
  if (!fb) return;
  if (customError) {
    fb.textContent = customError;
    fb.className = 'renew-promo-feedback is-error';
    fb.hidden = false;
    return;
  }
  if (!activePromo) {
    fb.textContent = '';
    fb.className = 'renew-promo-feedback muted';
    fb.hidden = true;
    return;
  }
  const rawVal = $('renew-months')?.value || '1';
  const isPro = ctxOverride ? ctxOverride.isPro : activeMode === 'pro';
  const isLifetime = ctxOverride ? ctxOverride.isLifetime : (activeMode === 'base' && rawVal === 'lifetime');
  const ev = evaluateActivePromo({ isPro, isLifetime });
  if (ev.applies) {
    const recurNote = activePromo.applyTo === 'every_payment' ? 'every payment' : 'first payment only';
    fb.textContent = `✓ ${activePromo.code} applied — ${activePromo.percentOff}% OFF (${recurNote}) · ${activePromo.summary}`;
    fb.className = 'renew-promo-feedback is-ok';
  } else {
    fb.textContent = `Code ${activePromo.code} active (${activePromo.summary}) — ${ev.reason}`;
    fb.className = 'renew-promo-feedback is-warn';
  }
  fb.hidden = false;
}

async function applyPromoCode(rawCode, { silent = false } = {}) {
  const input = $('promo-code-input');
  const code = String(rawCode ?? input?.value ?? '').trim().toUpperCase();
  if (!code) {
    activePromo = null;
    promoAlreadyUsed = false;
    renderPromoFeedback(silent ? '' : 'Enter a discount code first.');
    updateSummary();
    return false;
  }
  if (input) input.value = code;
  const applyBtn = $('promo-apply-btn');
  if (applyBtn) applyBtn.disabled = true;
  if (!silent) renderPromoFeedback('');
  try {
    const key = ($('renew-key')?.value || '').trim();
    const res = await fetch('/api/promo-validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, key: key || undefined }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok || !data.promo) {
      activePromo = null;
      promoAlreadyUsed = false;
      renderPromoFeedback(data.error || 'Discount code is invalid or expired.');
      updateSummary();
      return false;
    }
    activePromo = data.promo;
    promoAlreadyUsed = Boolean(data.alreadyUsedByBuyer);
    renderPromoFeedback('');
    updateSummary();
    return true;
  } catch {
    if (!silent) renderPromoFeedback('Could not validate discount code right now.');
    return false;
  } finally {
    if (applyBtn) applyBtn.disabled = false;
  }
}

function fmtPrice(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '$0';
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

function proUnitFor(n) {
  const count = Math.max(1, Number(n) || 1);
  if (count >= 10) return Number(proTiers.enterprise ?? 6);
  if (count >= 4) return Number(proTiers.fleet ?? 8);
  if (count >= 2) return Number(proTiers.starter ?? 10);
  return Number(proTiers.single ?? 15);
}

function tierSummaryText() {
  return `${fmtPrice(proTiers.single)} (1) · ${fmtPrice(proTiers.starter)} (2–3) · ${fmtPrice(proTiers.fleet)} (4–9) · ${fmtPrice(proTiers.enterprise)} (10+)`;
}

function computeSelectedProContext() {
  const selectedCount = selectedProIds.size;
  let otherActivePro = 0;
  for (const ph of fleetPhones) {
    if (!selectedProIds.has(ph.id) && ph.proPaidActive && ph.status !== 'expired' && ph.status !== 'revoked') {
      otherActivePro += 1;
    }
  }
  const tierCount = selectedCount > 0
    ? Math.max(selectedCount, otherActivePro + selectedCount)
    : Math.max(1, otherActivePro + 1);
  const billCount = Math.max(1, selectedCount);
  const unit = proUnitFor(tierCount);
  return { selectedCount, otherActivePro, tierCount, billCount, unit };
}

function buildProPlans(tierCount, billCount) {
  const unit = proUnitFor(tierCount);
  const monthly = Math.round(unit * billCount * 100) / 100;
  const scope = billCount > 1 ? ` · ${billCount} phones (${fmtPrice(unit)}/ph)` : '';
  return [
    { months: 1, days: 30, unitPrice: unit, devices: billCount, label: `1 Month Pro${scope} (30 days)`, price: monthly },
    { months: 3, days: 90, unitPrice: unit, devices: billCount, label: `3 Months Pro${scope} (90 days · 20% off)`, price: Math.round(monthly * 3 * 0.80 * 100) / 100 },
    { months: 6, days: 180, unitPrice: unit, devices: billCount, label: `6 Months Pro${scope} (180 days · 25% off)`, price: Math.round(monthly * 6 * 0.75 * 100) / 100 },
  ];
}

function currentPlans() {
  return activeMode === 'pro' ? proPlans : basePlans;
}

function populateDurations() {
  const list = currentPlans();
  const select = $('renew-months');
  const prev = select.value || '1';
  select.replaceChildren(...list.map(p => {
    const opt = document.createElement('option');
    opt.value = String(p.months);
    opt.textContent = `${p.label} — ${fmtPrice(p.price)} USD`;
    if (String(p.months) === prev) opt.selected = true;
    return opt;
  }));
}

function renderFleetPicker() {
  const picker = $('pro-fleet-picker');
  const listEl = $('pro-fleet-list');
  const summaryEl = $('pro-fleet-summary');
  if (!picker || !listEl) return;

  const showPicker = activeMode === 'pro' && Boolean(inspectedInfo) && fleetPhones.length > 0;
  picker.hidden = !showPicker;
  if (!showPicker) return;

  listEl.replaceChildren(...fleetPhones.map(ph => {
    const eligible = ph.canUpgradePro !== false;
    const checked = eligible && selectedProIds.has(ph.id);

    const row = document.createElement('label');
    row.className = 'pro-fleet-row' + (checked ? ' is-checked' : '') + (!eligible ? ' is-disabled' : '');

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'pro-fleet-check';
    cb.checked = checked;
    cb.disabled = !eligible;
    cb.addEventListener('change', () => {
      if (cb.checked) selectedProIds.add(ph.id);
      else selectedProIds.delete(ph.id);
      refreshProSelection();
    });

    const info = document.createElement('div');
    info.className = 'pro-fleet-info';

    const keyLine = document.createElement('span');
    keyLine.className = 'pro-fleet-key';
    const baseTag = ph.lifetime ? 'Lifetime' : 'Monthly';
    keyLine.textContent = ph.note ? `${ph.note} · ${ph.maskedKey}` : `${ph.maskedKey} (${baseTag})`;

    const metaLine = document.createElement('span');
    metaLine.className = 'pro-fleet-meta';
    if (!eligible) {
      metaLine.textContent = ph.status === 'expired' ? 'Expired base — renew base license first' : `Not eligible (${ph.status})`;
    } else if (ph.proPaidActive) {
      metaLine.textContent = `${baseTag} · Pro active (${ph.proDaysRemaining || 0}d left — extends +30d/mo)`;
    } else {
      metaLine.textContent = `${baseTag} · Standard`;
    }

    info.append(keyLine, metaLine);

    const badge = document.createElement('span');
    badge.className = ph.proPaidActive ? 'pro-chip' : 'badge';
    badge.textContent = ph.proPaidActive ? 'PRO' : (eligible ? 'STD' : ph.status);

    row.append(cb, info, badge);
    return row;
  }));

  const ctx = computeSelectedProContext();
  if (summaryEl) {
    if (ctx.selectedCount === 0) {
      summaryEl.textContent = '0 phones selected';
    } else {
      const monthlyTotal = Math.round(ctx.unit * ctx.selectedCount * 100) / 100;
      const phWord = ctx.selectedCount === 1 ? 'phone' : 'phones';
      const ratePart = ctx.selectedCount > 1 || ctx.tierCount > 1 ? ` (${fmtPrice(ctx.unit)}/ph)` : '';
      summaryEl.textContent = `${ctx.selectedCount} ${phWord} · ${fmtPrice(monthlyTotal)}/mo${ratePart}`;
    }
  }
}

function refreshProSelection() {
  const tierChip = $('pro-tier-chip');
  if (inspectedInfo) {
    const ctx = computeSelectedProContext();
    proPricePerPhone = ctx.unit;
    proPlans = buildProPlans(ctx.tierCount, ctx.billCount);
    if (tierChip) {
      tierChip.textContent = ctx.tierCount >= 2
        ? `${fmtPrice(ctx.unit)}/mo · ${ctx.tierCount}-Pro volume rate`
        : tierSummaryText();
    }
  } else {
    proPlans = defaultProPlans.slice();
    proPricePerPhone = Number(proTiers.single || 15);
    if (tierChip) tierChip.textContent = tierSummaryText();
  }
  renderFleetPicker();
  populateDurations();
  updateSummary();
}

function setMode(mode) {
  activeMode = mode === 'pro' ? 'pro' : 'base';
  $('tab-base').classList.toggle('is-active', activeMode === 'base');
  $('tab-base').setAttribute('aria-selected', activeMode === 'base' ? 'true' : 'false');
  $('tab-pro').classList.toggle('is-active', activeMode === 'pro');
  $('tab-pro').setAttribute('aria-selected', activeMode === 'pro' ? 'true' : 'false');
  $('pro-perks').hidden = activeMode !== 'pro';
  $('duration-label').firstChild.textContent = activeMode === 'pro' ? 'Squiddy Pro Duration' : 'Base Renewal Duration';
  refreshProSelection();
}

function updateSummary() {
  const list = currentPlans();
  const rawVal = $('renew-months').value || '1';
  const isLifetimeUpgrade = activeMode === 'base' && rawVal === 'lifetime';
  const months = isLifetimeUpgrade ? 'lifetime' : Number(rawVal || 1);
  const plan = list.find(p => String(p.months) === String(months)) || list[0];
  if (!plan) return;
  const isPro = activeMode === 'pro';
  const revokedBlocked = inspectedInfo?.status === 'revoked';
  const baseLifetimeBlocked = !isPro && inspectedInfo?.lifetime;
  const hasEligibleFleet = fleetPhones.some(p => p.canUpgradePro !== false);
  const proNoneSelected = isPro && Boolean(inspectedInfo) && hasEligibleFleet && selectedProIds.size === 0;
  const proBaseBlocked = isPro && Boolean(inspectedInfo) && !hasEligibleFleet && inspectedInfo.canUpgradePro === false;
  const checkoutBlocked = revokedBlocked || baseLifetimeBlocked || proBaseBlocked || proNoneSelected;

  const ctx = inspectedInfo ? computeSelectedProContext() : { selectedCount: 1, tierCount: 1, billCount: 1, unit: proPricePerPhone };
  const phoneLabel = ctx.billCount > 1 ? ` · ${ctx.billCount} phones` : '';
  const promoEval = evaluateActivePromo({ isPro, isLifetime: isLifetimeUpgrade });
  const priceCalc = calcDiscounted(plan.price, promoEval);
  const effectivePrice = priceCalc.paid;
  const promoRecurFirst = priceCalc.applied && activePromo?.applyTo === 'first_only' && months === 1 && !isLifetimeUpgrade;
  const promoPriceLabel = priceCalc.applied
    ? `${fmtPrice(effectivePrice)} (was ${fmtPrice(priceCalc.gross)} · −${priceCalc.pct}% with ${activePromo.code})`
    : fmtPrice(plan.price);
  renderPromoFeedback('', { isPro, isLifetime: isLifetimeUpgrade });

  const cardBtn = $('renew-card');
  const cryptoBtn = $('renew-submit');
  if (cardBtn) {
    cardBtn.hidden = !stripeConfigured || checkoutBlocked;
    cardBtn.classList.toggle('btn-pro', isPro);
    if (stripeConfigured) {
      cardBtn.textContent = isLifetimeUpgrade
        ? `Pay ${fmtPrice(effectivePrice)} once · Card / Apple Pay (Upgrade to Lifetime) ↗`
        : months === 1
          ? promoRecurFirst
            ? `Pay ${fmtPrice(effectivePrice)} 1st mo (then ${fmtPrice(priceCalc.gross)}/mo) · Card / Apple Pay ↗`
            : `Pay ${fmtPrice(effectivePrice)}${isPro ? '/mo' : ''} · Card / Apple Pay (${isPro ? `Squiddy Pro${phoneLabel} ` : ''}Auto-Renew) ↗`
          : `Pay ${fmtPrice(effectivePrice)} · Card / Apple Pay (${isPro ? `Squiddy Pro${phoneLabel} ` : ''}One-Time) ↗`;
    }
  }
  if (cryptoBtn) {
    if (!configured) {
      cryptoBtn.hidden = false;
      cryptoBtn.textContent = isPro ? 'Upgrade via @sctweaksinfo on Telegram ↗' : 'Renew via @sctweaksinfo on Telegram ↗';
    } else {
      cryptoBtn.hidden = !cryptoConfigured || checkoutBlocked;
      cryptoBtn.textContent = isLifetimeUpgrade
        ? `Pay ${fmtPrice(effectivePrice)} once · Crypto (Upgrade to Lifetime) ↗`
        : `Pay ${fmtPrice(effectivePrice)} · Crypto (${isPro ? `Squiddy Pro${phoneLabel} · ` : ''}+${plan.days}d) ↗`;
      cryptoBtn.classList.toggle('quiet', stripeConfigured && cryptoConfigured);
    }
  }
  if (revokedBlocked) {
    $('plan-summary').textContent = 'This license key has been revoked and cannot be renewed or upgraded. Contact @sctweaksinfo on Telegram if you need help.';
    return;
  }
  if (proBaseBlocked) {
    $('plan-summary').textContent = inspectedInfo.status === 'suspended'
      ? 'This license is currently paused — contact @sctweaksinfo before adding Squiddy Pro.'
      : 'Your base Squiddy license is expired. Switch to the Renew Base tab to renew your base license first, then add Squiddy Pro!';
    return;
  }
  if (proNoneSelected) {
    $('plan-summary').textContent = 'Check at least one phone in the list above to calculate your Squiddy Pro total and continue to checkout.';
    return;
  }
  if (baseLifetimeBlocked) {
    $('plan-summary').textContent = 'This is a Lifetime license — your base iPhone app never expires and never needs renewal. Switch to the Squiddy Pro tab to add Cloud Transfer, PC Studio & AI / MCP!';
    return;
  }
  if (!configured) {
    $('plan-summary').textContent = isLifetimeUpgrade
      ? `Total: ${promoPriceLabel} USD once · Upgrade your existing key to Lifetime via @sctweaksinfo.`
      : `Total: ${promoPriceLabel} USD (+${plan.days} days) · Direct Telegram checkout via @sctweaksinfo.`;
  } else if (isLifetimeUpgrade) {
    $('plan-summary').textContent = `Total: ${promoPriceLabel} USD once · Converts your EXACT SAME license key to Lifetime (never expires, zero containers lost). Any active Monthly base card auto-renew on this key stops automatically.`;
  } else if (isPro) {
    const rateNote = ctx.billCount > 1
      ? ` (${ctx.billCount} phones × ${fmtPrice(ctx.unit)}/mo)`
      : (ctx.tierCount >= 2 ? ` (${ctx.tierCount}-Pro volume rate: ${fmtPrice(ctx.unit)}/mo)` : '');
    const recurTail = promoRecurFirst ? ` · then ${fmtPrice(priceCalc.gross)}/mo from month 2` : '';
    $('plan-summary').textContent = stripeConfigured && months === 1
      ? `Total: ${promoPriceLabel}${priceCalc.applied ? '' : '/mo'}${rateNote}${recurTail} · Squiddy Pro unlocks Cloud Transfer, up to 60 FPS PC Studio, AI / MCP, Multi-Wall, VA Team & Drive. Downgrade anytime — your base licenses stay active.`
      : `Total: ${promoPriceLabel} USD${rateNote} · Adds +${plan.days} days of Squiddy Pro on ${ctx.billCount === 1 ? 'the selected phone' : `all ${ctx.billCount} selected phones`} immediately on confirmation.`;
  } else if (stripeConfigured && months === 1) {
    const recurTail = promoRecurFirst ? ` (then ${fmtPrice(priceCalc.gross)}/mo from month 2)` : '';
    $('plan-summary').textContent = `Total: ${promoPriceLabel} USD${recurTail} · Card Auto-Renew attempts 3 days before expiry (zero downtime + 24h grace), or pay once with Crypto.`;
  } else {
    $('plan-summary').textContent = `Total: ${promoPriceLabel} USD · Instant automatic extension (+${plan.days} days) upon confirmation.`;
  }
}

function renderInspectedStatus(info) {
  inspectedInfo = info;
  const card = $('key-status-card');
  const downBox = $('downgrade-box');
  selectedProIds.clear();
  extraRawKeys.clear();
  fleetPhones = [];

  if (!info) {
    card.hidden = true;
    downBox.hidden = true;
    refreshProSelection();
    return;
  }

  fleetPhones = Array.isArray(info.fleetPhones) && info.fleetPhones.length
    ? info.fleetPhones.map(p => ({ ...p }))
    : [{
        id: info.licenseId,
        maskedKey: info.maskedKey,
        note: '',
        lifetime: info.lifetime,
        status: info.status,
        proActive: info.proActive,
        proPaidActive: info.proPaidActive,
        proDaysRemaining: info.proDaysRemaining,
        canUpgradePro: info.canUpgradePro,
      }];

  const primaryPhone = fleetPhones.find(p => p.id === info.licenseId) || fleetPhones[0];
  if (primaryPhone && primaryPhone.canUpgradePro !== false) {
    selectedProIds.add(primaryPhone.id);
  } else {
    const firstEligible = fleetPhones.find(p => p.canUpgradePro !== false);
    if (firstEligible) selectedProIds.add(firstEligible.id);
  }

  card.hidden = false;
  if (info.lifetime) {
    $('ks-base').textContent = info.status === 'revoked' ? 'Revoked' : 'Lifetime (Never expires)';
  } else if (info.status === 'active') {
    $('ks-base').textContent = `Active · ${info.daysRemaining}d left${info.stripeSubStatus === 'active' ? ' (Auto-Renew ON)' : ''}`;
  } else if (info.status === 'grace') {
    $('ks-base').textContent = '24h Grace Period — Renew now';
  } else if (info.status === 'unactivated') {
    $('ks-base').textContent = `Unactivated (${info.daysRemaining}d ready)`;
  } else {
    $('ks-base').textContent = info.status;
  }

  const nextUnit = proUnitFor(Math.max(1, info.proTierCount || 1));
  if (info.proPaidActive) {
    if (info.proState === 'unactivated') {
      $('ks-pro').textContent = `Queued (${info.proDaysRemaining}d starts on first activation)`;
    } else if (info.proInGrace) {
      $('ks-pro').textContent = '24h Grace Period — Renew Pro';
    } else {
      const autoLabel = info.proAutoRenew
        ? ' · Card Auto-Renew ON'
        : info.proStripeSubStatus === 'canceling'
          ? ' · Downgrades at period end'
          : '';
      $('ks-pro').textContent = `Active · ${info.proDaysRemaining}d left${autoLabel}`;
    }
  } else if (info.proTrial) {
    $('ks-pro').textContent = `Free Preview (${info.proDaysRemaining}d left)`;
  } else {
    $('ks-pro').textContent = `Standard (Upgrade from +${fmtPrice(nextUnit)}/mo)`;
  }

  downBox.hidden = !info.canDowngradePro;
  if (info.lifetime && activeMode === 'base') {
    setMode('pro');
  } else {
    refreshProSelection();
  }
}

async function inspectKey(silent = false) {
  const key = $('renew-key').value.trim();
  if (!key) {
    if (!silent) {
      $('renew-key').focus();
      $('renew-status').textContent = 'Paste your Squiddy license key first.';
    }
    return null;
  }
  const btn = $('inspect-btn');
  if (btn) btn.disabled = true;
  if (!silent) $('renew-status').textContent = 'Checking Base & Squiddy Pro status…';
  try {
    const res = await fetch('/api/payments-inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not inspect license key.');
    renderInspectedStatus(data);
    if (activePromo) {
      await applyPromoCode(activePromo.code, { silent: true });
    }
    if (!silent) {
      const fleetNote = (data.fleetPhones?.length || 0) > 1
        ? ` Found ${data.fleetPhones.length} linked phones — pick which ones get Pro below.`
        : '';
      $('renew-status').textContent = `Loaded status for ${data.maskedKey}.${fleetNote}`;
    }
    return data;
  } catch (err) {
    renderInspectedStatus(null);
    if (!silent) $('renew-status').textContent = err.message || 'License key not found.';
    return null;
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function addExtraKey() {
  const input = $('pro-extra-key');
  const btn = $('pro-extra-key-btn');
  const raw = (input?.value || '').trim();
  if (!raw) {
    input?.focus();
    return;
  }
  if (btn) btn.disabled = true;
  $('renew-status').textContent = 'Checking additional license key…';
  try {
    const res = await fetch('/api/payments-inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: raw }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'License key not found.');
    extraRawKeys.set(data.licenseId, raw);
    const extraMatch = (Array.isArray(data.fleetPhones) ? data.fleetPhones.find(p => p.id === data.licenseId) : null) || {
      id: data.licenseId,
      maskedKey: data.maskedKey,
      note: '',
      lifetime: data.lifetime,
      status: data.status,
      proActive: data.proActive,
      proPaidActive: data.proPaidActive,
      proDaysRemaining: data.proDaysRemaining,
      canUpgradePro: data.canUpgradePro,
    };
    if (!fleetPhones.some(p => p.id === extraMatch.id)) {
      fleetPhones.push({ ...extraMatch });
    }
    if (data.canUpgradePro !== false) {
      selectedProIds.add(data.licenseId);
    }
    if (input) input.value = '';
    refreshProSelection();
    $('renew-status').textContent = `Added ${data.maskedKey} to your Pro selection.`;
  } catch (err) {
    $('renew-status').textContent = err.message || 'Could not add that license key.';
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function loadPricing() {
  try {
    const res = await fetch('/api/payments-config', { cache: 'no-store' });
    const data = await res.json();
    const rawBase = Array.isArray(data.plans) ? data.plans.slice() : [];
    const lifePrice = Number(data.lifetimeUpgradePrice || 199);
    if (!rawBase.some(p => p.months === 'lifetime')) {
      rawBase.push({ months: 'lifetime', days: null, label: 'Upgrade to Lifetime (Never expires · Same Key)', price: lifePrice });
    }
    basePlans = rawBase;
    proTiers = data.proTiers || {
      single: Number(data.proPricePerPhone || 15),
      starter: 10,
      fleet: 8,
      enterprise: 6,
    };
    defaultProPlans = data.proPlans || buildProPlans(1, 1);
    proPlans = defaultProPlans.slice();
    proPricePerPhone = Number(proTiers.single || data.proPricePerPhone || 15);
    configured = Boolean(data.configured);
    cryptoConfigured = Boolean(data.cryptoConfigured ?? (data.configured && data.provider !== 'stripe'));
    stripeConfigured = Boolean(data.stripeConfigured);
    const tabPro = $('tab-pro');
    if (tabPro) {
      tabPro.textContent = `Squiddy Pro (${fmtPrice(proTiers.single)} · ${fmtPrice(proTiers.starter)} · ${fmtPrice(proTiers.fleet)} · ${fmtPrice(proTiers.enterprise)}/mo)`;
    }
    const tierChip = $('pro-tier-chip');
    if (tierChip && !inspectedInfo) {
      tierChip.textContent = tierSummaryText();
    }
    const portalBtn = $('renew-portal');
    if (portalBtn) portalBtn.hidden = !stripeConfigured;
    populateDurations();
    updateSummary();
  } catch {
    $('plan-summary').textContent = 'Unable to load pricing. Contact @sctweaksinfo on Telegram.';
  }
}

async function checkOrderFromURL(attempt = 0) {
  const params = new URLSearchParams(location.search);
  const status = params.get('status');
  const order = params.get('order');
  if (attempt === 0) {
    if (params.get('tab') === 'pro' || params.get('upgrade') === '1') setMode('pro');
    const urlPromo = (params.get('promo') || params.get('code') || '').trim();
    if (params.get('key')) {
      $('renew-key').value = params.get('key').trim();
      await inspectKey(true);
    }
    if (urlPromo) {
      await applyPromoCode(urlPromo, { silent: true });
    }
  }
  if (!order) return;
  $('paid-banner').hidden = false;
  if (status === 'cancelled') {
    $('paid-title').textContent = 'Checkout cancelled';
    $('paid-detail').textContent = 'No charge was applied. You can start a fresh checkout below anytime.';
    return;
  }
  try {
    const res = await fetch(`/api/payments-status?order=${encodeURIComponent(order)}`, { cache: 'no-store' });
    const data = await res.json();
    if (res.ok && data.status === 'credited') {
      if (data.kind === 'purchase') {
        $('paid-title').textContent = `License${data.quantity > 1 ? 's' : ''} Issued${data.includePro ? ' + Squiddy Pro' : ''}!`;
        $('paid-detail').textContent = 'Check your @sctweaksbot Telegram chat — your new Squiddy license key(s) and install guide were just delivered there.';
      } else if (data.kind === 'upgrade_lifetime') {
        $('paid-title').textContent = 'Upgraded to Lifetime!';
        $('paid-detail').textContent = 'Your exact same Squiddy license key never expires now — zero containers lost. Pull down to refresh in Squiddy (or tap Refresh subscription status).';
      } else if (data.kind === 'pro_upgrade') {
        const qtyLabel = data.quantity > 1 ? ` on ${data.quantity} phones` : '';
        $('paid-title').textContent = `Squiddy Pro Activated${qtyLabel}! (+${data.proDays || data.days} days)`;
        $('paid-detail').textContent = data.recurring
          ? 'Squiddy Pro is live with Card Auto-Renew (Cloud Transfer, PC Studio, AI / MCP, Multi-Wall, VA Team & Drive unlocked). Downgrade anytime without touching your base license.'
          : 'Squiddy Pro is live immediately! Open sctweaks.com/dashboard or export containers from Squiddy on your iPhone.';
      } else {
        $('paid-title').textContent = `Renewed! +${data.days} days added`;
        $('paid-detail').textContent = data.recurring
          ? 'Your license is active with Card Auto-Renew enabled (renews automatically 3 days before expiry). Pull down to refresh in Squiddy.'
          : 'Your license is now active. Pull down to refresh in Squiddy to clear any renewal notice immediately.';
      }
    } else if (res.ok) {
      $('paid-title').textContent = `Payment status: ${data.status || 'confirming'}`;
      const waitText = data.provider === 'stripe' ? 'Finalizing your card payment' : 'Waiting for blockchain confirmation';
      $('paid-detail').textContent = data.kind === 'purchase'
        ? `${waitText}. Your new license key(s) will arrive automatically in @sctweaksbot once confirmed.`
        : data.kind === 'upgrade_lifetime'
          ? `${waitText}. Your existing key upgrades to Lifetime automatically once confirmed.`
          : data.kind === 'pro_upgrade'
            ? `${waitText}. Squiddy Pro activates automatically once confirmed.`
            : `${waitText}. Your license extends automatically once confirmed.`;
      if (attempt < 24 && !['failed', 'refunded', 'expired'].includes(String(data.status || '').toLowerCase())) {
        setTimeout(() => { checkOrderFromURL(attempt + 1); }, 5000);
      }
    } else {
      $('paid-title').textContent = 'Order status unavailable';
      $('paid-detail').textContent = 'Could not verify this order right now. If you already paid, check @sctweaksbot or join @sctweaksinfo with your receipt.';
    }
  } catch {
    $('paid-title').textContent = 'Unable to check order status';
    $('paid-detail').textContent = 'Please refresh this page in a few seconds or check @sctweaksbot.';
  }
}

async function startCheckout(method) {
  if (!configured) {
    window.open('https://t.me/sctweaksinfo', '_blank', 'noopener,noreferrer');
    return;
  }
  const key = $('renew-key').value.trim();
  const rawMonths = $('renew-months').value || '1';
  const isLifetimeUpgrade = activeMode === 'base' && rawMonths === 'lifetime';
  const months = isLifetimeUpgrade ? 'lifetime' : Number(rawMonths || 1);
  if (!key) {
    $('renew-key').focus();
    $('renew-status').textContent = 'Enter your Squiddy license key first.';
    return;
  }
  const payload = isLifetimeUpgrade
    ? { key, months: 'lifetime', method, kind: 'upgrade_lifetime' }
    : { key, months, method, kind: activeMode === 'pro' ? 'pro' : 'renewal' };
  const typedPromo = ($('promo-code-input')?.value || '').trim().toUpperCase();
  if (activePromo) {
    const promoEval = evaluateActivePromo({ isPro: activeMode === 'pro', isLifetime: isLifetimeUpgrade });
    if (promoEval.applies) payload.promoCode = activePromo.code;
  } else if (typedPromo) {
    payload.promoCode = typedPromo;
  }
  if (activeMode === 'pro' && inspectedInfo) {
    if (selectedProIds.size === 0) {
      $('renew-status').textContent = 'Select at least one phone above for Squiddy Pro.';
      return;
    }
    const ids = [...selectedProIds];
    payload.licenseIds = ids;
    const rawKeys = new Set([key]);
    for (const id of ids) {
      if (extraRawKeys.has(id)) rawKeys.add(extraRawKeys.get(id));
    }
    if (rawKeys.size > 1) payload.keys = [...rawKeys];
  }
  const cardBtn = $('renew-card');
  const cryptoBtn = $('renew-submit');
  if (cardBtn) cardBtn.disabled = true;
  if (cryptoBtn) cryptoBtn.disabled = true;
  $('renew-status').textContent = method === 'stripe'
    ? 'Creating secure Card / Apple Pay checkout…'
    : 'Creating secure crypto invoice…';
  try {
    const res = await fetch('/api/payments-create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not start checkout');
    $('renew-status').textContent = method === 'stripe'
      ? 'Redirecting to Stripe Checkout…'
      : 'Redirecting to NOWPayments checkout…';
    window.location.href = data.invoiceUrl;
  } catch (err) {
    $('renew-status').textContent = err.message || 'Checkout unavailable. Join @sctweaksinfo on Telegram.';
    if (cardBtn) cardBtn.disabled = false;
    if (cryptoBtn) cryptoBtn.disabled = false;
  }
}

$('tab-base').addEventListener('click', () => setMode('base'));
$('tab-pro').addEventListener('click', () => setMode('pro'));
$('inspect-btn').addEventListener('click', () => inspectKey(false));
$('renew-months').addEventListener('change', updateSummary);

$('promo-code-input')?.addEventListener('input', () => {
  const input = $('promo-code-input');
  const clean = input.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (input.value !== clean) input.value = clean;
});
$('promo-code-input')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    applyPromoCode();
  }
});
$('promo-apply-btn')?.addEventListener('click', () => applyPromoCode());
$('promo-clear-btn')?.addEventListener('click', () => {
  activePromo = null;
  promoAlreadyUsed = false;
  if ($('promo-code-input')) $('promo-code-input').value = '';
  renderPromoFeedback('');
  updateSummary();
});

$('pro-select-all-btn')?.addEventListener('click', () => {
  for (const ph of fleetPhones) {
    if (ph.canUpgradePro !== false) selectedProIds.add(ph.id);
  }
  refreshProSelection();
});

$('pro-select-none-btn')?.addEventListener('click', () => {
  selectedProIds.clear();
  refreshProSelection();
});

$('pro-extra-key-btn')?.addEventListener('click', () => addExtraKey());
$('pro-extra-key')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    addExtraKey();
  }
});

$('renew-form').addEventListener('submit', async event => {
  event.preventDefault();
  await startCheckout(cryptoConfigured ? 'crypto' : 'stripe');
});

$('renew-card')?.addEventListener('click', async () => {
  await startCheckout('stripe');
});

$('renew-portal')?.addEventListener('click', async () => {
  const key = $('renew-key').value.trim();
  if (!key) {
    $('renew-key').focus();
    $('renew-status').textContent = 'Paste your Squiddy license key first to open your card billing portal.';
    return;
  }
  const portalBtn = $('renew-portal');
  portalBtn.disabled = true;
  $('renew-status').textContent = 'Opening Stripe Customer Portal…';
  try {
    const res = await fetch('/api/stripe-portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not open billing portal');
    window.location.href = data.portalUrl;
  } catch (err) {
    $('renew-status').textContent = err.message || 'Billing portal unavailable.';
    portalBtn.disabled = false;
  }
});

let downgradeArmTimer = null;
$('downgrade-pro-btn')?.addEventListener('click', async () => {
  const key = $('renew-key').value.trim();
  if (!key) {
    $('renew-key').focus();
    $('renew-status').textContent = 'Paste your Squiddy license key first.';
    return;
  }
  const btn = $('downgrade-pro-btn');
  if (btn.dataset.armed !== '1') {
    btn.dataset.armed = '1';
    btn.textContent = 'Click again to confirm Downgrade (Base license stays 100% active)';
    $('renew-status').textContent = 'Your paid Pro days stay active until expiry and future Pro card charges stop immediately. Click again within 8s to confirm.';
    clearTimeout(downgradeArmTimer);
    downgradeArmTimer = setTimeout(() => {
      btn.dataset.armed = '';
      btn.textContent = 'Downgrade to Squiddy Standard (Keep Base License)';
    }, 8000);
    return;
  }
  clearTimeout(downgradeArmTimer);
  btn.dataset.armed = '';
  btn.textContent = 'Downgrade to Squiddy Standard (Keep Base License)';
  btn.disabled = true;
  $('renew-status').textContent = 'Updating Squiddy Pro subscription…';
  try {
    const res = await fetch('/api/payments-downgrade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not downgrade right now.');
    $('renew-status').textContent = data.message || 'Downgraded to Squiddy Standard.';
    await inspectKey(true);
  } catch (err) {
    $('renew-status').textContent = err.message || 'Downgrade failed. Use @sctweaksbot or contact @sctweaksinfo.';
  } finally {
    btn.disabled = false;
  }
});

await loadPricing();
await checkOrderFromURL();
