/* Squiddy Studio: Clean ISP & USA Mobile Proxies modal (Fable UI).
   Usage: const shop = SquiddyProxyShop(document.getElementById('proxy-shop'), api); shop.open('buy' | 'mobile' | 'mine');
   No innerHTML, no inline handlers. All prices come from api.catalog() in cents. */
window.SquiddyProxyShop = function (dlg, api) {
  'use strict';
  const $ = id => dlg.querySelector('#ps-' + id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const money = c => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  const DAY = 864e5;
  const date = (t, year) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) });
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const PRESETS = [1, 2, 5, 10, 25];
  const MOB_PRESETS = [1, 2, 3, 5];
  const FRESH = { tab: 'buy', loc: 'US', dur: '30d', qty: 2, mobQty: 1, proto: 'SOCKS5', fresh: false, phone: undefined, auto: true };

  let cat = null, phones = [], proxies = [], ready = false, busy = false, asking = false, listState = 'loading', listVersion = 0;
  let order = null, known = null, attempt = null, toastT = 0, toastMs = 0;
  let topupOpen = false, topupBusy = false, topupAmt = 25;
  const flight = { checking: new Set(), saving: new Map(), sending: new Set(), reporting: new Set(), renewing: new Set() };
  const s = { ...FRESH };
  let cardText = 'Buy Now · Card / Apple Pay';
  const walletCents = () => Math.max(0, Number(cat?.walletBalanceCents || 0));

  /* ---------- helpers ---------- */
  function flag(code, name) {
    const up = String(code || '').toUpperCase();
    const f = cat && cat.locations.find(l => l.code === up || l.api === up);
    const src = (f && f.flag) || (cat && cat.flags && (cat.flags[up] || cat.flags[up === 'GB' ? 'UK' : up]));
    if (!src) return el('span', 'ps-code', up || 'IP');
    const i = el('img', 'ps-flag'); i.src = src; i.alt = name || ''; i.width = i.height = 20; return i;
  }
  const isMobTab = () => s.tab === 'mobile';
  const dur = () => (cat && cat.durations.find(d => d.id === s.dur)) || (cat && cat.durations[1]) || (cat && cat.durations[0]);
  const tier = q => cat.tiers.reduce((a, t, i) => (q >= t.min ? i : a), 0);
  const unit = (d, useFresh) => {
    const idx = tier(s.qty);
    if (useFresh && Array.isArray(d.freshCents) && d.freshCents[idx] != null) return d.freshCents[idx];
    return d.cents[idx];
  };
  const phone = () => phones.find(p => p.id === s.phone);
  const place = () => cat && cat.locations.find(l => l.code === s.loc && !l.soldOut);
  const bestPhone = () => phones.find(x => x.online && x.current) || phones.find(x => x.online);
  const find = id => proxies.find(p => p.id === id);
  const blocked = () => busy || !ready || !cat || cat.closed || (!isMobTab() && !place()) || (isMobTab() && !cat.mobile?.enabled);
  const trial = () => !isMobTab() && dur() && !dur().renewable;

  const say = text => { $('live').textContent = ''; setTimeout(() => { $('live').textContent = text; }, 50); };
  function hold(ms) { clearTimeout(toastT); if (ms) toastT = setTimeout(() => { $('toast').hidden = true; }, ms); }
  function toast(text, action, fn) {
    const t = $('toast'), b = t.querySelector('button');
    t.querySelector('span').textContent = text;
    b.hidden = !action; b.textContent = action || ''; b.onclick = action ? () => { t.hidden = true; fn(); } : null;
    t.hidden = false; say(text); hold(toastMs = action ? 8000 : 2200);
  }
  function fail(text, action, fn) {
    const e = $('err'), b = e.querySelector('button');
    e.querySelector('span').textContent = text || ''; e.hidden = !text; b.hidden = !action; b.textContent = action || ''; b.onclick = fn || null;
  }

  /* ---------- buy & mobile ---------- */
  function buildBuy() {
    const open = cat.locations.filter(l => !l.soldOut);
    if (!open.some(l => l.code === s.loc)) s.loc = open[0] ? open[0].code : null;
    $('locs').replaceChildren(...cat.locations.map(l => {
      const w = el('label', 'ps-opt'), i = el('input'), t = el('span', 'ps-tile ps-tile--loc');
      i.type = 'radio'; i.name = 'ps-loc'; i.value = l.code; i.checked = l.code === s.loc; i.disabled = !!l.soldOut;
      i.setAttribute('aria-label', l.code + ', ' + l.name + (l.soldOut ? ', sold out' : ''));
      t.append(flag(l.code), l.soldOut ? el('small', '', 'Sold out') : l.code);
      i.addEventListener('change', () => { s.loc = l.code; paint(); });
      w.append(i, t); return w;
    }));
    $('durs').replaceChildren(...cat.durations.map(d => {
      const w = el('label', 'ps-opt'), i = el('input'), t = el('span', 'ps-tile ps-tile--dur'), top = el('span');
      i.type = 'radio'; i.name = 'ps-dur'; i.value = d.id; i.checked = d.id === s.dur;
      top.append(el('span', '', d.label)); if (d.tag) top.append(el('em', '', d.tag));
      const b = el('b'); b.dataset.dur = d.id; t.append(top, b);
      i.addEventListener('change', () => { s.dur = d.id; paint(); });
      w.append(i, t); return w;
    }));
    $('presets').replaceChildren(...PRESETS.map(n => {
      const b = el('button', '', String(n)); b.type = 'button'; b.dataset.n = String(n);
      b.setAttribute('aria-label', n === 1 ? '1 proxy' : n + ' proxies');
      b.addEventListener('click', () => { s.qty = n; $('qty').value = String(n); paint(); }); return b;
    }));
    if ($('mob-presets')) {
      $('mob-presets').replaceChildren(...MOB_PRESETS.map(n => {
        const b = el('button', '', String(n)); b.type = 'button'; b.dataset.n = String(n);
        b.setAttribute('aria-label', plural(n, 'mobile line'));
        b.addEventListener('click', () => { s.mobQty = n; paint(); }); return b;
      }));
    }
    if ($('tab-mobile')) $('tab-mobile').hidden = !cat.mobile?.enabled;
    $('qty').max = String(cat.maxQty || 50);
    cardText = cat.applePay === false ? 'Buy Now · Card' : 'Buy Now · Card / Apple Pay';
    [...$('fresh').children][1].textContent = 'Fresh IP +' + cat.freshPct + '%';
    if ($('mob-flag-slot')) $('mob-flag-slot').replaceChildren(flag('US', 'United States'));
    buildPhones();
  }

  function buildPhones() {
    if (s.phone === undefined) { const p = bestPhone() || phones[0]; s.phone = p ? p.id : ''; }
    const makeOpts = () => [
      ...phones.map(p => new Option(p.name + (p.online ? ' · Online' : ' · Offline'), p.id)),
      new Option(phones.length ? "Don't sync yet" : 'No iPhone', ''),
    ];
    $('phone').replaceChildren(...makeOpts());
    $('phone').value = s.phone;
    if ($('mob-phone')) {
      $('mob-phone').replaceChildren(...makeOpts());
      $('mob-phone').value = s.phone;
    }
  }

  function paint() {
    if (!cat) return;
    const mob = isMobTab();
    const now = Date.now();
    if ($('h')) $('h').textContent = mob ? 'USA Mobile' : 'Clean ISP Proxies';
    if ($('sub')) {
      $('sub').textContent = mob
        ? '100% Clean & Fresh Florida 4G/5G SIM · Run Unlimited Accounts on 1 Proxy · Ready Within 24h'
        : 'High Trust Score · Fast Residential ISP Proxies for Social Media · Live Fraud Check · Instant iPhone Sync';
    }
    if ($('trust')) {
      const items = mob
        ? ['100% Clean & Fresh SIM', 'Unlimited accounts', 'Auto-pushed within 24h']
        : ['High Trust Score', 'Fast Dedicated ISP', 'Live Fraud Check', 'Free Replacement'];
      $('trust').replaceChildren(...items.map(t => el('li', '', t)));
    }

    if (mob && cat.mobile) {
      const mu = cat.mobile.unitCents || 14000;
      const total = mu * s.mobQty;
      const end = now + (cat.mobile.durationDays || 30) * DAY;
      const auto = s.auto;
      const canBal = walletCents() >= total;
      if ($('mob-price')) $('mob-price').textContent = money(mu);
      if ($('mob-presets')) $('mob-presets').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.n === s.mobQty)));
      if ($('mob-proto')) $('mob-proto').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === s.proto)));
      if ($('mob-phone')) $('mob-phone').value = s.phone;
      $('auto').checked = auto; $('auto').parentNode.hidden = false;
      $('auto-t').textContent = 'Auto-renew 3d early (Card / Balance · OFF anytime)';
      $('next').textContent = asking ? '' : auto ? 'Next ' + money(total) + ' after 27d live' : 'Auto-renew OFF · ends 30d';
      $('total').textContent = money(total);
      $('detail').textContent = s.mobQty + ' × ' + money(mu) + ' · 30 days · Unlimited accounts';
      $('ask-ok').textContent = busy ? 'Opening checkout…' : 'Pay ' + money(total) + ' with crypto';
      $('ask-end').textContent = ' Top up Balance in My Proxies anytime, or turn Auto-Renew OFF — if empty, proxy turns off after 30d live.';
      $('total-w').hidden = $('btns').hidden = asking; $('ask').hidden = $('ask-btns').hidden = !asking;
      $('card').textContent = busy ? 'Opening checkout…' : cardText;
      $('crypto').hidden = cat.cryptoEnabled === false;
      if ($('bal-buy')) {
        $('bal-buy').hidden = !canBal;
        $('bal-buy').textContent = busy ? 'Paying…' : 'Balance (' + money(walletCents()) + ')';
        $('bal-buy').setAttribute('aria-disabled', String(blocked()));
      }
      for (const b of [$('card'), $('crypto'), $('ask-ok')]) b.setAttribute('aria-disabled', String(blocked()));
      dlg.dispatchEvent(new Event('ps-change'));
      return;
    }

    const d = dur();
    if (!d) return;
    const isTrial = trial(), auto = s.auto && !isTrial, fresh = s.fresh && !isTrial;
    const u = unit(d, fresh), total = u * s.qty;
    const canBal = walletCents() >= total;
    const off = isTrial ? (s.qty >= 10 ? 2 : 0) : cat.tiers[tier(s.qty)].off;
    const end = now + d.days * DAY;
    $('loc-name').textContent = place() ? place().name : 'Sold out';
    $('durs').querySelectorAll('b').forEach(b => {
      const dd = cat.durations.find(x => x.id === b.dataset.dur);
      if (dd) b.textContent = money(unit(dd, fresh && dd.renewable));
    });
    $('presets').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.n === s.qty)));
    const each = s.qty + ' × ' + money(u);
    $('qty').value = String(s.qty);
    $('qty').setAttribute('aria-valuetext', (s.qty === 1 ? '1 proxy' : s.qty + ' proxies') + ', ' + money(u) + ' each, ' + money(total) + ' total');
    $('unit').textContent = off ? each : '';
    $('badge').className = off ? 'ps-badge' : '';
    $('badge').textContent = off ? 'Save ' + off + '%' : (isTrial ? '10+ save 2%' : (cat.tiers[1] ? cat.tiers[1].min + '+ save ' + cat.tiers[1].off + '%' : ''));
    $('proto').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === s.proto)));
    $('fresh').querySelectorAll('button').forEach(b => {
      b.setAttribute('aria-pressed', String((b.dataset.v === 'fresh') === fresh));
      if (b.dataset.v === 'fresh') { b.disabled = isTrial; b.title = ''; }
    });
    $('fresh-f').hidden = isTrial;
    const p = phone(), sum = [s.proto]; if (!isTrial) sum.push(fresh ? 'Fresh IP' : 'Same IP');
    sum.push(p ? p.name : phones.length ? 'No sync' : 'No iPhone');
    $('more-sum').replaceChildren(...(p && !p.online ? [el('i', 'ps-dot')] : []), el('span', '', sum.join(' · ')), ...(p && !p.online ? [el('b', '', 'offline')] : []));
    $('auto').checked = auto; $('auto').parentNode.hidden = isTrial;
    $('auto-t').textContent = isTrial
      ? 'Ends after 24 hours. No renewal.'
      : (fresh ? 'Auto-renew 3d early · Fresh IP (OFF anytime)' : 'Auto-renew 3d early · Card / Balance (OFF anytime)');
    $('next').textContent = isTrial || asking
      ? ''
      : auto
        ? 'Next ' + money(total) + ' · ' + date(end - (cat.renewHoursBefore || 72) * 36e5)
        : 'OFF · ends ' + date(end);
    $('total').textContent = money(total);
    $('detail').textContent = each + ' · ' + d.label;
    $('ask-ok').textContent = busy ? 'Opening checkout…' : 'Pay ' + money(total) + ' with crypto';
    $('ask-end').textContent = ' Top up Balance in My Proxies anytime, or turn Auto-Renew OFF — if empty, proxy turns off ' + date(end, true) + '.';
    $('total-w').hidden = $('btns').hidden = asking; $('ask').hidden = $('ask-btns').hidden = !asking;
    $('card').textContent = busy ? 'Opening checkout…' : cardText;
    const cryptoTooSmall = total < 1000;
    $('crypto').hidden = cat.cryptoEnabled === false;
    $('crypto').title = cryptoTooSmall ? 'Crypto minimum is $10.00 due to network fees (or top up Crypto Balance)' : 'Pay with USDT / BTC / SOL / ETH';
    if ($('bal-buy')) {
      $('bal-buy').hidden = !canBal;
      $('bal-buy').textContent = busy ? 'Paying…' : 'Balance · ' + money(walletCents());
      $('bal-buy').setAttribute('aria-disabled', String(blocked()));
    }
    $('card').setAttribute('aria-disabled', String(blocked() || cat.stripeEnabled === false));
    $('crypto').setAttribute('aria-disabled', String(blocked() || cryptoTooSmall));
    $('ask-ok').setAttribute('aria-disabled', String(blocked() || cryptoTooSmall));
    dlg.dispatchEvent(new Event('ps-change'));
  }

  function body(method) {
    if (isMobTab() && cat?.mobile) {
      const mu = cat.mobile.unitCents || 14000;
      const auto = Boolean(s.auto);
      return {
        productType: 'mobile',
        location: 'US',
        duration: '30d',
        durationDays: 30,
        quantity: s.mobQty,
        protocol: s.proto,
        autoRenew: auto,
        freshIpOnRenewal: false,
        phoneId: s.phone || null,
        method,
        expectedTotalCents: mu * s.mobQty,
      };
    }
    const d = dur(), auto = Boolean(s.auto && d.renewable), l = place(), fresh = s.fresh && d.renewable;
    return {
      productType: 'isp',
      location: l.api || l.code,
      duration: d.id,
      durationDays: d.days,
      quantity: s.qty,
      protocol: s.proto,
      autoRenew: auto,
      freshIpOnRenewal: fresh,
      phoneId: s.phone || null,
      method,
      expectedTotalCents: unit(d, fresh) * s.qty,
    };
  }

  async function pay(method) {
    if (blocked()) return;
    const b = body(method);
    if (method === 'crypto' && b.expectedTotalCents < 1000) {
      fail('Crypto minimum is $10.00 due to network fees. Use Card / Apple Pay, increase quantity, or top up Crypto Balance in My Proxies.');
      return;
    }
    if (method === 'balance' && walletCents() < b.expectedTotalCents) {
      fail('Not enough Crypto Balance. Top up in My Proxies first.');
      return;
    }
    const sig = JSON.stringify(b), wasAsking = asking;
    if (!attempt || attempt.sig !== sig) attempt = { sig, key: crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2) };
    busy = true; fail('');
    let run, r = null; try { run = api.checkout({ ...b, idempotencyKey: attempt.key }); } catch (e) { run = Promise.reject(e); }
    paint();
    try { r = await run; } catch (e) { r = null; }
    busy = asking = false;
    if (r) attempt = null;
    if (r && r.status === 'redirecting') return;
    if (r && r.status === 'balance_paid') {
      if (cat && r.wallet) cat.walletBalanceCents = Number(r.wallet.balanceCents || 0);
      if (Array.isArray(r.proxies)) { proxies = r.proxies; listState = 'ok'; listVersion++; }
      show('mine');
      toast(r.pendingSetup ? 'Paid from Crypto Balance! Florida SIM setup queued (<24h).' : 'Paid from Crypto Balance! Proxies scanned & ready.');
      return;
    }
    if (r && (r.status === 'paid' || r.status === 'pending')) { paint(); return track(r.orderId, b, r.status === 'pending'); }
    if (r && r.status === 'price_changed') { try { await loadCatalog(); } catch (e) { ready = false; } fail('Price updated to ' + money(r.totalCents) + '. Check it and buy again.'); }
    else if (r && r.status === 'cancelled') fail("Checkout closed. You weren't charged.");
    else if (r && r.status === 'declined') fail("Card declined. You weren't charged. Try again.");
    else if (r && r.error) fail(r.error);
    else { fail("We couldn't confirm the payment. Check My Proxies before you try again."); loadList(); }
    paint(); if (wasAsking) $('crypto').focus();
  }

  /* ---------- orders ---------- */
  function track(orderId, b, pending) {
    $('q').value = '';
    watch(orderId, { kind: b.kind || 'proxy_shop_buy', state: pending ? 'confirming' : 'scanning', done: 0, total: b.quantity || 1, phoneId: b.phoneId || null, productType: b.productType || 'isp' });
    show('mine'); dlg.querySelector('#ps-tab-mine').focus();
  }
  function watch(id, first) {
    if (!order || !['scanning', 'confirming'].includes(order.state)) known = new Set(proxies.map(p => p.id));
    order = { ...first, id }; say(orderText()[0]); paintMine();
    const update = o => {
      if (o.proxies) { proxies = o.proxies; listState = 'ok'; listVersion++; }
      if (cat && o.wallet) cat.walletBalanceCents = Number(o.wallet.balanceCents || 0);
      if (order && order.id === id) { const was = order.state; order = { ...o, id, proxies: null }; if (was !== order.state) say(orderText()[0]); }
      paintMine();
    };
    Promise.resolve().then(() => api.watchOrder(id, update)).catch(() => { if (order && order.id === id) { order.state = 'unknown'; paintMine(); } });
  }
  function orderText() {
    if (order.kind === 'proxy_shop_topup') {
      if (order.state === 'ready') return ['Crypto Balance credited!', 'Balance is now ' + money(order.newBalanceCents || walletCents()) + ' — ready for 3-day auto-renew & 1-click buys.'];
      if (order.state === 'confirming' || order.state === 'scanning') return ['Confirming Crypto Balance top-up', 'Your balance updates automatically as soon as the transaction confirms.'];
    }
    const n = order.total || 1, px = n === 1 ? 'proxy' : 'proxies', ph = phones.find(x => x.id === order.phoneId);
    if (order.state === 'confirming') return ['Confirming your payment', "Don't pay again. You can close this window."];
    if (order.state === 'scanning') return ['Scanning ' + n + (n === 1 ? ' IP' : ' IPs'), 'You can close this window.'];
    if (order.state === 'pending_setup') return ['USA Florida Mobile Proxy ordered', 'Fresh 4G/5G SIM setup underway — added & pushed within 24h.'];
    if (order.state === 'refunded') return ['Pool unavailable — payment refunded', order.error || 'No charge was kept.'];
    if (order.state === 'delayed') return ['Scan delayed', "Your IPs are held until they're checked."];
    if (order.state === 'unknown') return ['Order received', 'Status is delayed. Your proxies will appear here.'];
    if (!ph) return [n + ' ' + px + ' ready', 'Send them to an iPhone any time.'];
    return ph.online ? [n + ' ' + px + ' ready on ' + ph.name, 'All scanned.'] : [n + ' ' + px + ' ready', ph.name + ' is offline. They will sync when it reconnects.'];
  }

  function paintBalanceBar() {
    const bar = $('cbal-bar');
    if (!bar) return;
    const showBar = Boolean(cat && (cat.cryptoEnabled !== false || walletCents() > 0));
    bar.hidden = !showBar;
    if (!showBar) return;
    if ($('cbal-amt')) $('cbal-amt').textContent = money(walletCents());
    if ($('cbal-toggle')) {
      $('cbal-toggle').hidden = cat.cryptoEnabled === false;
      $('cbal-toggle').textContent = topupOpen ? 'Close' : '+ Add Balance';
    }
    if ($('cbal-drawer')) $('cbal-drawer').hidden = !topupOpen || cat.cryptoEnabled === false;
    if ($('cbal-presets')) {
      $('cbal-presets').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.amt) === Number(topupAmt))));
    }
    if ($('cbal-go')) {
      $('cbal-go').disabled = topupBusy;
      $('cbal-go').textContent = topupBusy ? 'Opening Crypto…' : 'Add $' + Math.max(10, Math.round(Number(topupAmt) || 25)) + ' with Crypto';
    }
  }

  function openTopupDrawer(suggestedUsd) {
    topupOpen = true;
    if (suggestedUsd && Number(suggestedUsd) >= 10) {
      topupAmt = Math.min(2000, Math.max(10, Math.ceil(Number(suggestedUsd))));
      if ($('cbal-input')) $('cbal-input').value = String(topupAmt);
    }
    if ($('cbal-err')) { $('cbal-err').hidden = true; $('cbal-err').textContent = ''; }
    paintBalanceBar();
    if ($('cbal-input')) $('cbal-input').focus();
  }

  async function startTopup() {
    if (topupBusy || !api.topupCrypto) return;
    const raw = Number($('cbal-input')?.value || topupAmt || 0);
    const errEl = $('cbal-err');
    if (!Number.isFinite(raw) || raw < 10 || raw > 2000) {
      if (errEl) { errEl.textContent = 'Enter an amount between $10 and $2,000.'; errEl.hidden = false; }
      return;
    }
    if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
    topupAmt = raw;
    topupBusy = true;
    paintBalanceBar();
    try {
      const r = await api.topupCrypto(raw);
      if (r && r.status === 'redirecting') return;
      if (errEl) { errEl.textContent = r?.error || 'Could not start Crypto top-up.'; errEl.hidden = false; }
    } catch (e) {
      if (errEl) { errEl.textContent = e?.message || 'Could not start Crypto top-up.'; errEl.hidden = false; }
    }
    topupBusy = false;
    paintBalanceBar();
  }

  /* ---------- my proxies ---------- */
  const isNew = p => (order && known && !known.has(p.id) ? 1 : 0);
  const daysLeft = p => p.pendingSetup ? 30 : ((p.expiresAt - Date.now()) / DAY);
  function paintOrder() {
    const w = $('order'), bar = w.querySelector('progress'); w.hidden = !order; if (!order) return;
    const [a, b] = orderText(), scan = order.state === 'scanning';
    w.querySelector('b').textContent = a + (scan ? ' · ' + order.done + ' of ' + order.total : ''); w.querySelector('small').textContent = b;
    bar.hidden = !scan; bar.max = order.total || 1; bar.value = order.done || 0;
  }
  function pill(p) {
    if (p.pendingSetup) return ['Setup · <24h', 'warn'];
    if (p.replacementStatus === 'requested') return ['Swap pending', 'warn'];
    if (flight.checking.has(p.id)) return ['Checking…', ''];
    if (p.score == null) return ['Not checked', ''];
    return p.score === 0 ? ['0/100 Clean', 'ok'] : [p.score + '/100 Flagged', 'warn'];
  }
  function paintMine() {
    const n = proxies.length, q = $('q').value.trim().toLowerCase();
    $('tab-mine').textContent = 'My Proxies' + (n ? ' (' + n + ')' : '');
    paintBalanceBar();
    paintOrder();
    const hits = proxies.filter(p => !q || (p.label + ' ' + (p.ip || '') + ':' + (p.port || '') + ' ' + (p.isp || '')).toLowerCase().includes(q))
      .sort((a, b) => isNew(b) - isNew(a) || (b.pendingSetup ? 1 : 0) - (a.pendingSetup ? 1 : 0) || a.expiresAt - b.expiresAt || a.n - b.n);
    const soon = proxies.filter(p => !p.pendingSetup && !p.autoRenew && daysLeft(p) > 0 && daysLeft(p) <= 3).length;
    $('find').hidden = n < 8; $('count').textContent = n + ' proxies' + (soon ? ' · ' + soon + ' expiring' : '');
    $('table').hidden = !hits.length; $('empty').hidden = !!hits.length || (!n && !!order);
    const bad = listState === 'error';
    $('empty').querySelector('span').textContent = n ? 'No proxies match.' : bad ? "Couldn't load your proxies." : listState === 'ok' ? 'No proxies yet.' : 'Loading…';
    $('first').hidden = !!n || listState === 'loading'; $('first').textContent = bad ? 'Try again' : 'Buy your first proxy';
    const act = $('list').contains(document.activeElement) && document.activeElement.dataset.key;
    $('list').replaceChildren(...hits.map(row));
    if (act) {
      const k = [...$('list').querySelectorAll('[data-key]')].find(x => x.dataset.key === act);
      const same = k || [...$('list').querySelectorAll('[data-key]')].find(x => x.dataset.key.slice(1) === act.slice(1));
      if (same) same.focus({ preventScroll: true });
    }
  }
  function row(p) {
    const li = dlg.querySelector('#ps-row-t').content.firstElementChild.cloneNode(true), g = c => li.querySelector(c);
    li.firstElementChild.replaceWith(flag(p.country, p.country));
    const ph = phones.find(x => x.id === p.phoneId), nm = g('.ps-name');
    nm.append(p.label);
    if (ph) nm.append(el('span', '', ' · ' + ph.name));
    nm.title = nm.textContent;
    const c = g('.ps-ip'), key = g('.ps-key'), rep = g('.ps-rep');
    if (p.pendingSetup || !p.ip) {
      c.firstElementChild.textContent = 'Florida 4G/5G SIM · setting up';
      c.disabled = true;
      key.hidden = true;
      rep.hidden = true;
    } else {
      const ip = p.ip + ':' + p.port;
      c.firstElementChild.textContent = ip; c.setAttribute('aria-label', 'Copy ' + ip); c.dataset.key = 'c' + p.id;
      c.addEventListener('click', () => copyIp(ip));
      key.dataset.key = 'k' + p.id; key.setAttribute('aria-label', 'Copy ' + p.label + ' with login');
      key.addEventListener('click', () => copyLogin(p.id));
      if (p.replacementStatus === 'requested' || !api.reportBad) {
        rep.hidden = true;
      } else {
        rep.dataset.key = 'r' + p.id;
        rep.textContent = flight.reporting.has(p.id) ? 'Sending…' : 'Report';
        rep.addEventListener('click', () => reportBad(p.id));
      }
    }
    if (p.score != null && p.score > 0) li.dataset.flagged = '';
    const [txt, tone] = pill(p), pl = g('.ps-pill'); pl.textContent = txt; pl.dataset.tone = tone;
    if (p.pendingSetup) {
      g('.ps-score').append(el('span', 'ps-under', 'Unlimited accs'));
    } else if (p.phoneId && p.pushedToPhone !== false) {
      g('.ps-score').append(el('span', 'ps-under', p.isp || (p.productType === 'mobile' ? 'Florida 4G/5G' : 'Clean ISP')));
    } else {
      const b = el('button', 'ps-under', 'Send to iPhone'); b.type = 'button'; b.dataset.key = 's' + p.id;
      b.setAttribute('aria-label', 'Send ' + p.label + ' to iPhone'); b.addEventListener('click', () => send(p.id));
      g('.ps-score').append(b);
    }
    const d = daysLeft(p), auto = flight.saving.has(p.id) ? flight.saving.get(p.id) : p.autoRenew, left = g('.ps-left');
    const isCryptoSrc = p.paymentProvider === 'nowpayments' || p.paymentProvider === 'wallet';
    const hasRenewErr = Boolean(p.lastRenewError);
    left.dataset.tone = p.pendingSetup ? '' : (hasRenewErr ? 'bad' : (auto ? '' : d < 1 ? 'bad' : d <= 3 ? 'warn' : ''));
    left.firstElementChild.textContent = p.pendingSetup ? '30d ready' : (d <= 0 ? 'Expired' : d < 1 ? Math.ceil(d * 24) + 'h left' : Math.ceil(d) + 'd left');
    if (p.pendingSetup) {
      left.lastElementChild.textContent = 'Starts once live';
    } else if (hasRenewErr) {
      left.lastElementChild.textContent = isCryptoSrc ? 'Low bal · turns OFF' : 'Pay fail · turns OFF';
      left.title = p.lastRenewError;
    } else if (auto) {
      left.lastElementChild.textContent = money(p.renewCents) + (isCryptoSrc ? ' · Balance' : ' · Card');
      left.title = 'Auto-renews 3 days before expiry (' + (isCryptoSrc ? 'Crypto Balance' : 'saved card') + ')';
    } else {
      left.lastElementChild.textContent = (d <= 0 ? 'Ended ' : 'Ends ') + date(p.expiresAt);
      left.title = 'Auto-renew is OFF — proxy will turn OFF on expiry';
    }
    const v = g('.ps-mini');
    const showRenewBtn = !p.pendingSetup && api.renewNow && (d <= 0 || hasRenewErr || (!auto && d <= 3 && p.renewable !== false));
    if (p.pendingSetup) {
      v.hidden = true;
    } else if (showRenewBtn) {
      v.textContent = flight.renewing.has(p.id) ? 'Renewing…' : 'Renew';
      v.dataset.tone = 'warn';
      v.setAttribute('aria-label', 'Renew ' + p.label);
      v.dataset.key = 'n' + p.id;
      v.addEventListener('click', () => triggerRenewNow(p));
    } else {
      v.setAttribute('aria-label', 'Verify ' + p.label); v.dataset.key = 'v' + p.id;
      v.addEventListener('click', () => verify(p.id));
    }
    const a = g('.ps-switch input'); a.checked = auto; a.dataset.key = 'a' + p.id; a.setAttribute('aria-label', 'Auto-renew ' + p.label); a.setAttribute('aria-busy', String(flight.saving.has(p.id)));
    a.addEventListener('change', () => { if (flight.saving.has(p.id)) a.checked = auto; else renew(p.id, a.checked, true); });
    if (p.renewable === false || p.pendingSetup) g('.ps-switch').hidden = true;
    if (d <= 0 && !api.renewNow) li.dataset.expired = '';
    return li;
  }

  async function triggerRenewNow(p) {
    if (!api.renewNow || flight.renewing.has(p.id)) return;
    const isCryptoSrc = p.paymentProvider === 'nowpayments' || p.paymentProvider === 'wallet';
    // If Crypto proxy & balance is too low & price < $10 Crypto min -> smoothly open Crypto Balance top-up drawer!
    if (isCryptoSrc && walletCents() < p.renewCents && p.renewCents < 1000 && cat?.cryptoEnabled !== false) {
      const needUsd = Math.max(10, Math.ceil((p.renewCents - walletCents()) / 100));
      openTopupDrawer(Math.max(15, needUsd));
      toast('Add Crypto Balance ($10 min) to renew ' + p.label + ' instantly.');
      return;
    }
    flight.renewing.add(p.id); paintMine();
    try {
      const r = await api.renewNow(p.id, { useBalance: isCryptoSrc && walletCents() >= p.renewCents });
      if (r && r.status === 'balance_renewed') {
        if (cat && r.wallet) cat.walletBalanceCents = Number(r.wallet.balanceCents || 0);
        if (Array.isArray(r.proxies)) { proxies = r.proxies; listState = 'ok'; listVersion++; }
        toast(p.label + ' renewed from Crypto Balance!');
      } else if (r && r.error) {
        toast(r.error);
      }
    } catch (e) { toast(e?.message || "Couldn't renew proxy. Try again."); }
    flight.renewing.delete(p.id); paintMine();
  }

  async function verify(id) {
    if (flight.checking.has(id)) return; flight.checking.add(id); paintMine();
    try {
      const r = await api.verify(id), p = find(id);
      if (p) { p.score = r.score; if (r.isp) p.isp = r.isp; toast(p.label + ': ' + r.score + '/100, checked just now'); }
    } catch (e) { toast('Check failed. Last score kept.'); }
    flight.checking.delete(id); paintMine();
  }
  async function reportBad(id) {
    if (!api.reportBad || flight.reporting.has(id)) return;
    flight.reporting.add(id); paintMine();
    try {
      await api.reportBad(id);
      const p = find(id);
      if (p) p.replacementStatus = 'requested';
      toast('Reported! Free clean replacement queued & will auto-push.');
    } catch (e) { toast("Couldn't report proxy. Try again."); }
    flight.reporting.delete(id); paintMine();
  }
  async function renew(id, on, undo) {
    if (flight.saving.has(id)) return; flight.saving.set(id, on); paintMine();
    try {
      await api.setAutoRenew(id, on);
      const p = find(id);
      if (p) { p.autoRenew = on; if (!on && undo) toast('Auto-renew off. Ends ' + date(p.expiresAt) + '.', 'Undo', () => renew(id, true)); }
    } catch (e) { toast("Couldn't change auto-renew. Try again."); }
    flight.saving.delete(id); paintMine();
  }
  async function send(id) {
    const ph = bestPhone(); if (!ph) return toast('No iPhone online.');
    if (flight.sending.has(id)) return; flight.sending.add(id);
    try { await api.send(id, ph.id); const p = find(id); if (p) { p.phoneId = ph.id; p.pushedToPhone = true; } toast('Sent to ' + ph.name); }
    catch (e) { toast("Couldn't send. Try again."); }
    flight.sending.delete(id); paintMine();
  }
  async function copyIp(ip) { try { await navigator.clipboard.writeText(ip); toast('Copied'); } catch (e) { toast("Couldn't copy. Select the IP and copy it by hand."); } }
  async function copyLogin(id) {
    const text = Promise.resolve().then(() => api.credentials(id)); text.catch(() => {});
    try {
      try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })) })]); }
      catch (e) { await navigator.clipboard.writeText(await text); }
      toast('Copied with login');
    } catch (e) { toast("Couldn't copy. Try again."); }
  }

  /* ---------- shell ---------- */
  function show(tab) {
    const nextTab = ['buy', 'mobile', 'mine'].includes(tab) ? tab : 'buy';
    s.tab = nextTab;
    dlg.dataset.tab = nextTab;
    const isBuyFlow = nextTab === 'buy' || nextTab === 'mobile';
    for (const id of ['buy', 'mobile', 'mine']) {
      const t = dlg.querySelector('#ps-tab-' + id);
      const panel = dlg.querySelector('#ps-' + id);
      const on = id === nextTab;
      if (t) { t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; }
      if (panel) panel.hidden = !on;
    }
    $('bar').hidden = !isBuyFlow;
    $('intro').hidden = !isBuyFlow;
    if (isBuyFlow) paint();
    else paintMine();
  }

  async function loadCatalog() { cat = await api.catalog(); ready = true; buildBuy(); paint(); }
  async function loadBuy() {
    fail(''); ready = false; if (cat) { buildBuy(); paint(); }
    try { phones = await api.phones(); await loadCatalog(); if (cat.closed) fail('The shop is closed right now. Your proxies keep working.'); }
    catch (e) { ready = false; if (cat) paint(); else for (const x of ['card', 'crypto']) $(x).setAttribute('aria-disabled', 'true'); fail("Couldn't load prices.", 'Try again', loadBuy); }
    paintMine();
  }
  async function loadList() {
    const v = listVersion; if (listState !== 'ok') listState = 'loading'; paintMine();
    try { const l = await api.proxies(); if (v === listVersion) proxies = l; listState = 'ok'; } catch (e) { if (!proxies.length) listState = 'error'; }
    if (!order && api.activeOrder) try { const o = await api.activeOrder(); if (o && !order) watch(o.id, o); } catch (e) { /* list still works */ }
    paintMine();
  }
  function open(tab) {
    if (!busy) { Object.assign(s, FRESH, { tab: tab || 'buy', phone: undefined }); $('qty').value = String(FRESH.qty); $('more').open = false; }
    asking = false; $('q').value = ''; $('toast').hidden = true; if (order && order.state === 'ready') order = null;
    show(tab || 'buy'); if (!dlg.open) dlg.showModal();
    return Promise.all([loadBuy(), loadList()]);
  }

  $('qty').addEventListener('input', e => { s.qty = +e.target.value; paint(); });
  $('proto').addEventListener('click', e => { const v = e.target.dataset.v; if (v) { s.proto = v; paint(); } });
  if ($('mob-proto')) $('mob-proto').addEventListener('click', e => { const v = e.target.dataset.v; if (v) { s.proto = v; paint(); } });
  $('fresh').addEventListener('click', e => { const v = e.target.dataset.v; if (v && !e.target.disabled) { s.fresh = v === 'fresh'; paint(); } });
  $('phone').addEventListener('change', e => { s.phone = e.target.value; paint(); });
  if ($('mob-phone')) $('mob-phone').addEventListener('change', e => { s.phone = e.target.value; paint(); });
  $('auto').addEventListener('change', e => { s.auto = e.target.checked; asking = false; paint(); });
  $('card').addEventListener('click', () => pay('card'));
  if ($('bal-buy')) $('bal-buy').addEventListener('click', () => pay('balance'));
  $('crypto').addEventListener('click', () => {
    if (blocked()) return;
    if (body('crypto').expectedTotalCents < 1000) { fail('Crypto minimum is $10.00 due to network fees. Use Card / Apple Pay, increase quantity, or top up Crypto Balance in My Proxies.'); return; }
    if (s.auto && !trial()) { asking = true; paint(); $('ask-ok').focus(); } else pay('crypto');
  });
  $('ask-ok').addEventListener('click', () => pay('crypto'));
  $('ask-back').addEventListener('click', () => { asking = false; paint(); $('crypto').focus(); });
  if ($('cbal-toggle')) $('cbal-toggle').addEventListener('click', () => { topupOpen = !topupOpen; if ($('cbal-err')) $('cbal-err').hidden = true; paintBalanceBar(); });
  if ($('cbal-presets')) {
    $('cbal-presets').addEventListener('click', e => {
      const btn = e.target.closest('button[data-amt]');
      if (!btn) return;
      topupAmt = Number(btn.dataset.amt || 25);
      if ($('cbal-input')) $('cbal-input').value = String(topupAmt);
      if ($('cbal-err')) $('cbal-err').hidden = true;
      paintBalanceBar();
    });
  }
  if ($('cbal-input')) {
    $('cbal-input').addEventListener('input', e => {
      const v = Number(e.target.value || 0);
      if (Number.isFinite(v) && v > 0) topupAmt = v;
      paintBalanceBar();
    });
  }
  if ($('cbal-go')) $('cbal-go').addEventListener('click', startTopup);
  $('q').addEventListener('input', paintMine);
  $('first').addEventListener('click', () => { if (listState === 'error') return loadList(); show('buy'); dlg.querySelector('#ps-tab-buy').focus(); });
  for (const [on, ms] of [['pointerenter', 0], ['focusin', 0], ['pointerleave', 1], ['focusout', 1]]) $('toast').addEventListener(on, () => hold(ms && toastMs));
  for (const t of ['keydown', 'keyup', 'keypress', 'paste']) dlg.addEventListener(t, e => e.stopPropagation());
  $('close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('mousedown', e => { if (e.target === dlg) { const r = dlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close(); } });
  dlg.querySelector('[role=tablist]').addEventListener('click', e => {
    const b = e.target.closest('button[role="tab"]');
    if (b && b.id) show(b.id.slice(7));
  });
  dlg.querySelector('[role=tablist]').addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const tabs = [...dlg.querySelectorAll('[role=tablist] button[role=tab]')].filter(b => !b.hidden);
    const idx = tabs.findIndex(b => b.getAttribute('aria-selected') === 'true');
    const next = tabs[(idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    if (next) { show(next.id.slice(7)); next.focus(); }
  });

  return {
    open,
    el,
    money,
    track,
    toast,
    reload: async () => { await Promise.all([loadCatalog(), loadList()]); },
    order: () => (cat && (isMobTab() || place()) ? body('card') : null),
    dialog: dlg,
  };
};
