(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const state = {
    catalog: null,
    mode: 'lifetime', // trial | monthly | quarterly | lifetime
    devices: 1,
    withPro: false,
    proCount: 1,
    promo: null,
    submitting: false,
    issuedKeys: [],
    pollTimer: null,
    orderId: '',
    claimToken: '',
  };

  function money(n) {
    const v = Math.round(Number(n || 0) * 100) / 100;
    return '$' + (Math.floor(v) === v ? String(v) : v.toFixed(2));
  }

  function proUnitFor(n) {
    const t = state.catalog?.proTiers || { single: 15, starter: 10, fleet: 8, enterprise: 6 };
    if (n >= 10) return t.enterprise;
    if (n >= 4) return t.fleet;
    if (n >= 2) return t.starter;
    return t.single;
  }

  function currentPlanId() {
    if (state.mode === 'trial') return 'trial-24h';
    const prefix = state.mode === 'monthly' ? '1m' : (state.mode === 'quarterly' ? '3m' : 'life');
    return `${prefix}-${state.devices}`;
  }

  function currentPlan() {
    const id = currentPlanId();
    return (state.catalog?.plans || []).find(p => p.id === id) || null;
  }

  function showError(msg) {
    const el = $('buy-error');
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = '';
    } else {
      el.hidden = false;
      el.textContent = msg;
    }
  }

  function promoApplies(p) {
    if (!p || state.mode === 'trial') return false;
    const isLt = state.mode === 'lifetime';
    if (p.planScope === 'monthly_only' && isLt) return false;
    if (p.planScope === 'lifetime_only' && !isLt) return false;
    return true;
  }

  function renderConfigurator() {
    const plan = currentPlan();
    const isTrial = state.mode === 'trial';
    const isQuarterly = state.mode === 'quarterly';
    const isLifetime = state.mode === 'lifetime';

    document.querySelectorAll('#buy-billing-tabs .buy-seg-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.mode === state.mode);
    });

    if ($('buy-devices-section')) $('buy-devices-section').hidden = isTrial;
    if ($('buy-pro-section')) $('buy-pro-section').hidden = isTrial;
    if ($('buy-promo-section')) $('buy-promo-section').hidden = isTrial;
    if ($('buy-devices-range')) $('buy-devices-range').value = String(state.devices);
    if ($('buy-devices-badge')) $('buy-devices-badge').textContent = `${state.devices} ${state.devices === 1 ? 'iPhone' : 'iPhones'}`;
    if ($('buy-vip-hint')) $('buy-vip-hint').hidden = !(isLifetime && state.devices >= 2);

    state.proCount = Math.max(1, Math.min(state.devices, state.proCount));
    if ($('buy-pro-toggle')) $('buy-pro-toggle').checked = state.withPro;
    if ($('buy-pro-count-row')) $('buy-pro-count-row').hidden = !state.withPro || state.devices <= 1;
    if ($('buy-pro-count-val')) $('buy-pro-count-val').textContent = `${state.proCount} of ${state.devices}`;
    if ($('buy-pro-dec')) $('buy-pro-dec').disabled = state.proCount <= 1;
    if ($('buy-pro-inc')) $('buy-pro-inc').disabled = state.proCount >= state.devices;

    const effProCount = isTrial ? 0 : (state.withPro ? state.proCount : 0);
    const proUnit = proUnitFor(effProCount || state.devices);
    if ($('buy-pro-unit-note')) {
      $('buy-pro-unit-note').textContent = `${money(proUnit)}/phone${isQuarterly ? ' · −20% on 90d' : '/mo'}`;
    }

    const baseGross = plan ? Number(plan.price) : 199;
    let proGross = 0;
    if (!isTrial && effProCount > 0) {
      const mTotal = proUnit * effProCount;
      proGross = isQuarterly ? Math.round(mTotal * 3 * 0.80 * 100) / 100 : mTotal;
    }

    let discUSD = 0;
    let promoNote = '';
    if (state.promo && promoApplies(state.promo)) {
      const pct = Number(state.promo.percentOff || 0);
      if (state.promo.productScope !== 'pro_only') {
        discUSD += Math.round(baseGross * pct) / 100;
      }
      if (proGross > 0 && state.promo.productScope !== 'base_only') {
        discUSD += Math.round(proGross * pct) / 100;
      }
      discUSD = Math.round(discUSD * 100) / 100;
      promoNote = `${state.promo.code} (−${pct}%)`;
    }
    const total = Math.max(1, Math.round((baseGross + proGross - discUSD) * 100) / 100);

    if ($('buy-sum-plan')) {
      $('buy-sum-plan').textContent = isTrial
        ? '24h Full Trial (App + Squiddy Pro)'
        : `${state.devices} ${state.devices === 1 ? 'iPhone' : 'iPhones'} · ${isLifetime ? 'Lifetime' : (isQuarterly ? '3 Months (−20%)' : 'Monthly')}${effProCount > 0 ? ` + ${effProCount} Pro` : ''}`;
    }
    if ($('buy-sum-base-label')) $('buy-sum-base-label').textContent = isTrial ? '24h Full Access Pass (1 iPhone)' : `Squiddy Base (${state.devices} ${state.devices === 1 ? 'iPhone' : 'iPhones'})`;
    if ($('buy-sum-base-price')) $('buy-sum-base-price').textContent = money(baseGross);
    if ($('buy-sum-pro-line')) $('buy-sum-pro-line').hidden = proGross <= 0;
    if ($('buy-sum-pro-label')) $('buy-sum-pro-label').textContent = `Squiddy Pro (${effProCount} ${effProCount === 1 ? 'seat' : 'seats'}${isQuarterly ? ' · 90d' : '/mo'})`;
    if ($('buy-sum-pro-price')) $('buy-sum-pro-price').textContent = money(proGross);
    if ($('buy-sum-disc-line')) $('buy-sum-disc-line').hidden = discUSD <= 0;
    if ($('buy-sum-disc-label')) $('buy-sum-disc-label').textContent = promoNote || 'Discount';
    if ($('buy-sum-disc-price')) $('buy-sum-disc-price').textContent = `−${money(discUSD)}`;
    if ($('buy-sum-total-val')) $('buy-sum-total-val').textContent = money(total);

    if ($('buy-sum-terms')) {
      if (isTrial) $('buy-sum-terms').textContent = 'One-time $19 pass · 24h from first activation · Zero auto-renew.';
      else if (isQuarterly) $('buy-sum-terms').textContent = 'One-time 90-day pass (−20% off) · Zero auto-renew.';
      else if (isLifetime && effProCount === 0) $('buy-sum-terms').textContent = 'One-time payment · Lifetime license never expires.';
      else if (isLifetime && effProCount > 0) $('buy-sum-terms').textContent = 'Lifetime base once · Card auto-renews Squiddy Pro every 30d (cancel anytime).';
      else $('buy-sum-terms').textContent = 'Card auto-renews every 30 days (cancel anytime) · Crypto is one-time 30 days.';
    }

    const cardBtn = $('buy-pay-card');
    const cryptoBtn = $('buy-pay-crypto');
    if (cardBtn) {
      cardBtn.hidden = state.catalog && !state.catalog.stripeConfigured;
      cardBtn.disabled = state.submitting;
    }
    if (cryptoBtn) {
      cryptoBtn.hidden = state.catalog && !state.catalog.cryptoConfigured;
      cryptoBtn.disabled = state.submitting;
    }
  }

  async function validatePromo(raw) {
    const code = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const status = $('buy-promo-status');
    const clearBtn = $('buy-promo-clear');
    if (!code) {
      state.promo = null;
      if (clearBtn) clearBtn.hidden = true;
      if (status) status.textContent = '';
      renderConfigurator();
      return;
    }
    if ($('buy-promo-input')) $('buy-promo-input').value = code;
    try {
      const res = await fetch('/api/promo-validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.promo) {
        state.promo = null;
        if (clearBtn) clearBtn.hidden = true;
        if (status) status.textContent = data.error || 'Invalid or expired promo code.';
      } else {
        state.promo = data.promo;
        if (clearBtn) clearBtn.hidden = false;
        if (status) status.textContent = `Applied ${data.promo.code} (−${data.promo.percentOff}%).`;
      }
    } catch {
      if (status) status.textContent = 'Could not verify promo code right now.';
    }
    renderConfigurator();
  }

  async function startCheckout(method) {
    showError('');
    const email = ($('buy-email-input')?.value || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      showError('Please enter a valid email address so we can attach your receipt and recover your key if needed.');
      $('buy-email-input')?.focus();
      return;
    }
    state.submitting = true;
    renderConfigurator();
    try {
      const isTrial = state.mode === 'trial';
      const res = await fetch('/api/web-checkout-create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: currentPlanId(),
          email,
          withPro: !isTrial && state.withPro,
          proCount: !isTrial && state.withPro ? state.proCount : 0,
          method,
          promoCode: (!isTrial && state.promo?.code) ? state.promo.code : '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.invoiceUrl) {
        throw new Error(data.error || 'Could not start checkout right now.');
      }
      if (data.orderId && data.webClaimToken) {
        try {
          sessionStorage.setItem(`sq_web_claim_${data.orderId}`, data.webClaimToken);
        } catch { /* ignore */ }
      }
      window.location.href = data.invoiceUrl;
    } catch (err) {
      state.submitting = false;
      showError(err?.message || 'Could not start checkout.');
      renderConfigurator();
    }
  }

  function renderIssuedKeys(keys) {
    const list = $('buy-keys-list');
    if (!list) return;
    list.textContent = '';
    state.issuedKeys = Array.isArray(keys) ? keys : [];
    for (let i = 0; i < state.issuedKeys.length; i++) {
      const item = state.issuedKeys[i];
      const row = document.createElement('div');
      row.className = 'buy-key-row';

      const left = document.createElement('div');
      const codeEl = document.createElement('div');
      codeEl.className = 'buy-key-code';
      codeEl.textContent = item.key;
      left.appendChild(codeEl);
      if (item.hasPro) {
        const meta = document.createElement('div');
        meta.className = 'buy-muted';
        meta.textContent = `Device ${i + 1} · Squiddy Pro included`;
        left.appendChild(meta);
      }

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'buy-btn buy-btn-ghost buy-btn-xs';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(item.key).catch(() => {});
        copyBtn.textContent = 'Copied ✓';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1600);
      });

      row.appendChild(left);
      row.appendChild(copyBtn);
      list.appendChild(row);
    }
  }

  async function pollWebOrder() {
    if (!state.orderId || !state.claimToken) return;
    try {
      const res = await fetch('/api/web-checkout-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: state.orderId, claimToken: state.claimToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if ($('buy-status-badge')) {
          $('buy-status-badge').textContent = 'Order check failed';
          $('buy-status-badge').className = 'buy-status-pill is-warn';
        }
        if ($('buy-success-sub')) $('buy-success-sub').textContent = data.error || 'Could not verify this order yet.';
        return;
      }

      if (data.status === 'credited') {
        if ($('buy-status-badge')) {
          $('buy-status-badge').textContent = 'Payment Confirmed ✓';
          $('buy-status-badge').className = 'buy-status-pill is-ok';
        }
        if ($('buy-success-title')) $('buy-success-title').textContent = `Your Squiddy ${data.quantity > 1 ? 'Keys Are' : 'Key Is'} Ready`;
        if ($('buy-success-sub')) $('buy-success-sub').textContent = `${data.label} · ${money(data.priceAmount)} paid. Save your key below and open Squiddy Studio.`;

        if (Array.isArray(data.keys) && data.keys.length) {
          renderIssuedKeys(data.keys);
          if ($('buy-keys-wrap')) $('buy-keys-wrap').hidden = false;
        }
        if ($('buy-tg-card')) $('buy-tg-card').hidden = false;
        if (data.tgLinkUrl && $('buy-tg-link-btn')) {
          $('buy-tg-link-btn').href = data.tgLinkUrl;
        }
        if (data.telegramLinked) {
          if ($('buy-tg-state-pill')) $('buy-tg-state-pill').textContent = 'Connected ✓';
          if ($('buy-tg-actions')) $('buy-tg-actions').hidden = true;
          if ($('buy-tg-skip-notice')) $('buy-tg-skip-notice').hidden = true;
          if ($('buy-tg-linked-notice')) $('buy-tg-linked-notice').hidden = false;
          if ($('buy-tg-linked-text') && data.telegramHandle) {
            $('buy-tg-linked-text').textContent = `Linked to ${data.telegramHandle}. Telegram AI Copilot, Squiddy Mini App & renewal alerts are now active.`;
          }
          if (state.pollTimer) {
            clearInterval(state.pollTimer);
            state.pollTimer = null;
          }
        }
      }
    } catch { /* retry on next poll */ }
  }

  async function openStudioWithFirstKey() {
    const firstKey = state.issuedKeys[0]?.key || '';
    if (!firstKey) {
      window.location.href = '/dashboard';
      return;
    }
    const btn = $('buy-open-studio');
    if (btn) btn.disabled = true;
    try {
      const res = await fetch('/api/client-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'owner', key: firstKey }),
      });
      if (res.ok) {
        window.location.href = '/dashboard';
        return;
      }
    } catch { /* fall through */ }
    if (btn) btn.disabled = false;
    window.location.href = '/dashboard';
  }

  function applyQueryParams() {
    const qs = new URLSearchParams(window.location.search);
    const status = qs.get('status') || '';
    const order = qs.get('order') || '';
    let claim = qs.get('claim') || '';
    if (order && !claim) {
      try { claim = sessionStorage.getItem(`sq_web_claim_${order}`) || ''; } catch { /* ignore */ }
    }
    if (order && claim) {
      try {
        sessionStorage.setItem(`sq_web_claim_${order}`, claim);
        // Strip secret claim token from browser URL bar immediately
        window.history.replaceState({}, '', `/buy?status=${encodeURIComponent(status || 'paid')}&order=${encodeURIComponent(order)}`);
      } catch { /* ignore */ }
    }

    if (status === 'paid' && order && claim) {
      state.orderId = order;
      state.claimToken = claim;
      if ($('buy-config-view')) $('buy-config-view').hidden = true;
      if ($('buy-success-view')) $('buy-success-view').hidden = false;
      pollWebOrder();
      state.pollTimer = setInterval(pollWebOrder, 3000);
      return true;
    }

    if (status === 'cancelled') {
      if ($('buy-config-view')) $('buy-config-view').hidden = true;
      if ($('buy-success-view')) $('buy-success-view').hidden = false;
      if ($('buy-status-badge')) {
        $('buy-status-badge').textContent = 'Checkout Cancelled';
        $('buy-status-badge').className = 'buy-status-pill is-warn';
      }
      if ($('buy-success-title')) $('buy-success-title').textContent = 'No charge was applied';
      if ($('buy-success-sub')) $('buy-success-sub').textContent = 'You can return to checkout anytime or pay via @sctweaksbot.';
      if ($('buy-cancelled-actions')) $('buy-cancelled-actions').hidden = false;
      return true;
    }

    const planParam = (qs.get('plan') || '').toLowerCase();
    if (planParam === 'trial' || planParam === 'trial-24h') {
      state.mode = 'trial';
    } else if (/^(1m|3m|life)-(\d{1,2})$/.test(planParam)) {
      const m = planParam.match(/^(1m|3m|life)-(\d{1,2})$/);
      state.mode = m[1] === '1m' ? 'monthly' : (m[1] === '3m' ? 'quarterly' : 'lifetime');
      state.devices = Math.max(1, Math.min(10, Number(m[2]) || 1));
    }
    const proParam = Number(qs.get('pro') || 0);
    if (proParam > 0 && state.mode !== 'trial') {
      state.withPro = true;
      state.proCount = Math.max(1, Math.min(state.devices, proParam));
    }
    const promoParam = qs.get('promo') || qs.get('code') || '';
    if (promoParam) validatePromo(promoParam);
    return false;
  }

  async function init() {
    document.querySelectorAll('#buy-billing-tabs .buy-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.mode = btn.dataset.mode || 'lifetime';
        renderConfigurator();
      });
    });
    $('buy-devices-range')?.addEventListener('input', (e) => {
      const n = Math.max(1, Math.min(10, Number(e.target.value) || 1));
      if (state.proCount === state.devices || state.proCount > n) state.proCount = n;
      state.devices = n;
      renderConfigurator();
    });
    $('buy-pro-toggle')?.addEventListener('change', (e) => {
      state.withPro = Boolean(e.target.checked);
      if (state.withPro) state.proCount = state.devices;
      renderConfigurator();
    });
    $('buy-pro-dec')?.addEventListener('click', () => {
      state.proCount = Math.max(1, state.proCount - 1);
      renderConfigurator();
    });
    $('buy-pro-inc')?.addEventListener('click', () => {
      state.proCount = Math.min(state.devices, state.proCount + 1);
      renderConfigurator();
    });
    $('buy-promo-apply')?.addEventListener('click', () => validatePromo($('buy-promo-input')?.value || ''));
    $('buy-promo-clear')?.addEventListener('click', () => {
      if ($('buy-promo-input')) $('buy-promo-input').value = '';
      validatePromo('');
    });
    const xmasChip = $('buy-xmas-chip');
    const XMAS_EXPIRY_MS = Date.UTC(2026, 11, 31, 23, 59, 59);
    if (xmasChip && Date.now() <= XMAS_EXPIRY_MS) {
      xmasChip.hidden = false;
      xmasChip.addEventListener('click', () => {
        if ($('buy-promo-input')) $('buy-promo-input').value = 'CHRISTMAS';
        validatePromo('CHRISTMAS');
      });
    }
    $('buy-pay-card')?.addEventListener('click', () => startCheckout('stripe'));
    $('buy-pay-crypto')?.addEventListener('click', () => startCheckout('crypto'));
    $('buy-copy-all')?.addEventListener('click', () => {
      const txt = state.issuedKeys.map(k => k.key).join('\n');
      navigator.clipboard?.writeText(txt).catch(() => {});
      if ($('buy-copy-all')) {
        $('buy-copy-all').textContent = 'Copied All ✓';
        setTimeout(() => { if ($('buy-copy-all')) $('buy-copy-all').textContent = 'Copy All'; }, 1600);
      }
    });
    $('buy-open-studio')?.addEventListener('click', openStudioWithFirstKey);
    $('buy-tg-skip-btn')?.addEventListener('click', () => {
      if ($('buy-tg-skip-notice')) $('buy-tg-skip-notice').hidden = false;
      if ($('buy-tg-state-pill')) $('buy-tg-state-pill').textContent = 'Skipped for now';
    });
    $('buy-retry-btn')?.addEventListener('click', () => {
      window.location.href = '/buy';
    });

    const handledReturn = applyQueryParams();
    try {
      const res = await fetch('/api/web-checkout-catalog');
      const data = await res.json();
      if (data?.ok) state.catalog = data;
    } catch { /* use defaults */ }
    if (!handledReturn) renderConfigurator();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
