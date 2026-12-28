/* SC tweaks — Squiddy 4.0 site. Five tabs, one static page. No network, no storage, no inline anything. */
(function () {
  'use strict';

  var SCALE_TIERS = {
    4:  { lt: 420, q3: 336, mo: 140 },
    5:  { lt: 480, q3: 384, mo: 160 },
    6:  { lt: 545, q3: 437, mo: 182 },
    7:  { lt: 610, q3: 490, mo: 204 },
    8:  { lt: 670, q3: 540, mo: 225 },
    9:  { lt: 730, q3: 593, mo: 247 },
    10: { lt: 790, q3: 645, mo: 269 },
  };
  var PLANS = {
    1: { lt: 199, q3: 165, mo: 69,  regular: { lt: null, q3: 207, mo: null } },
    2: { lt: 295, q3: 238, mo: 99,  regular: { lt: 398,  q3: 297, mo: 138 } },
    3: { lt: 349, q3: 285, mo: 119, regular: { lt: 597,  q3: 357, mo: 207 } },
  };
  var ENTERPRISE_FROM = 11;
  var TAB_IDS = ['overview', 'pricing', 'jailbreak', 'app', 'contacts'];
  var HASH_ALIASES = { plans: 'pricing', desktop: 'app', download: 'app', results: 'overview' };

  var reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- promo video overlay ---------- */
  var promo = (function () {
    var video = $('#promo-video');
    var overlay = $('#promo-overlay');
    if (!video || !overlay) return { reset: function () {} };
    var show = function () { overlay.hidden = false; };
    var hide = function () { overlay.hidden = true; };
    overlay.addEventListener('click', function () {
      hide();
      var p;
      try { p = video.play(); } catch (e) { p = null; }
      if (p && typeof p.then === 'function') {
        p.catch(function () { show(); });
      }
    });
    video.addEventListener('play', hide);
    video.addEventListener('playing', hide);
    video.addEventListener('ended', function () { video.currentTime = 0; show(); });
    video.addEventListener('error', show);
    /* the big play button comes back when the visitor leaves the tab with the video paused */
    return { reset: function () { if (video.paused) show(); } };
  })();

  /* ---------- tabs: five panels, hash deep links, back/forward ---------- */
  (function tabs() {
    var nav = $('#tabs');
    var links = $$('[data-tab]', nav);
    var panels = {};
    TAB_IDS.forEach(function (id) { panels[id] = document.getElementById(id); });
    if (!nav || !links.length || !panels.overview) return;
    var current = 'overview';

    var pauseVideos = function (root) {
      $$('video', root).forEach(function (v) {
        if (!v.paused && !v.ended) { try { v.pause(); } catch (e) { /* no-op */ } }
      });
    };

    var show = function (id) {
      if (!panels[id] || id === current) return false;
      var from = panels[current];
      pauseVideos(from);
      if (current === 'overview') promo.reset();
      TAB_IDS.forEach(function (key) {
        var on = key === id;
        if (panels[key]) panels[key].setAttribute('data-active', on ? 'true' : 'false');
      });
      links.forEach(function (a) {
        var on = a.getAttribute('data-tab') === id;
        a.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) a.setAttribute('tabindex', '0'); else a.removeAttribute('tabindex');
      });
      nav.setAttribute('data-active', id);
      current = id;
      return true;
    };

    /* a hash is a tab, an alias of a tab, or an element inside one */
    var resolve = function (hash) {
      var id = (hash || '').replace(/^#/, '');
      if (!id) return { tab: 'overview', target: null };
      if (HASH_ALIASES[id]) id = HASH_ALIASES[id];
      if (panels[id]) return { tab: id, target: null };
      var el = null;
      try { el = document.getElementById(id); } catch (e) { el = null; }
      if (!el) return null;
      var panel = el.closest ? el.closest('.tab-panel') : null;
      if (!panel || !panels[panel.id]) return null;
      return { tab: panel.id, target: el };
    };

    var scrollTo = function (top) {
      try { window.scrollTo({ top: top, left: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' }); }
      catch (e) { window.scrollTo(0, top); }
    };

    var apply = function (hash, byUser) {
      var r = resolve(hash);
      if (!r) return;
      var switched = show(r.tab);
      if (r.target) {
        var header = $('#site-header');
        var pad = (header ? header.offsetHeight : 0) + 12;
        var top = r.target.getBoundingClientRect().top + window.pageYOffset - pad;
        if (switched) window.scrollTo(0, Math.max(0, top)); else scrollTo(Math.max(0, top));
      } else if (switched || byUser) {
        window.scrollTo(0, 0);
        if (byUser && panels[r.tab] && typeof panels[r.tab].focus === 'function') {
          try { panels[r.tab].focus({ preventScroll: true }); } catch (e) { /* no-op */ }
        }
      }
    };

    /* every in-page link goes through the router, so #pricing from the hero switches the tab instead of jumping */
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!a) return;
      var hash = a.getAttribute('href');
      if (!hash || hash === '#' || !resolve(hash)) return;
      e.preventDefault();
      var r = resolve(hash);
      var clean = r.target ? hash : '#' + r.tab;
      if (window.location.hash !== clean) {
        try { window.history.pushState(null, '', clean); }
        catch (err) { window.location.hash = clean; }
      }
      apply(clean, true);
    });

    window.addEventListener('hashchange', function () { apply(window.location.hash, false); });
    window.addEventListener('popstate', function () { apply(window.location.hash, false); });

    /* keyboard: arrows move between tabs like a native tablist */
    nav.addEventListener('keydown', function (e) {
      var i = links.indexOf(document.activeElement);
      if (i < 0) return;
      var next = null;
      if (e.key === 'ArrowRight') next = links[(i + 1) % links.length];
      else if (e.key === 'ArrowLeft') next = links[(i - 1 + links.length) % links.length];
      else if (e.key === 'Home') next = links[0];
      else if (e.key === 'End') next = links[links.length - 1];
      if (!next) return;
      e.preventDefault();
      next.focus();
      next.click();
    });

    apply(window.location.hash, false);
    links.forEach(function (a) { if (a.getAttribute('aria-selected') !== 'true') a.removeAttribute('tabindex'); });
  })();

  /* ---------- showcase: containers, orbit, telemetry ---------- */
  (function showcase() {
    var orbit = $('.orbit');
    var cards = $$('[data-container]');
    var telemetryText = $('#telemetry .telemetry__text');
    if (!orbit || !cards.length) return;

    /* the system never stops for a tap or hover: it only rests off screen or under reduced motion */
    var offscreen = false;
    var outOfView = false;
    var setPaused = function () {
      orbit.setAttribute('data-paused', (offscreen || reduceMotion.matches) ? 'true' : 'false');
    };

    var activate = function (card) {
      cards.forEach(function (c) {
        var on = c === card;
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
        var status = c.querySelector('.ccard__status');
        if (status) status.textContent = on ? 'ACTIVE' : 'ISOLATED';
      });
      orbit.setAttribute('data-active', card.dataset.container || '1');
      if (telemetryText) {
        var d = card.dataset;
        telemetryText.textContent = [
          'Container 0' + d.container, d.model, d.city, d.proxy, d.tz, d.carrier
        ].filter(Boolean).join(' · ');
      }
    };

    cards.forEach(function (card) {
      card.addEventListener('click', function () { activate(card); });
    });

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        outOfView = !entries[0].isIntersecting;
        offscreen = outOfView || document.hidden;
        setPaused();
      }, { rootMargin: '80px 0px' });
      io.observe(orbit);
    }
    if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', setPaused);
    setPaused();

    /* the orbit never runs while the browser tab is hidden */
    document.addEventListener('visibilitychange', function () {
      offscreen = document.hidden || outOfView;
      setPaused();
    });
  })();

  /* ---------- pricing: billing toggle, fixed cards, scale slider ---------- */
  (function pricing() {
    var section = $('#pricing');
    if (!section) return;
    var billingBtns = $$('[data-billing]', $('#billing-toggle'));
    var range = $('#scale-range');
    var count = $('#scale-count');
    var price = $('#scale-price');
    var period = $('#scale-period');
    var per = $('#scale-per');
    var cta = $('#scale-cta');
    var manageKeyCta = $('#manage-key-cta');
    var promoForm = $('#site-promo-form');
    var promoInput = $('#site-promo-input');
    var promoApplyBtn = $('#site-promo-apply');
    var promoClearBtn = $('#site-promo-clear');
    var promoStatus = $('#site-promo-status');
    var rangeWrap = range ? range.closest('.range') : null;
    var fixed = $$('.plan[data-n]', section).filter(function (p) { return PLANS[p.getAttribute('data-n')]; });

    var initB = section.getAttribute('data-billing');
    var billing = initB === 'monthly' ? 'monthly' : (initB === 'quarterly' ? 'quarterly' : 'lifetime');
    var activePromo = null;
    var monthly = function () { return billing === 'monthly'; };
    var quarterly = function () { return billing === 'quarterly'; };
    var money = function (n) {
      var v = Math.round(n * 100) / 100;
      return '$' + (Math.floor(v) === v ? String(v) : v.toFixed(2));
    };

    var promoMatchesBilling = function (p, mode) {
      if (!p) return false;
      var isLt = mode === 'lifetime';
      if (p.planScope === 'monthly_only' && isLt) return false;
      if (p.planScope === 'lifetime_only' && !isLt) return false;
      return true;
    };
    var promoBasePct = function (mode) {
      if (!activePromo || !promoMatchesBilling(activePromo, mode)) return 0;
      if (activePromo.productScope === 'pro_only') return 0;
      return Number(activePromo.percentOff || 0);
    };
    var promoProPct = function (mode) {
      if (!activePromo || !promoMatchesBilling(activePromo, mode)) return 0;
      if (activePromo.productScope === 'base_only') return 0;
      return Number(activePromo.percentOff || 0);
    };
    var applyPct = function (amount, pct) {
      if (!(pct > 0) || !(amount > 0)) return amount;
      var cents = Math.round(amount * 100);
      var off = Math.round((cents * pct) / 100);
      return Math.max(100, cents - off) / 100;
    };
    var webCheckoutHref = function (n) {
      var prefix = monthly() ? '1m-' : (quarterly() ? '3m-' : 'life-');
      var q = 'plan=' + prefix + String(n);
      if (activePromo && activePromo.code) q += '&promo=' + encodeURIComponent(activePromo.code);
      return '/buy?' + q;
    };

    var updatePromoBanner = function (errorMsg) {
      if (promoClearBtn) promoClearBtn.hidden = !activePromo;
      if (promoApplyBtn) promoApplyBtn.textContent = activePromo ? 'Update' : 'Apply';
      if (manageKeyCta) {
        manageKeyCta.href = activePromo && activePromo.code
          ? '/renew?tab=pro&promo=' + encodeURIComponent(activePromo.code)
          : '/renew?tab=pro';
      }
      if (!promoStatus) return;
      if (errorMsg) {
        promoStatus.textContent = errorMsg;
        promoStatus.className = 'promo-bar__status promo-bar__status--error';
        promoStatus.hidden = false;
        return;
      }
      if (!activePromo) {
        promoStatus.textContent = '';
        promoStatus.className = 'promo-bar__status';
        promoStatus.hidden = true;
        return;
      }
      var bPct = promoBasePct(billing);
      var pPct = promoProPct(billing);
      if (bPct > 0 || (activePromo.productScope === 'pro_only' && pPct > 0)) {
        promoStatus.textContent = '✓ ' + activePromo.code + ' applied — ' + activePromo.summary + ' · Auto-applied at checkout.';
        promoStatus.className = 'promo-bar__status promo-bar__status--ok';
      } else {
        promoStatus.textContent = 'Code ' + activePromo.code + ' (' + activePromo.summary + ') — switch Billing above to preview.';
        promoStatus.className = 'promo-bar__status promo-bar__status--warn';
      }
      promoStatus.hidden = false;
    };

    var renderFixed = function () {
      var bPct = promoBasePct(billing);
      fixed.forEach(function (card) {
        var n = parseInt(card.getAttribute('data-n'), 10);
        var plan = PLANS[n];
        var baseGross = monthly() ? plan.mo : (quarterly() ? plan.q3 : plan.lt);
        var basePaid = applyPct(baseGross, bPct);
        var amount = $('.plan__amount', card);
        var perEl = $('.plan__period', card);
        var regular = $('.plan__regular', card);
        var wasLabel = $('.plan__was-label', card);
        var alt = $('.plan__alt', card);
        var btn = $('.plan__cta', card);
        if (amount) amount.textContent = money(basePaid);
        if (perEl) perEl.textContent = monthly() ? '/ mo' : (quarterly() ? '/ 3 mo' : 'once');
        var regVal = bPct > 0
          ? baseGross
          : (plan.regular ? (monthly() ? plan.regular.mo : (quarterly() ? plan.regular.q3 : plan.regular.lt)) : null);
        if (regular) {
          regular.textContent = regVal ? money(regVal) : '';
          regular.hidden = !regVal;
        }
        if (wasLabel) {
          wasLabel.textContent = bPct > 0 ? ('−' + bPct + '%') : 'reg.';
          wasLabel.hidden = !regVal;
        }
        if (alt) {
          var prefix = (regular && regVal) ? '· ' : '';
          var ltShow = applyPct(plan.lt, promoBasePct('lifetime'));
          var moShow = applyPct(plan.mo, promoBasePct('monthly'));
          if (monthly()) alt.textContent = prefix + 'or ' + money(ltShow) + ' lifetime';
          else if (quarterly()) alt.textContent = prefix + '≈ ' + money(Math.round(basePaid / 3)) + '/mo';
          else alt.textContent = prefix + 'or ' + money(moShow) + '/mo';
        }
        if (btn) {
          btn.textContent = 'Get ' + n + (n === 1 ? ' iPhone' : ' iPhones') + ' →';
          btn.href = webCheckoutHref(n);
          btn.removeAttribute('target');
        }
      });
    };

    var renderScale = function () {
      if (!range) return;
      var n = parseInt(range.value, 10);
      if (rangeWrap) rangeWrap.setAttribute('data-n', String(n));
      if (n >= ENTERPRISE_FROM || !SCALE_TIERS[n]) {
        if (count) count.textContent = '11+';
        if (price) price.textContent = 'Custom';
        if (period) period.textContent = 'Enterprise';
        if (per) per.textContent = 'Tailored fleet pricing + $6/mo Pro';
        if (cta) { cta.textContent = 'Talk to @sctweaksinfo ↗'; cta.href = 'https://t.me/sctweaksinfo'; }
        range.setAttribute('aria-valuetext', '11 or more iPhones, custom Enterprise pricing');
        return;
      }
      var tier = SCALE_TIERS[n];
      var bPct = promoBasePct(billing);
      var grossAmount = monthly() ? tier.mo : (quarterly() ? tier.q3 : tier.lt);
      var amount = applyPct(grossAmount, bPct);
      var ltShow = applyPct(tier.lt, promoBasePct('lifetime'));
      var moShow = applyPct(tier.mo, promoBasePct('monthly'));
      var discPrefix = bPct > 0 ? ('was ' + money(grossAmount) + ' (−' + bPct + '%) · ') : '';
      if (count) count.textContent = String(n);
      if (price) price.textContent = money(amount);
      if (period) period.textContent = monthly() ? '/ mo' : (quarterly() ? '/ 3 mo' : 'once');
      if (per) {
        if (monthly()) per.textContent = discPrefix + '≈ ' + money(Math.round(amount / n)) + '/iPhone · or ' + money(ltShow) + ' life';
        else if (quarterly()) per.textContent = discPrefix + '≈ ' + money(Math.round(amount / 3)) + '/mo · 90d pass';
        else per.textContent = discPrefix + '≈ ' + money(Math.round(amount / n)) + '/iPhone · or ' + money(moShow) + '/mo';
      }
      if (cta) { cta.textContent = 'Get ' + n + ' iPhones →'; cta.href = webCheckoutHref(n); cta.removeAttribute('target'); }
      range.setAttribute('aria-valuetext', n + ' iPhones, ' + money(amount) + (monthly() ? ' per month' : (quarterly() ? ' for 3 months' : ' once')));
    };

    var render = function () {
      section.setAttribute('data-billing', billing);
      billingBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-billing') === billing ? 'true' : 'false'); });
      renderFixed();
      renderScale();
      updatePromoBanner('');
    };

    var validateSitePromo = function (rawCode, autoSwitch) {
      var clean = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!clean) {
        activePromo = null;
        render();
        updatePromoBanner('Enter a discount code first.');
        return;
      }
      if (promoInput) promoInput.value = clean;
      if (promoApplyBtn) promoApplyBtn.disabled = true;
      fetch('/api/promo-validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean }),
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (!res.ok || !res.data || !res.data.ok || !res.data.promo) {
            activePromo = null;
            render();
            updatePromoBanner((res.data && res.data.error) || 'Discount code is invalid or expired.');
            return;
          }
          activePromo = res.data.promo;
          if (autoSwitch) {
            if (activePromo.planScope === 'monthly_only' && billing === 'lifetime') billing = 'monthly';
            if (activePromo.planScope === 'lifetime_only') billing = 'lifetime';
          }
          render();
        })
        .catch(function () {
          updatePromoBanner('Could not validate discount code right now.');
        })
        .finally(function () {
          if (promoApplyBtn) promoApplyBtn.disabled = false;
        });
    };

    if (promoInput) {
      promoInput.addEventListener('input', function () {
        var clean = promoInput.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (promoInput.value !== clean) promoInput.value = clean;
      });
    }
    if (promoForm) {
      promoForm.addEventListener('submit', function (e) {
        e.preventDefault();
        validateSitePromo(promoInput ? promoInput.value : '', true);
      });
    }
    if (promoClearBtn) {
      promoClearBtn.addEventListener('click', function () {
        activePromo = null;
        if (promoInput) promoInput.value = '';
        render();
      });
    }

    try {
      var qs = new URLSearchParams(window.location.search);
      var urlPromo = (qs.get('promo') || qs.get('code') || '').trim();
      if (urlPromo) {
        var pricingTabBtn = document.querySelector('#tabs [data-tab="pricing"]');
        if (pricingTabBtn && !window.location.hash) {
          pricingTabBtn.click();
        }
        validateSitePromo(urlPromo, true);
      }
    } catch (e) { /* ignore */ }

    /* Seasonal Christmas 40% OFF strip (auto-hides after Dec 31, 2026 UTC) */
    (function christmasSale() {
      var XMAS_END_MS = Date.UTC(2026, 11, 31, 23, 59, 59);
      var isLive = Date.now() <= XMAS_END_MS;
      var bar = $('#xmas-bar');
      var heroCta = $('#hero-xmas-cta');
      var joinCta = $('#join-xmas-cta');
      if (!isLive) {
        if (bar) bar.hidden = true;
        if (heroCta) heroCta.textContent = 'See Pricing';
        if (joinCta) joinCta.textContent = 'See Pricing';
        return;
      }
      var triggerXmas = function (e) {
        if (e) e.preventDefault();
        var pricingTab = document.querySelector('#tabs [data-tab="pricing"]');
        if (pricingTab) pricingTab.click();
        validateSitePromo('CHRISTMAS', false);
      };
      var applyBtn = $('#xmas-apply-btn');
      var codeBtn = $('#xmas-code-btn');
      if (applyBtn) applyBtn.addEventListener('click', triggerXmas);
      if (codeBtn) codeBtn.addEventListener('click', triggerXmas);
      if (heroCta) heroCta.addEventListener('click', triggerXmas);
      if (joinCta) joinCta.addEventListener('click', triggerXmas);
    })();

    billingBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        var next = b.getAttribute('data-billing');
        billing = next === 'monthly' ? 'monthly' : (next === 'quarterly' ? 'quarterly' : 'lifetime');
        render();
      });
    });
    if (range) {
      range.addEventListener('input', function () { renderScale(); });
      range.addEventListener('change', function () { renderScale(); });
    }
    render();
  })();

  /* ---------- jailbreak: device + iOS picker, verdict, tutorial highlight ---------- */
  (function jailbreak() {
    var picker = $('#jb-picker');
    var verdict = $('#jb-verdict');
    if (!picker || !verdict) return;
    var deviceBtns = $$('[data-device]', picker);
    var iosBtns = $$('[data-ios]', picker);
    var tuts = { palera1n: $('#tut-palera1n'), dopamine: $('#tut-dopamine') };
    var DEVICE_LABEL = {
      a11: 'iPhone 6s – X (A9–A11)',
      a13: 'iPhone XS · 11 · SE 2 (A12–A13)',
      a16: 'iPhone 12 – 15 Pro Max',
      'new': 'iPhone 16+',
    };
    var IOS_LABEL = {
      '15_166': 'iOS 15.0 – 16.6.1',
      '167': 'iOS 16.7.x',
      '170_173': 'iOS 17.0 – 17.3.1',
      '174_187': 'iOS 17.4 – 18.7.1',
      '260': 'iOS 26.0 – 26.0.1',
      other: 'Newer / Other iOS',
    };
    var device = 'a11';
    var ios = '15_166';

    var decide = function () {
      if (device === 'new' || ios === 'other') return 'unsupported';
      if (device === 'a11') {
        if (ios === '15_166' || ios === '167') return 'palera1n';
        return 'unsupported';
      }
      if (device === 'a13') {
        if (ios === '15_166' || ios === '170_173' || ios === '174_187' || ios === '260') return 'dopamine';
        return 'unsupported';
      }
      if (device === 'a16') {
        if (ios === '15_166' || ios === '170_173') return 'dopamine';
        return 'unsupported';
      }
      return 'unsupported';
    };

    var render = function () {
      var v = decide();
      deviceBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-device') === device ? 'true' : 'false'); });
      iosBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-ios') === ios ? 'true' : 'false'); });
      verdict.setAttribute('data-verdict', v);
      var summary = DEVICE_LABEL[device] + ' on ' + IOS_LABEL[ios];
      $$('.jb-summary', verdict).forEach(function (s) { s.textContent = summary; });
      Object.keys(tuts).forEach(function (key) {
        if (tuts[key]) tuts[key].setAttribute('data-highlight', key === v ? 'true' : 'false');
      });
    };

    deviceBtns.forEach(function (b) { b.addEventListener('click', function () { device = b.getAttribute('data-device'); render(); }); });
    iosBtns.forEach(function (b) { b.addEventListener('click', function () { ios = b.getAttribute('data-ios'); render(); }); });
    render();
  })();

  /* ---------- tutorials: chapter pills, current chapter, copy buttons ---------- */
  (function tutorials() {
    $$('.tut').forEach(function (tut) {
      var video = $('video', tut);
      var chapters = $$('.chapter[data-seek]', tut);
      if (video && chapters.length) {
        var starts = chapters.map(function (c) { return parseFloat(c.getAttribute('data-seek')) || 0; });
        var mark = function (t) {
          var idx = 0;
          for (var i = 0; i < starts.length; i++) { if (t >= starts[i] - 0.25) idx = i; }
          chapters.forEach(function (c, i) {
            if (i === idx) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current');
          });
        };
        chapters.forEach(function (c, i) {
          c.addEventListener('click', function () {
            var seek = function () {
              try { video.currentTime = starts[i]; } catch (e) { /* metadata not ready yet */ }
              var p;
              try { p = video.play(); } catch (e) { p = null; }
              if (p && typeof p.catch === 'function') p.catch(function () { /* autoplay refused: the visitor presses play */ });
              mark(starts[i]);
            };
            if (video.readyState >= 1) seek();
            else {
              video.addEventListener('loadedmetadata', seek, { once: true });
              try { video.load(); } catch (e) { /* no-op */ }
            }
            var frame = video.closest('.tut__frame') || video;
            var r = frame.getBoundingClientRect();
            var header = $('#site-header');
            var pad = (header ? header.offsetHeight : 0) + 8;
            if (r.top < pad || r.bottom > window.innerHeight) {
              try { window.scrollTo({ top: r.top + window.pageYOffset - pad, behavior: reduceMotion.matches ? 'auto' : 'smooth' }); }
              catch (e) { window.scrollTo(0, r.top + window.pageYOffset - pad); }
            }
          });
        });
        video.addEventListener('timeupdate', function () { mark(video.currentTime || 0); });
        mark(0);
      }

      $$('[data-copy]', tut).forEach(function (btn) {
        var row = btn.closest('.cmd__row');
        var code = row ? $('code', row) : null;
        if (!code) return;
        var original = btn.textContent;
        var timer = 0;
        var done = function (ok) {
          btn.textContent = ok ? 'Copied' : 'Select & copy';
          btn.setAttribute('data-state', ok ? 'done' : 'fail');
          window.clearTimeout(timer);
          timer = window.setTimeout(function () { btn.textContent = original; btn.removeAttribute('data-state'); }, 1800);
        };
        var selectCode = function () {
          try {
            var range = document.createRange();
            range.selectNodeContents(code);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            return true;
          } catch (e) { return false; }
        };
        btn.addEventListener('click', function () {
          var text = code.textContent;
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(selectCode()); });
          } else {
            done(selectCode());
          }
        });
      });
    });
  })();

  /* ---------- architecture: five walls, one layer at a time ---------- */
  (function walls() {
    var arch = $('#architecture');
    var buttons = $$('.layer__btn', arch);
    if (!arch || !buttons.length) return;
    var capTitle = $('#arch-caption-title');
    var capText = $('#arch-caption-text');
    var row = $('#arch-layers');
    var STEP_MS = 3800;
    var step = 1, inView = false, holdUntil = 0;

    var setStep = function (n, byUser) {
      step = n;
      arch.setAttribute('data-step', String(n));
      buttons.forEach(function (b) {
        var on = b.getAttribute('data-layer') === String(n);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) {
          var t = $('.layer__title', b), x = $('.layer__text', b);
          if (capTitle && t) capTitle.textContent = t.textContent;
          if (capText && x) capText.textContent = x.textContent;
          if (row && row.scrollWidth > row.clientWidth + 2 && (byUser || inView)) {
            var left = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
            if (typeof row.scrollTo === 'function') row.scrollTo({ left: left, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
            else row.scrollLeft = left;
          }
        }
      });
    };

    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        var n = parseInt(b.getAttribute('data-layer'), 10) || 1;
        holdUntil = Date.now() + 9000;
        setStep(n, true);
      });
    });

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { inView = e.isIntersecting; });
      }, { rootMargin: '0px 0px -10% 0px', threshold: 0.2 });
      io.observe(arch);
    } else {
      inView = true;
    }

    window.setInterval(function () {
      if (!inView || document.hidden || reduceMotion.matches || Date.now() < holdUntil) return;
      setStep(step % buttons.length + 1, false);
    }, STEP_MS);

    setStep(1, false);
  })();

  /* ---------- FAQ: one open at a time per group ---------- */
  (function faq() {
    $$('.faq').forEach(function (group) {
      var items = $$('details.faq-item', group);
      items.forEach(function (d) {
        d.addEventListener('toggle', function () {
          if (!d.open) return;
          items.forEach(function (o) { if (o !== d && o.open) o.open = false; });
        });
      });
    });
  })();
})();
