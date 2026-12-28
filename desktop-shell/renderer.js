'use strict';

(function () {
  const api = window.squiddyDesktop;
  const $ = (id) => document.getElementById(id);

  let appInfo = { isMac: true, isWin: false, isLinux: false, version: '1.7.1', platform: 'darwin' };
  let auth = { authenticated: false, workspaceHasPro: false, role: 'owner', proPricePerPhone: 15, phones: [] };
  let adminInfo = { unlocked: false, active: false };
  let devices = [];
  let usbModes = [];
  let activeTab = 'jailbreak';
  let hasAutoLanded = false;
  let brandClickCount = 0;
  let brandClickTimer = null;
  const STUDIO_TABS = new Set(['studio', 'accounts', 'wall', 'media', 'vas', 'routines', 'proxies', 'mcp']);
  const WEBVIEW_TABS = new Set(['studio', 'accounts', 'wall', 'media', 'vault', 'vas', 'routines', 'proxies', 'mcp', 'billing', 'guides', 'admin', 'usb-studio']);
  let activeMethod = null;
  let userPickedMethod = false;
  let activeUsbUdid = '';
  let lastWinUsbDrives = [];
  let dopamineUseTrollStore = true;
  let squiddyEdition = 'palerain';
  let lastDopamineIpaPath = '';
  let modalTargetUdid = '';
  let proPollTimer = null;
  let palerainBusy = false;
  let updateInfoState = { available: false, dismissed: false, installing: false, latestVersion: '', url: '' };
  let checkBtnResetTimer = null;

  function resetVaSetupUi() {
    const setupBox = $('auth-va-setup-box');
    if (setupBox) setupBox.hidden = true;
    if ($('auth-va-new-pw')) $('auth-va-new-pw').value = '';
    if ($('auth-va-confirm-pw')) $('auth-va-confirm-pw').value = '';
    if ($('auth-va-cred-label')) $('auth-va-cred-label').textContent = 'Password (or VA Invite Code)';
    if ($('btn-auth-va')) $('btn-auth-va').textContent = 'Sign In';
  }

  function setAuthMode(mode) {
    const isOwner = mode !== 'va';
    $('auth-tab-owner').classList.toggle('active', isOwner);
    $('auth-tab-va').classList.toggle('active', !isOwner);
    $('auth-tab-owner').setAttribute('aria-selected', String(isOwner));
    $('auth-tab-va').setAttribute('aria-selected', String(!isOwner));
    $('auth-owner-form').hidden = !isOwner;
    $('auth-va-form').hidden = isOwner;
    $('auth-error').hidden = true;
    resetVaSetupUi();
  }

  function applyAdminUi(nextAdmin) {
    if (nextAdmin) adminInfo = { ...adminInfo, ...nextAdmin };
    const showNav = Boolean(adminInfo.unlocked);
    if ($('nav-admin-label')) $('nav-admin-label').hidden = !showNav;
    if ($('nav-btn-admin')) $('nav-btn-admin').hidden = !showNav;
    const standalone = !auth.authenticated && activeTab === 'admin';
    if ($('standalone-admin-bar')) $('standalone-admin-bar').hidden = !standalone;
    if ($('auth-gate')) $('auth-gate').hidden = Boolean(auth.authenticated) || standalone;
  }

  function applyAuthUi(nextAuth) {
    auth = nextAuth || { authenticated: false, workspaceHasPro: false, phones: [] };
    const authed = Boolean(auth.authenticated);
    const standaloneAdmin = !authed && activeTab === 'admin';
    $('auth-gate').hidden = authed || standaloneAdmin;
    if ($('standalone-admin-bar')) $('standalone-admin-bar').hidden = !standaloneAdmin;
    $('app-shell').hidden = !authed;
    $('auth-checking').hidden = true;

    if (!authed) {
      stopProPolling();
      hasAutoLanded = false;
      if (!standaloneAdmin) activeTab = 'jailbreak';
      userPickedMethod = false;
      activeUsbUdid = '';
      modalTargetUdid = '';
      devices = [];
      usbModes = [];
      $('token-modal').hidden = true;
      document.querySelectorAll('.nav-btn').forEach((btn) => {
        if (btn.id === 'nav-btn-admin') btn.hidden = !adminInfo.unlocked;
        else btn.hidden = false;
        btn.classList.toggle('active', btn.dataset.tab === 'jailbreak');
      });
      $('page-jailbreak').classList.add('active');
      $('page-devices').classList.remove('active');
      $('page-upgrade').classList.remove('active');
      $('page-webview-placeholder').classList.remove('active');
      $('webview-controls').hidden = true;
      $('usb-studio-controls').hidden = true;
      $('btn-refresh-usb').hidden = false;
      resetVaSetupUi();
      updateTopBar();
      updateHero();
      renderDevicesList();
      return;
    }

    const hasPro = Boolean(auth.workspaceHasPro);
    const isVa = auth.role === 'va';
    $('nav-pro-lock').hidden = hasPro;
    $('sidebar-pro-card').hidden = hasPro || isVa;

    // Hide owner-only tabs for VAs cleanly
    document.querySelectorAll('.nav-owner-only').forEach((el) => {
      el.hidden = isVa;
    });
    applyAdminUi(adminInfo);

    const primary = (auth.phones || [])[0];
    $('acct-label').textContent = isVa ? (auth.email || 'VA Seat') : (primary?.maskedKey || auth.name || 'Licensed');
    const tierEl = $('acct-tier');
    if (hasPro) {
      const days = primary?.proDaysRemaining;
      tierEl.textContent = isVa ? 'VA Seat · Pro Active' : (days ? `Squiddy Pro · ${days}d left` : 'Squiddy Pro Active');
      tierEl.className = 'account-tier pro';
      stopProPolling();
    } else {
      tierEl.textContent = isVa ? 'VA Seat · Standard' : (primary?.lifetime ? 'Lifetime · Standard' : 'Squiddy Standard');
      tierEl.className = 'account-tier';
    }

    // Update dynamic volume pricing on Pro Upgrade page
    const price = Number(auth.proPricePerPhone || 15);
    const tiers = auth.proTiers || { single: 15, starter: 10, fleet: 8, enterprise: 6 };
    const priceEl = $('pro-price-big');
    priceEl.replaceChildren(
      document.createTextNode(`$${price}`),
      Object.assign(document.createElement('span'), { textContent: '/mo per iPhone' })
    );
    const starterRate = tiers.starter ?? 10;
    const fleetRate = tiers.fleet ?? 8;
    const entRate = tiers.enterprise ?? 6;
    $('pro-price-tiers').textContent = `Volume pricing: $${tiers.single}/mo (1 Pro phone) · $${starterRate} (2–3) · $${fleetRate} (4–9) · $${entRate} (10+)`;
    $('pro-checkout-owner').hidden = isVa;
    $('pro-checkout-va').hidden = !isVa;

    // Land all authenticated Owners & Pro VAs straight in Studio (Standard Owners get Setup Gate + Devices & Billing + Frosted Pro Preview!)
    if (!hasAutoLanded) {
      hasAutoLanded = true;
      if (hasPro || !isVa) {
        setActiveTab('studio');
      } else {
        setActiveTab('upgrade');
      }
    } else if (hasPro && activeTab === 'upgrade') {
      setActiveTab('studio');
    }

    updateHero();
    renderDevicesList();
  }

  function stopProPolling() {
    if (proPollTimer) {
      clearInterval(proPollTimer);
      proPollTimer = null;
    }
  }

  function startProPolling() {
    stopProPolling();
    let tries = 0;
    proPollTimer = setInterval(async () => {
      tries++;
      if (tries > 45 || !auth.authenticated || auth.workspaceHasPro) {
        stopProPolling();
        return;
      }
      const st = await api.getAuthStatus().catch(() => null);
      if (st && st.workspaceHasPro) {
        $('pro-upgrade-status').textContent = 'Squiddy Pro activated! Unlocking Studio...';
        applyAuthUi(st);
      }
    }, 4000);
  }

  let aiSplitState = { open: false, provider: 'grok', ratio: 0.4, loading: false };
  let aiPromptHintTimer = null;

  function renderAiSplitUi(st) {
    if (st && typeof st === 'object') aiSplitState = { ...aiSplitState, ...st };
    const isSplitSurface = auth.authenticated && (WEBVIEW_TABS.has(activeTab) && activeTab !== 'admin');
    if ($('ai-split-controls')) $('ai-split-controls').hidden = !isSplitSurface;
    if ($('ai-split-bar')) $('ai-split-bar').hidden = !(isSplitSurface && aiSplitState.open);
    if ($('btn-ai-split-toggle')) {
      $('btn-ai-split-toggle').classList.toggle('is-open', Boolean(aiSplitState.open));
    }
    if ($('ai-split-toggle-label')) {
      if (st?.promptCopied && aiSplitState.open) {
        clearTimeout(aiPromptHintTimer);
        $('ai-split-toggle-label').textContent = appInfo.isMac ? 'Copied · ⌘V' : 'Copied · Ctrl+V';
        aiPromptHintTimer = setTimeout(() => {
          if ($('ai-split-toggle-label')) {
            $('ai-split-toggle-label').textContent = aiSplitState.open ? 'Split ON' : 'AI Split';
          }
        }, 3500);
      } else {
        $('ai-split-toggle-label').textContent = aiSplitState.open ? 'Split ON' : 'AI Split';
      }
    }
    if ($('nav-btn-ai-split')) {
      $('nav-btn-ai-split').classList.toggle('is-split-on', Boolean(aiSplitState.open));
    }
    if ($('btn-ai-prov-grok')) $('btn-ai-prov-grok').classList.toggle('is-active', aiSplitState.provider !== 'claude');
    if ($('btn-ai-prov-claude')) $('btn-ai-prov-claude').classList.toggle('is-active', aiSplitState.provider === 'claude');
    if ($('btn-ai-width')) {
      const pct = Math.round((Number(aiSplitState.ratio) || 0.4) * 100);
      $('btn-ai-width').textContent = `${pct}%`;
    }
  }

  function setActiveTab(rawTab, { fromMain = false } = {}) {
    let tab = rawTab === 'dashboard' ? 'studio' : rawTab;
    if (tab === 'admin') {
      activeTab = 'admin';
      adminInfo.unlocked = true;
      applyAdminUi(adminInfo);
      if (auth.authenticated) {
        document.querySelectorAll('.nav-btn').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.tab === 'admin');
        });
        $('page-jailbreak').classList.remove('active');
        $('page-devices').classList.remove('active');
        $('page-upgrade').classList.remove('active');
        $('page-webview-placeholder').classList.add('active');
        $('webview-controls').hidden = false;
        $('btn-wv-home').hidden = false;
        $('btn-wv-home').textContent = 'Admin Home';
        $('usb-studio-controls').hidden = true;
        $('btn-refresh-usb').hidden = true;
        $('wv-loading-text').textContent = 'Loading Squiddy Admin Panel...';
      }
      renderAiSplitUi();
      if (!fromMain) api.setViewMode('admin');
      return;
    }
    if (!auth.authenticated) return;
    // Standard users can browse embedded Studio with Frosted Pro Preview + full Devices & Billing;
    // only Direct 0ms USB Turbo stays locked to Pro.
    if (tab === 'usb-studio' && !auth.workspaceHasPro) {
      tab = 'upgrade';
    }
    activeTab = tab;
    applyAdminUi(adminInfo);
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      const target = btn.dataset.tab;
      btn.classList.toggle('active', target === tab || (tab === 'upgrade' && target === 'studio'));
    });

    const isWebView = WEBVIEW_TABS.has(tab);
    $('page-jailbreak').classList.toggle('active', tab === 'jailbreak');
    $('page-devices').classList.toggle('active', tab === 'devices');
    $('page-upgrade').classList.toggle('active', tab === 'upgrade');
    $('page-webview-placeholder').classList.toggle('active', isWebView);

    $('webview-controls').hidden = !(isWebView && tab !== 'usb-studio');
    $('btn-wv-home').hidden = tab === 'guides';
    $('btn-wv-home').textContent = tab === 'vault' ? 'Vault Home' : tab === 'billing' ? 'Billing Home' : 'Studio Home';
    $('usb-studio-controls').hidden = tab !== 'usb-studio';
    $('btn-refresh-usb').hidden = isWebView;
    renderAiSplitUi();

    const loadLabels = {
      studio: 'Loading Squiddy Live Studio...',
      accounts: 'Loading Fleet Accounts Matrix...',
      wall: 'Loading Multi-Phone Live Wall...',
      media: 'Loading Content Drive & Metadata Engine...',
      vault: 'Loading Zero-Knowledge Cloud Vault...',
      vas: 'Loading VA Team & Share Links...',
      routines: 'Loading Visual Routines (Beta)...',
      proxies: 'Opening High-Trust Fast ISP Proxy Shop...',
      mcp: 'Loading Grok Bot & Claude MCP Control...',
      billing: 'Loading Billing, Renew & Lifetime Upgrade...',
      guides: 'Loading Squiddy Jailbreak Video Guides...',
      'usb-studio': 'Opening Direct USB Turbo Control...',
    };
    if (loadLabels[tab]) $('wv-loading-text').textContent = loadLabels[tab];
    if (tab !== 'usb-studio' && !fromMain) api.setViewMode(tab);
  }

  // Hook for automated visual smoke test
  window.__smokeSwitchTab = (tab) => setActiveTab(tab);

  function selectMethod(method, { userAction = false } = {}) {
    if (userAction) userPickedMethod = true;
    activeMethod = method;
    document.querySelectorAll('.method-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.method === method);
    });
    const panels = ['palerain-mac', 'palerain-win-usb', 'dopamine-sideload', 'install-squiddy'];
    for (const p of panels) {
      const el = $(`panel-${p}`);
      if (el) el.hidden = p !== method;
    }
    if (method === 'palerain-win-usb') refreshWindowsUsbDrives();
    if (method === 'install-squiddy') updateSquiddyQr();
  }

  async function renderQrInto(imgId, url) {
    try {
      const res = await api.makeQr(url);
      if (res && res.ok && $(imgId)) $(imgId).src = res.dataUri;
    } catch {}
  }

  function updateSquiddyQr() {
    const url = `https://sctweaks.com/jb?edition=${encodeURIComponent(squiddyEdition)}`;
    $('sq-ed-palerain').classList.toggle('active', squiddyEdition === 'palerain');
    $('sq-ed-dopamine').classList.toggle('active', squiddyEdition === 'dopamine');
    $('sq-qr-url').textContent = url;
    renderQrInto('qr-install-squiddy', url);
  }

  function updateTopBar() {
    const dot = $('usb-status-dot');
    const txt = $('usb-status-text');
    const badge = $('nav-dev-count');
    const modePill = $('usb-mode-pill');

    badge.textContent = String(devices.length);
    badge.classList.toggle('online', devices.length > 0);

    const specialMode = usbModes.find((m) => m.mode === 'dfu' || m.mode === 'recovery' || m.mode === 'pongo');
    if (specialMode) {
      modePill.hidden = false;
      modePill.textContent = `● ${specialMode.label}`;
      dot.className = 'status-dot dfu';
    } else {
      modePill.hidden = true;
    }

    if (devices.length > 0) {
      const d = devices[0];
      if (!specialMode) dot.className = 'status-dot connected';
      txt.textContent =
        devices.length === 1
          ? `${d.modelName} · iOS ${d.iosVersion || '?'}`
          : `${devices.length} iPhones Connected · ${d.modelName}`;
    } else if (specialMode) {
      txt.textContent = `iPhone in ${specialMode.label}`;
    } else {
      dot.className = 'status-dot';
      txt.textContent = 'Plug in an iPhone via USB...';
    }
  }

  function makeBtn(label, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  function updateHero() {
    const hero = $('jb-hero');
    const badge = $('jb-hero-badge');
    const title = $('jb-hero-title');
    const desc = $('jb-hero-desc');
    const actions = $('jb-hero-actions');
    const pLabel = $('hero-phone-label');
    const pSub = $('hero-phone-sub');
    actions.replaceChildren();

    const hasPro = Boolean(auth.workspaceHasPro);

    if (devices.length === 0) {
      const specialMode = usbModes.find((m) => m.mode === 'dfu' || m.mode === 'recovery' || m.mode === 'pongo');
      if (specialMode) {
        hero.className = 'hero-card supported';
        badge.className = 'badge badge-amber';
        badge.textContent = `● ${specialMode.label}`;
        title.textContent = `iPhone detected in ${specialMode.label}`;
        desc.textContent =
          specialMode.mode === 'recovery'
            ? (appInfo.isMac
                ? 'Your iPhone is currently in Recovery Mode (cable icon). Continue 1-Click palera1n right now, or click Exit Recovery Mode to reboot into normal iOS.'
                : 'Your iPhone is in Recovery Mode. Boot into your Squiddy Jailbreak USB stick to continue palera1n, or hold the Side button until the Apple logo appears to reboot normally.')
            : 'Your iPhone is in DFU / PongoOS mode and ready for palera1n.';
        pLabel.textContent = specialMode.label;
        pSub.textContent = specialMode.pidHex || 'Apple USB';
        if (appInfo.isMac) {
          actions.appendChild(
            makeBtn('⚡ Continue 1-Click palera1n', 'btn btn-primary btn-lg', () => {
              selectMethod('palerain-mac', { userAction: true });
              $('panel-palerain-mac')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            })
          );
          if (specialMode.mode === 'recovery') {
            actions.appendChild(
              makeBtn('Exit Recovery Mode', 'btn btn-ghost btn-lg', () => {
                selectMethod('palerain-mac', { userAction: true });
                startPalerainRun({ exitRecovery: true });
              })
            );
          }
        } else {
          actions.appendChild(
            makeBtn('Open Windows Boot USB Guide', 'btn btn-primary btn-lg', () => {
              selectMethod('palerain-win-usb', { userAction: true });
            })
          );
        }
        return;
      }

      hero.className = 'hero-card';
      badge.className = 'badge badge-purple';
      badge.textContent = 'Plug & Play Auto-Detect';
      title.textContent = 'Plug in your iPhone to start';
      desc.textContent =
        'Connect any iPhone with a USB cable, unlock it, and tap Trust. Squiddy Desktop detects your exact model & iOS and picks the easiest 1-click setup automatically.';
      pLabel.textContent = 'Waiting for USB';
      pSub.textContent = appInfo.isWin ? 'Windows Ready' : appInfo.isLinux ? 'Linux Ready' : 'macOS Ready';
      actions.appendChild(
        makeBtn(
          hasPro ? 'Open Studio & Dashboard' : '🔒 Upgrade to Pro for PC Studio',
          hasPro ? 'btn btn-ghost' : 'btn btn-amber',
          () => setActiveTab(hasPro ? 'dashboard' : 'upgrade')
        )
      );
      return;
    }

    // When multiple iPhones are plugged in, prioritize showing a phone that still needs setup/jailbreak!
    const d = devices.find((x) => !x.hasSquiddyRemote && x.compat?.compatible) || devices[0];
    const c = d.compat;
    pLabel.textContent = devices.length > 1 ? `${d.modelName} (+${devices.length - 1})` : d.modelName;
    pSub.textContent = `iOS ${d.iosVersion || '?'} · ${d.chip}`;

    if (d.hasSquiddyRemote) {
      hero.className = 'hero-card supported';
      badge.className = 'badge badge-green';
      badge.textContent = '● Squiddy Active & Connected';
      title.textContent = `${d.modelName} (iOS ${d.iosVersion}) — Ready!`;
      desc.textContent = hasPro
        ? 'Squiddy is already running on this iPhone! Launch 0ms Direct USB Turbo Control right over your cable, or open the Cloud Fleet Dashboard.'
        : 'Squiddy is running on this iPhone! Upgrade to Squiddy Pro to unlock 0ms Direct USB Control, 45 FPS PC Studio, Multi-Wall & Cloud Container Transfer.';

      if (hasPro) {
        actions.appendChild(makeBtn('⚡ Open Direct USB Control (0ms)', 'btn btn-green btn-lg', () => launchUsbTurbo(d)));
        actions.appendChild(makeBtn('Open Cloud Dashboard', 'btn btn-primary', () => setActiveTab('dashboard')));
      } else {
        actions.appendChild(makeBtn('🔒 Upgrade to Pro — Unlock PC & USB Control', 'btn btn-amber btn-lg', () => setActiveTab('upgrade')));
      }
      actions.appendChild(
        makeBtn('Re-Jailbreak / Update', 'btn btn-ghost', () => selectMethod(c.route === 'unsupported' ? 'install-squiddy' : c.route))
      );
      return;
    }

    if (c.compatible) {
      hero.className = 'hero-card supported';
      badge.className = c.status === 'beta' ? 'badge badge-amber' : 'badge badge-green';
      badge.textContent = c.badge;
      title.textContent = c.headline;
      desc.textContent = c.summary;

      const primaryLabel =
        c.route === 'palerain-mac'
          ? '⚡ Start 1-Click palera1n Jailbreak'
          : c.route === 'palerain-win-usb'
            ? '⚡ Create 1-Click Squiddy Boot USB'
            : '⚡ Start 1-Click Dopamine + TrollStore';

      actions.appendChild(
        makeBtn(primaryLabel, 'btn btn-primary btn-lg', () => {
          if (c.squiddyEdition) squiddyEdition = c.squiddyEdition;
          if (c.route === 'dopamine-sideload') setDopamineMode(Boolean(c.canTrollStore));
          selectMethod(c.route);
          $(`panel-${c.route}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        })
      );
      actions.appendChild(
        makeBtn('Already Jailbroken? Install Squiddy →', 'btn btn-ghost', () => {
          if (c.squiddyEdition) squiddyEdition = c.squiddyEdition;
          selectMethod('install-squiddy');
        })
      );

      if (!userPickedMethod) {
        if (c.squiddyEdition) squiddyEdition = c.squiddyEdition;
        if (c.route === 'dopamine-sideload') setDopamineMode(Boolean(c.canTrollStore));
        if (activeMethod !== c.route) selectMethod(c.route);
      }
    } else {
      hero.className = 'hero-card unsupported';
      badge.className = 'badge badge-red';
      badge.textContent = c.badge;
      title.textContent = c.headline;
      desc.textContent = c.summary;
      actions.appendChild(makeBtn('See Recommended iPhones & Guides', 'btn btn-ghost', () => setActiveTab('guides')));
    }
  }

  function renderDevicesList() {
    const box = $('devices-list');
    box.replaceChildren();

    if (devices.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const h = document.createElement('h3');
      h.textContent = 'No USB iPhones detected yet';
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = appInfo.isWin
        ? 'Plug in an iPhone with a USB cable, unlock it, tap Trust, and make sure Apple Devices / iTunes USB driver is installed.'
        : 'Plug in an iPhone with a USB cable, unlock the screen, and tap Trust This Computer.';
      empty.append(h, p);
      box.appendChild(empty);
      return;
    }

    const hasPro = Boolean(auth.workspaceHasPro);

    for (const d of devices) {
      const card = document.createElement('div');
      card.className = 'device-card';

      const head = document.createElement('div');
      head.className = 'device-card-head';
      const title = document.createElement('div');
      title.className = 'device-title';
      title.textContent = `${d.modelName} (${d.deviceName})`;
      const badge = document.createElement('span');
      badge.className = d.hasSquiddyRemote
        ? 'badge badge-green'
        : d.compat.compatible
          ? 'badge badge-purple'
          : 'badge badge-red';
      badge.textContent = d.hasSquiddyRemote ? 'Squiddy Ready' : d.compat.badge;
      head.append(title, badge);

      const meta = document.createElement('div');
      meta.className = 'device-meta';
      const parts = [
        `iOS ${d.iosVersion || 'Unknown'}`,
        d.chip,
        d.arch,
        d.battery != null ? `Battery ${d.battery}%` : null,
        `UDID ${d.udid.slice(0, 10)}…`,
      ].filter(Boolean);
      for (const txt of parts) {
        const span = document.createElement('span');
        span.textContent = txt;
        meta.appendChild(span);
      }

      const pills = document.createElement('div');
      pills.className = 'device-pills';
      if (d.hasSquiddyRemote) {
        const s = document.createElement('span');
        s.className = 'method-tag tag-green';
        s.textContent = '⚡ USB Turbo Port 8765 Open';
        pills.appendChild(s);
      }
      if (d.hasSsh) {
        const s = document.createElement('span');
        s.className = 'method-tag tag-blue';
        s.textContent = 'Jailbroken (SSH Active)';
        pills.appendChild(s);
      }
      if (d.trustRequired) {
        const s = document.createElement('span');
        s.className = 'method-tag tag-amber';
        s.textContent = 'Tap "Trust" on iPhone';
        pills.appendChild(s);
      }

      const actions = document.createElement('div');
      actions.className = 'device-actions';
      if (d.hasSquiddyRemote) {
        if (hasPro) {
          actions.appendChild(makeBtn('⚡ Direct USB Control', 'btn btn-green btn-sm', () => launchUsbTurbo(d)));
        } else {
          actions.appendChild(makeBtn('🔒 Pro · USB Control', 'btn btn-amber btn-sm', () => setActiveTab('upgrade')));
        }
      }
      if (d.compat.compatible) {
        actions.appendChild(
          makeBtn('1-Click Jailbreak', 'btn btn-primary btn-sm', () => {
            if (d.compat.squiddyEdition) squiddyEdition = d.compat.squiddyEdition;
            if (d.compat.route === 'dopamine-sideload') setDopamineMode(Boolean(d.compat.canTrollStore));
            setActiveTab('jailbreak');
            selectMethod(d.compat.route, { userAction: true });
          })
        );
      }
      actions.appendChild(
        makeBtn('Install Squiddy QR', 'btn btn-ghost btn-sm', () => {
          if (d.compat.squiddyEdition) squiddyEdition = d.compat.squiddyEdition;
          setActiveTab('jailbreak');
          selectMethod('install-squiddy');
        })
      );

      card.append(head, meta, pills, actions);
      box.appendChild(card);
    }
  }

  function extractToken(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    try {
      const u = new URL(val);
      const t = u.searchParams.get('token');
      if (t) return t.trim();
    } catch {}
    return val;
  }

  async function openModal(show) {
    $('token-modal').hidden = !show;
    await api.setModalOpen(show);
  }

  async function launchUsbTurbo(device) {
    if (!auth.workspaceHasPro) {
      setActiveTab('upgrade');
      return;
    }
    if (device.savedToken) {
      const res = await api.openUsbTurbo(device.udid, device.savedToken);
      if (res && res.ok) {
        activeUsbUdid = device.udid;
        setActiveTab('usb-studio');
        return;
      }
      if (res && res.error) {
        modalTargetUdid = device.udid;
        $('token-input').value = device.savedToken || '';
        $('token-error').textContent = /pro|403|402|refused|ECONNREFUSED/i.test(String(res.error))
          ? 'Squiddy Pro is required on this iPhone for Direct USB Control (make sure Pro is active and Connect to PC is turned on).'
          : String(res.error);
        $('token-error').hidden = false;
        await openModal(true);
        return;
      }
    }
    modalTargetUdid = device.udid;
    $('token-input').value = device.savedToken || '';
    $('token-error').hidden = true;
    await openModal(true);
    $('token-input').focus();
  }

  // ---- Windows Boot USB Helpers ----
  async function refreshWindowsUsbDrives() {
    const sel = $('win-usb-select');
    const status = $('win-usb-status');
    const btnFlash = $('btn-win-usb-flash');
    sel.replaceChildren();

    const res = await api.listUsbDrives();
    if (!res.supported) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Windows-only feature (you are on macOS — use Visual palera1n!)';
      sel.appendChild(opt);
      btnFlash.disabled = true;
      status.textContent = res.note || '';
      return;
    }

    if (!res.drives.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No removable USB flash drive detected — plug one in & click Refresh';
      sel.appendChild(opt);
      btnFlash.disabled = true;
      status.textContent = 'Plug in any 1 GB+ USB stick (all data on that USB stick will be erased).';
      return;
    }

    lastWinUsbDrives = res.drives || [];
    for (const d of lastWinUsbDrives) {
      const opt = document.createElement('option');
      opt.value = String(d.diskNumber);
      const letterPart = d.letters ? ` (${d.letters})` : '';
      const largeWarn = d.isLargeExternal ? ' [LARGE EXTERNAL DRIVE]' : '';
      opt.textContent = `Disk ${d.diskNumber}: ${d.friendlyName} — ${d.sizeGB} GB${letterPart}${largeWarn}`;
      sel.appendChild(opt);
    }
    btnFlash.disabled = false;
    status.textContent = 'Ready! Click the purple button to create your Squiddy Jailbreak USB.';
  }

  function setDopamineMode(useTroll) {
    dopamineUseTrollStore = useTroll;
    $('dop-mode-troll').classList.toggle('active', useTroll);
    $('dop-mode-direct').classList.toggle('active', !useTroll);
  }

  function setPalerainButtonsDisabled(disabled) {
    const dis = Boolean(disabled) || !appInfo.isMac;
    if ($('btn-palerain-start')) $('btn-palerain-start').disabled = dis;
    if ($('btn-palerain-safemode')) $('btn-palerain-safemode').disabled = dis;
    if ($('btn-palerain-revert')) $('btn-palerain-revert').disabled = dis;
    if ($('btn-palerain-exit-recovery')) $('btn-palerain-exit-recovery').disabled = dis;
    if ($('btn-palerain-exit-recovery-adv')) $('btn-palerain-exit-recovery-adv').disabled = dis;
  }

  function updatePalerainPreflight() {
    const warnBox = $('palerain-preflight-warn');
    const warnTxt = $('palerain-preflight-text');
    const switchBtn = $('btn-palerain-switch-winusb');
    const exitRecBtn = $('btn-palerain-exit-recovery');
    if (!warnBox || !warnTxt) return;

    const inRecovery = usbModes.some((m) => m.mode === 'recovery');
    if (exitRecBtn && !palerainBusy) {
      exitRecBtn.hidden = !(appInfo.isMac && inRecovery);
    }

    if (!appInfo.isMac) {
      warnBox.hidden = false;
      warnTxt.textContent = 'Visual palera1n runs natively on macOS. On Windows, use the 1-Click Squiddy Boot USB Creator instead!';
      if (switchBtn) switchBtn.hidden = false;
      setPalerainButtonsDisabled(true);
      return;
    }

    if (switchBtn) switchBtn.hidden = true;
    const passcodeDev = devices.find((d) => d.passwordProtected && d.compat?.model?.checkm8);
    if (devices.length > 1) {
      warnBox.hidden = false;
      warnTxt.textContent = `⚠️ ${devices.length} iPhones are connected via USB. Unplug other iPhones first so palera1n only targets the one you want to jailbreak!`;
    } else if (passcodeDev) {
      warnBox.hidden = false;
      warnTxt.textContent = `⚠️ Passcode is ON on ${passcodeDev.modelName}. Disable Passcode in Settings → Face ID/Touch ID & Passcode before running palera1n on iOS 16.`;
    } else {
      warnBox.hidden = true;
    }
    if (!palerainBusy) setPalerainButtonsDisabled(false);
  }

  function applyPalerainState(st) {
    if (!st) return;
    if (typeof st.progress === 'number') $('palerain-progress').style.width = `${st.progress}%`;
    if (st.headline) $('palerain-headline').textContent = st.headline;
    if (st.instruction) $('palerain-instruction').textContent = st.instruction;

    const btns = Array.isArray(st.buttons) ? st.buttons : [];
    $('dfu-btn-side').classList.toggle('lit', btns.includes('side'));
    $('dfu-btn-vol').classList.toggle('lit', btns.includes('vol_down'));

    if (typeof st.countdown === 'number' && st.countdown > 0) {
      $('dfu-countdown').textContent = String(st.countdown);
    } else if (['dfu_entered', 'exploiting', 'pongo', 'booting'].includes(st.stage)) {
      $('dfu-countdown').textContent = '⚡';
    } else {
      $('dfu-countdown').textContent = '•';
    }

    $('btn-palerain-enter').hidden = !st.canSendEnter;
    $('btn-palerain-next-squiddy').hidden = st.stage !== 'booting';
  }

  async function startPalerainRun(opts = {}) {
    if (palerainBusy) return;
    if (!appInfo.isMac) {
      selectMethod('palerain-win-usb', { userAction: true });
      return;
    }
    palerainBusy = true;
    $('palerain-log').textContent = '';
    setPalerainButtonsDisabled(true);
    $('btn-palerain-cancel').hidden = false;
    $('btn-palerain-next-squiddy').hidden = true;
    if ($('btn-palerain-exit-recovery')) $('btn-palerain-exit-recovery').hidden = true;
    try {
      await api.startPalerain(opts);
    } catch (err) {
      palerainBusy = false;
      $('palerain-headline').textContent = 'Could not start palera1n';
      $('palerain-instruction').textContent = err.message || String(err);
      setPalerainButtonsDisabled(false);
      $('btn-palerain-cancel').hidden = true;
      updatePalerainPreflight();
    }
  }

  // ---- Wire Auth Gate Events ----
  $('auth-tab-owner').addEventListener('click', () => setAuthMode('owner'));
  $('auth-tab-va').addEventListener('click', () => setAuthMode('va'));
  $('auth-va-email')?.addEventListener('input', () => {
    if ($('auth-va-setup-box') && !$('auth-va-setup-box').hidden) resetVaSetupUi();
  });
  $('auth-va-code')?.addEventListener('input', () => {
    if ($('auth-va-setup-box') && !$('auth-va-setup-box').hidden) resetVaSetupUi();
  });
  $('btn-auth-buy').addEventListener('click', () => api.openExternal('https://sctweaks.com/#pricing'));
  $('btn-auth-support').addEventListener('click', () => api.openExternal('https://t.me/sctweaksinfo'));
  $('auth-brand')?.addEventListener('click', () => {
    brandClickCount += 1;
    clearTimeout(brandClickTimer);
    brandClickTimer = setTimeout(() => { brandClickCount = 0; }, 900);
    if (brandClickCount >= 3) {
      brandClickCount = 0;
      setActiveTab('admin');
    }
  });
  $('btn-admin-back-signin')?.addEventListener('click', () => {
    activeTab = 'jailbreak';
    api.setViewMode('jailbreak');
    applyAdminUi(adminInfo);
  });
  $('btn-sa-back')?.addEventListener('click', () => api.webviewAction('back', 'admin'));
  $('btn-sa-reload')?.addEventListener('click', () => api.webviewAction('reload', 'admin'));
  $('btn-sa-ext')?.addEventListener('click', () => api.webviewAction('open-external', 'admin'));
  $('sidebar-brand')?.addEventListener('click', () => {
    brandClickCount += 1;
    clearTimeout(brandClickTimer);
    brandClickTimer = setTimeout(() => { brandClickCount = 0; }, 900);
    if (brandClickCount >= 3) {
      brandClickCount = 0;
      setActiveTab('admin');
    }
  });
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && String(e.key || '').toLowerCase() === 'a') {
      e.preventDefault();
      setActiveTab('admin');
    }
  });

  $('auth-owner-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('auth-error').hidden = true;
    const btn = $('btn-auth-owner');
    btn.disabled = true;
    btn.textContent = 'Verifying Squiddy Key...';
    const res = await api.loginOwner($('auth-key-input').value.trim());
    btn.disabled = false;
    btn.textContent = '⚡ Activate Squiddy Desktop';
    if (res && res.ok) {
      $('auth-key-input').value = '';
      applyAuthUi(res.auth);
      api.listDevices();
    } else {
      $('auth-error').textContent = res?.error || 'Could not activate key.';
      $('auth-error').hidden = false;
    }
  });

  $('auth-va-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('auth-error').hidden = true;
    const setupBox = $('auth-va-setup-box');
    const settingPassword = setupBox && !setupBox.hidden;
    const newPassword = settingPassword ? $('auth-va-new-pw').value : '';
    const confirmPassword = settingPassword ? $('auth-va-confirm-pw').value : '';
    if (settingPassword) {
      if (newPassword.length < 8) {
        $('auth-error').textContent = 'Choose a password with at least 8 characters.';
        $('auth-error').hidden = false;
        return;
      }
      if (newPassword !== confirmPassword) {
        $('auth-error').textContent = 'Passwords do not match.';
        $('auth-error').hidden = false;
        return;
      }
    }

    const btn = $('btn-auth-va');
    btn.disabled = true;
    btn.textContent = settingPassword ? 'Saving Password...' : 'Signing in...';
    const res = await api.loginVa({
      email: $('auth-va-email').value.trim(),
      password: $('auth-va-code').value,
      newPassword: settingPassword ? newPassword : '',
      promptPasswordSetup: !settingPassword,
    });
    btn.disabled = false;

    if (res && res.needsPasswordSetup) {
      if (setupBox) setupBox.hidden = false;
      $('auth-va-cred-label').textContent = 'Invite Code (Verified ✓)';
      btn.textContent = 'Save Password & Sign In';
      $('auth-va-new-pw')?.focus();
      return;
    }

    if (res && res.ok) {
      $('auth-va-code').value = '';
      resetVaSetupUi();
      applyAuthUi(res.auth);
      api.listDevices();
    } else {
      btn.textContent = settingPassword ? 'Save Password & Sign In' : 'Sign In';
      $('auth-error').textContent = res?.error || 'Invalid username/email or password.';
      $('auth-error').hidden = false;
    }
  });

  // ---- Wire Account & Upgrade Events ----
  $('btn-sidebar-upgrade').addEventListener('click', () => setActiveTab('upgrade'));
  $('btn-acct-refresh').addEventListener('click', async () => {
    const st = await api.getAuthStatus();
    applyAuthUi(st);
    api.listDevices();
  });
  $('btn-acct-logout').addEventListener('click', async () => {
    await api.logout();
    applyAuthUi({ authenticated: false });
  });

  async function handleUpgradeClick(method) {
    const months = Number($('pro-months-select').value || 1);
    const status = $('pro-upgrade-status');
    const bStripe = $('btn-upgrade-stripe');
    const bCrypto = $('btn-upgrade-crypto');
    if (bStripe) bStripe.disabled = true;
    if (bCrypto) bCrypto.disabled = true;
    status.textContent = method === 'stripe' ? 'Opening secure Stripe Checkout...' : 'Opening Crypto Checkout...';
    try {
      const res = await api.startProUpgrade({ method, months });
      if (res && res.ok) {
        status.textContent = 'Checkout opened in your browser! Complete payment and Pro will unlock here automatically (or click Unlock Pro).';
        startProPolling();
      } else {
        status.textContent = `Error: ${res?.error || 'Checkout unavailable.'}`;
      }
    } catch (err) {
      status.textContent = `Error: ${err?.message || 'Checkout unavailable.'}`;
    } finally {
      if (bStripe) bStripe.disabled = false;
      if (bCrypto) bCrypto.disabled = false;
    }
  }

  $('btn-upgrade-stripe').addEventListener('click', () => handleUpgradeClick('stripe'));
  $('btn-upgrade-crypto').addEventListener('click', () => handleUpgradeClick('crypto'));
  $('btn-upgrade-recheck').addEventListener('click', async () => {
    $('pro-upgrade-status').textContent = 'Checking live Squiddy Pro status...';
    const st = await api.getAuthStatus();
    applyAuthUi(st);
    if (st && st.workspaceHasPro) {
      $('pro-upgrade-status').textContent = 'Squiddy Pro is now unlocked!';
      setActiveTab('dashboard');
    } else {
      $('pro-upgrade-status').textContent = 'Still showing Standard — if you just paid, wait 5 seconds and click again.';
    }
  });

  // ---- Wire Main App Events ----
  document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });
  $('nav-btn-ai-split')?.addEventListener('click', async () => {
    if (!auth.authenticated) return;
    const res = await api.toggleAiSplit?.();
    if (res) renderAiSplitUi(res);
  });
  $('btn-ai-split-toggle')?.addEventListener('click', async () => {
    const res = await api.toggleAiSplit?.();
    if (res) renderAiSplitUi(res);
  });
  $('btn-ai-prov-grok')?.addEventListener('click', async () => {
    const res = await api.setAiSplitProvider?.('grok');
    if (res) renderAiSplitUi(res);
  });
  $('btn-ai-prov-claude')?.addEventListener('click', async () => {
    const res = await api.setAiSplitProvider?.('claude');
    if (res) renderAiSplitUi(res);
  });
  $('btn-ai-width')?.addEventListener('click', async () => {
    const nextRatio = (Number(aiSplitState.ratio) || 0.4) >= 0.46 ? 0.4 : 0.5;
    const res = await api.setAiSplitRatio?.(nextRatio);
    if (res) renderAiSplitUi(res);
  });
  $('btn-ai-back')?.addEventListener('click', () => api.aiSplitAction?.('back'));
  $('btn-ai-reload')?.addEventListener('click', () => api.aiSplitAction?.('reload'));
  $('btn-ai-close')?.addEventListener('click', async () => {
    const res = await api.toggleAiSplit?.({ open: false });
    if (res) renderAiSplitUi(res);
  });

  document.querySelectorAll('.method-card').forEach((card) => {
    card.addEventListener('click', () => selectMethod(card.dataset.method, { userAction: true }));
  });

  $('btn-refresh-usb').addEventListener('click', () => api.listDevices());
  $('btn-devices-rescan').addEventListener('click', () => api.listDevices());
  $('btn-wv-back').addEventListener('click', () => api.webviewAction('back', 'dashboard'));
  $('btn-wv-reload').addEventListener('click', () => api.webviewAction('reload', 'dashboard'));
  $('btn-wv-home').addEventListener('click', () => api.webviewAction('home', 'dashboard'));
  $('btn-wv-ext').addEventListener('click', () => api.webviewAction('open-external', 'dashboard'));
  $('btn-usb-reload').addEventListener('click', () => api.webviewAction('reload', 'usb-studio'));
  $('btn-usb-exit').addEventListener('click', () => setActiveTab('devices'));
  $('btn-support-tg').addEventListener('click', () => api.openExternal('https://t.me/sctweaksinfo'));

  // ---- 1-Click Self-Updater UI ----
  function renderUpdateBanner(st) {
    if (!st) return;
    updateInfoState = { ...updateInfoState, ...st };
    const show = Boolean(updateInfoState.available && !updateInfoState.dismissed);
    const banner = $('update-banner');
    const authBar = $('auth-update-bar');
    if (banner) banner.hidden = !show;
    if (authBar) authBar.hidden = !show;

    if (show) {
      const notes = updateInfoState.notes ? ` — ${updateInfoState.notes}` : '';
      const defaultMsg = `Squiddy Desktop v${updateInfoState.latestVersion} is ready${notes} (staying logged in)`;
      if (!updateInfoState.installing) {
        if ($('update-banner-text')) $('update-banner-text').textContent = updateInfoState.error || defaultMsg;
        if ($('auth-update-text')) $('auth-update-text').textContent = updateInfoState.error || `Update v${updateInfoState.latestVersion} ready`;
      }
      const installing = Boolean(updateInfoState.installing);
      if ($('btn-update-install')) {
        $('btn-update-install').disabled = installing;
        $('btn-update-install').textContent = installing ? 'Updating...' : 'Update & Restart';
      }
      if ($('btn-auth-update-install')) {
        $('btn-auth-update-install').disabled = installing;
        $('btn-auth-update-install').textContent = installing ? 'Updating...' : 'Update & Restart';
      }
      if ($('btn-update-dismiss')) $('btn-update-dismiss').hidden = installing;
      if ($('update-progress-wrap')) $('update-progress-wrap').hidden = !installing;
    }

    if (st.manual && !st.available && $('btn-check-updates')) {
      clearTimeout(checkBtnResetTimer);
      $('btn-check-updates').textContent = st.error ? 'Offline' : `✓ v${st.currentVersion || appInfo.version}`;
      checkBtnResetTimer = setTimeout(() => {
        if ($('btn-check-updates')) $('btn-check-updates').textContent = '↻ Updates';
      }, 3600);
    }
  }

  async function triggerUpdateInstall() {
    if (updateInfoState.installing) return;
    if ($('btn-update-install')) {
      $('btn-update-install').disabled = true;
      $('btn-update-install').textContent = 'Starting...';
    }
    if ($('btn-auth-update-install')) {
      $('btn-auth-update-install').disabled = true;
      $('btn-auth-update-install').textContent = 'Starting...';
    }
    const res = await api.installUpdate?.().catch((err) => ({ ok: false, error: err?.message || 'Update failed.' }));
    if (res && !res.ok) {
      if ($('update-banner-text')) $('update-banner-text').textContent = res.error || 'Could not auto-install update.';
      if ($('auth-update-text')) $('auth-update-text').textContent = res.error || 'Could not auto-install update.';
      if ($('btn-update-install')) {
        $('btn-update-install').disabled = false;
        $('btn-update-install').textContent = res.canOpenDownload ? 'Download Update ↗' : 'Retry Update';
      }
      if ($('btn-auth-update-install')) {
        $('btn-auth-update-install').disabled = false;
        $('btn-auth-update-install').textContent = res.canOpenDownload ? 'Download ↗' : 'Retry';
      }
      if (res.canOpenDownload && res.downloadUrl) {
        api.openExternal(res.downloadUrl);
      }
    }
  }

  $('btn-update-install')?.addEventListener('click', triggerUpdateInstall);
  $('btn-auth-update-install')?.addEventListener('click', triggerUpdateInstall);
  $('btn-update-dismiss')?.addEventListener('click', async () => {
    await api.dismissUpdate?.();
  });
  $('btn-check-updates')?.addEventListener('click', async () => {
    const btn = $('btn-check-updates');
    if (btn) btn.textContent = 'Checking...';
    const st = await api.checkForUpdate?.({ manual: true }).catch(() => null);
    if (st) renderUpdateBanner(st);
  });

  $('btn-install-apple-driver').addEventListener('click', () => {
    const url = appInfo?.appleDriver?.msStoreUrl || 'https://www.apple.com/itunes/download/win64';
    api.openExternal(url);
  });

  $('btn-palerain-start').addEventListener('click', () => startPalerainRun());
  $('btn-palerain-safemode').addEventListener('click', () => startPalerainRun({ safeMode: true }));
  $('btn-palerain-exit-recovery')?.addEventListener('click', () => startPalerainRun({ exitRecovery: true }));
  $('btn-palerain-exit-recovery-adv')?.addEventListener('click', () => startPalerainRun({ exitRecovery: true }));
  $('btn-palerain-switch-winusb')?.addEventListener('click', () => selectMethod('palerain-win-usb', { userAction: true }));
  $('btn-palerain-revert').addEventListener('click', () => {
    if (window.confirm('Remove palera1n jailbreak from this iPhone? Your iOS data stays intact, but tweaks/Sileo are removed.')) {
      startPalerainRun({ forceRevert: true });
    }
  });

  $('btn-palerain-enter').addEventListener('click', async () => {
    $('btn-palerain-enter').hidden = true;
    await api.sendPalerainEnter();
  });

  $('btn-palerain-cancel').addEventListener('click', async () => {
    await api.cancelPalerain();
    palerainBusy = false;
    setPalerainButtonsDisabled(false);
    $('btn-palerain-cancel').hidden = true;
    $('btn-palerain-enter').hidden = true;
    $('dfu-btn-side').classList.remove('lit');
    $('dfu-btn-vol').classList.remove('lit');
    $('palerain-headline').textContent = 'Cancelled — Ready whenever you are';
    updatePalerainPreflight();
  });

  $('btn-palerain-next-squiddy').addEventListener('click', () => {
    squiddyEdition = 'palerain';
    selectMethod('install-squiddy');
  });

  $('btn-usb-drives-refresh').addEventListener('click', refreshWindowsUsbDrives);
  $('btn-win-usb-flash').addEventListener('click', async () => {
    const diskNumber = $('win-usb-select').value;
    if (diskNumber === '') return;
    const drive = lastWinUsbDrives.find((d) => String(d.diskNumber) === String(diskNumber));
    const driveDesc = drive
      ? `Disk ${drive.diskNumber}: ${drive.friendlyName} (${drive.sizeGB} GB${drive.letters ? ` · ${drive.letters}` : ''})`
      : `Disk ${diskNumber}`;
    const extraWarn = drive?.isLargeExternal
      ? '\n\n⚠️ WARNING: This is a LARGE external drive (>128 GB)! Double-check that it does NOT hold personal backups.'
      : '';
    if (!window.confirm(`ALL DATA on ${driveDesc} will be permanently erased to create the Squiddy Jailbreak Boot USB.${extraWarn}\n\nContinue?`)) {
      return;
    }
    $('btn-win-usb-flash').disabled = true;
    $('btn-win-usb-reboot').hidden = true;
    $('win-usb-progress-wrap').hidden = false;
    $('win-usb-progress').style.width = '5%';
    $('win-usb-status').textContent = 'Starting...';
    try {
      await api.flashWindowsUsb(Number(diskNumber));
      $('btn-win-usb-reboot').hidden = false;
    } catch (err) {
      $('win-usb-status').textContent = `Error: ${err.message || err}`;
    } finally {
      $('btn-win-usb-flash').disabled = false;
    }
  });

  $('btn-win-usb-reboot').addEventListener('click', async () => {
    const res = await api.rebootToBootMenu();
    $('win-usb-status').textContent = res.ok ? res.message : res.error;
  });

  $('dop-mode-troll').addEventListener('click', () => setDopamineMode(true));
  $('dop-mode-direct').addEventListener('click', () => setDopamineMode(false));

  $('btn-dopamine-start').addEventListener('click', async () => {
    $('btn-dopamine-start').disabled = true;
    $('dopamine-progress-wrap').hidden = false;
    $('dopamine-progress').style.width = '5%';
    $('dopamine-status').textContent = 'Preparing Dopamine sideload package...';
    try {
      const res = await api.startDopamine({ useTrollStore: dopamineUseTrollStore });
      lastDopamineIpaPath = res.ipaPath || '';
      $('btn-dopamine-reveal').hidden = !lastDopamineIpaPath;
      $('dopamine-status').textContent = `iloader is open! Sign in with Apple ID, import ${res.ipaName}, and click Install.`;
    } catch (err) {
      $('dopamine-status').textContent = `Error: ${err.message || err}`;
    } finally {
      $('btn-dopamine-start').disabled = false;
    }
  });

  $('btn-dopamine-reveal').addEventListener('click', () => {
    if (lastDopamineIpaPath) api.revealPath(lastDopamineIpaPath);
  });

  $('btn-dopamine-next-squiddy').addEventListener('click', () => {
    squiddyEdition = 'dopamine';
    selectMethod('install-squiddy');
  });

  $('sq-ed-palerain').addEventListener('click', () => { squiddyEdition = 'palerain'; updateSquiddyQr(); });
  $('sq-ed-dopamine').addEventListener('click', () => { squiddyEdition = 'dopamine'; updateSquiddyQr(); });
  $('btn-open-dashboard-after-jb').addEventListener('click', () => setActiveTab('dashboard'));
  $('btn-copy-jb-link').addEventListener('click', async () => {
    const url = `https://sctweaks.com/jb?edition=${encodeURIComponent(squiddyEdition)}`;
    try {
      await navigator.clipboard.writeText(url);
      $('btn-copy-jb-link').textContent = 'Copied ✓';
      setTimeout(() => { $('btn-copy-jb-link').textContent = 'Copy 1-Tap Setup Link'; }, 2200);
    } catch {}
  });

  // Token Modal buttons
  $('btn-token-cancel').addEventListener('click', () => openModal(false));
  $('btn-token-connect').addEventListener('click', async () => {
    const token = extractToken($('token-input').value);
    if (!token) {
      $('token-error').textContent = 'Paste your LAN/USB token or URL first.';
      $('token-error').hidden = false;
      return;
    }
    $('btn-token-connect').disabled = true;
    $('token-error').hidden = true;
    const res = await api.openUsbTurbo(modalTargetUdid, token);
    $('btn-token-connect').disabled = false;
    if (res && res.ok) {
      activeUsbUdid = modalTargetUdid;
      await openModal(false);
      setActiveTab('usb-studio');
    } else if (res && res.proRequired) {
      await openModal(false);
      setActiveTab('upgrade');
    } else {
      $('token-error').textContent = res?.error || 'Connection failed.';
      $('token-error').hidden = false;
    }
  });

  // ---- Live Main Process Subscriptions ----
  api.onAuthUpdated((nextAuth) => applyAuthUi(nextAuth));

  api.onDevicesUpdated((payload) => {
    devices = Array.isArray(payload?.devices) ? payload.devices : [];
    usbModes = Array.isArray(payload?.usbModes) ? payload.usbModes : [];
    // Dynamically hide Windows driver alert the moment usbmuxd responds!
    if (appInfo.isWin && payload?.muxService?.available) {
      $('win-driver-alert').hidden = true;
    }
    if (activeTab === 'usb-studio' && activeUsbUdid && !devices.some((d) => d.udid === activeUsbUdid)) {
      activeUsbUdid = '';
      setActiveTab('devices');
    }
    updateTopBar();
    updateHero();
    renderDevicesList();
    updatePalerainPreflight();
  });

  api.onUsbOpenedFromStudio?.((info) => {
    if (info?.udid) {
      activeUsbUdid = info.udid;
      setActiveTab('usb-studio');
    }
  });

  api.onUsbRequestToken?.((info) => {
    const dev = devices.find((d) => d.udid === info?.udid) || devices[0];
    setActiveTab('devices');
    if (dev) launchUsbTurbo(dev);
  });

  api.onPalerainState(applyPalerainState);
  api.onPalerainLog((line) => {
    const el = $('palerain-log');
    el.textContent += `${line}\n`;
    el.scrollTop = el.scrollHeight;
  });
  api.onPalerainUsbModes((modes) => {
    usbModes = Array.isArray(modes) ? modes : [];
    const special = usbModes.find((m) => m.mode === 'dfu' || m.mode === 'recovery' || m.mode === 'pongo');
    $('dfu-hw-mode').textContent = special ? special.label : 'Normal USB';
  });
  api.onPalerainExit((info) => {
    palerainBusy = false;
    setPalerainButtonsDisabled(false);
    $('btn-palerain-cancel').hidden = true;
    $('btn-palerain-enter').hidden = true;
    $('dfu-btn-side').classList.remove('lit');
    $('dfu-btn-vol').classList.remove('lit');
    if (info && info.success) {
      $('palerain-progress').style.width = '100%';
      if (info.mode === 'exit-recovery') {
        $('palerain-headline').textContent = 'Exited Recovery Mode!';
        $('palerain-instruction').textContent = 'Your iPhone is rebooting into normal iOS now (takes ~15 seconds).';
        $('btn-palerain-next-squiddy').hidden = true;
      } else if (info.mode === 'force-revert') {
        $('palerain-headline').textContent = 'palera1n Jailbreak Removed';
        $('palerain-instruction').textContent = 'Your iPhone is rebooting clean into stock iOS. Your personal iOS data remains intact.';
        $('btn-palerain-next-squiddy').hidden = true;
      } else {
        $('palerain-headline').textContent = 'Jailbreak Complete! Wait ~20s for iPhone to boot.';
        $('palerain-instruction').textContent =
          'Open the palera1n app on your iPhone Home Screen, tap Install Sileo, then click "Next: Install Squiddy" below!';
        $('btn-palerain-next-squiddy').hidden = false;
      }
    } else if (info && info.failure) {
      $('palerain-headline').textContent = info.failure.headline || `palera1n stopped (exit ${info.code ?? '?'})`;
      $('palerain-instruction').textContent = info.failure.instruction || '';
      if ($('btn-palerain-exit-recovery') && appInfo.isMac) $('btn-palerain-exit-recovery').hidden = false;
    } else if (info) {
      $('palerain-headline').textContent = `palera1n stopped (exit ${info.code ?? '?'})`;
      $('palerain-instruction').textContent =
        'Did not finish — unplug & replug the USB cable (USB-A cable works best on iPhone X, and make sure Passcode is OFF) and click Start again.';
      if ($('btn-palerain-exit-recovery') && appInfo.isMac) $('btn-palerain-exit-recovery').hidden = false;
    }
    updatePalerainPreflight();
  });
  api.onPalerainError((msg) => {
    palerainBusy = false;
    $('palerain-headline').textContent = 'Error starting palera1n';
    $('palerain-instruction').textContent = String(msg || 'Unknown error');
    setPalerainButtonsDisabled(false);
    $('btn-palerain-cancel').hidden = true;
    updatePalerainPreflight();
  });

  api.onUsbFlashProgress((p) => {
    $('win-usb-progress-wrap').hidden = false;
    $('win-usb-progress').style.width = `${p.percent || 0}%`;
    $('win-usb-status').textContent = p.message || '';
  });

  api.onDopamineProgress((p) => {
    $('dopamine-progress-wrap').hidden = false;
    $('dopamine-progress').style.width = `${p.percent || 0}%`;
    $('dopamine-status').textContent = p.message || '';
  });

  api.onAdminUpdated?.((nextAdmin) => applyAdminUi(nextAdmin));
  api.onAiSplitUpdated?.((nextSplit) => renderAiSplitUi(nextSplit));
  api.onSwitchTab?.((tab) => setActiveTab(tab, { fromMain: true }));
  api.onUpdateStatus?.((st) => renderUpdateBanner(st));
  api.onUpdateProgress?.((p) => {
    if (!p) return;
    if ($('update-progress-wrap')) $('update-progress-wrap').hidden = p.phase === 'error';
    const pct = Math.max(0, Math.min(100, Number(p.percent || 0)));
    if ($('update-progress-fill')) $('update-progress-fill').style.width = `${pct}%`;
    if ($('update-progress-pct')) $('update-progress-pct').textContent = `${pct}%`;
    if (p.message) {
      if ($('update-banner-text')) $('update-banner-text').textContent = p.message;
      if ($('auth-update-text')) $('auth-update-text').textContent = p.message;
    }
  });

  // ---- Init ----
  (async () => {
    appInfo = await api.getAppInfo();
    const adm = await api.getAdminState?.().catch(() => null);
    if (adm) applyAdminUi(adm);
    const splitInit = await api.getAiSplitState?.().catch(() => null);
    if (splitInit) renderAiSplitUi(splitInit);
    document.body.classList.add(appInfo.isWin ? 'os-win' : appInfo.isLinux ? 'os-linux' : 'os-mac');
    const osLabel = appInfo.isMac ? 'macOS' : appInfo.isWin ? 'Windows' : appInfo.isLinux ? 'Linux' : appInfo.platform;
    $('app-meta').textContent = `v${appInfo.version} · ${osLabel} (${appInfo.arch})`;
    if ($('auth-version-badge')) $('auth-version-badge').textContent = `Squiddy Desktop · v${appInfo.version}`;

    if (appInfo.isWin && appInfo.appleDriver && !appInfo.appleDriver.running) {
      $('win-driver-alert').hidden = false;
    }

    renderQrInto('qr-palen1x-guide', 'https://sctweaks.com/jb#palen1x-guide');
    renderQrInto('qr-dopamine-jb', 'https://sctweaks.com/jb?edition=dopamine');
    updateSquiddyQr();
    selectMethod(appInfo.isMac ? 'palerain-mac' : appInfo.isWin ? 'palerain-win-usb' : 'dopamine-sideload');
    updatePalerainPreflight();

    $('auth-checking').hidden = false;
    const st = await api.getAuthStatus();
    applyAuthUi(st);

    if (st && st.authenticated) {
      const initial = await api.listDevices();
      devices = Array.isArray(initial?.devices) ? initial.devices : [];
      usbModes = Array.isArray(initial?.usbModes) ? initial.usbModes : [];
      updateTopBar();
      updateHero();
      renderDevicesList();
      updatePalerainPreflight();
    }
  })();
})();
