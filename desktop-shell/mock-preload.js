/* Browser-only mock for Electron preload `window.squiddyDesktop`.
   Loaded ONLY by preview-server.mjs when previewing /desktop-shell/ in a normal browser.
   Zero backend calls, zero Electron dependencies. */
'use strict';

(function () {
  if (window.squiddyDesktop) return;

  const qs = new URLSearchParams(window.location.search);
  const startUnauth = qs.get('auth') === '1';
  const startStandard = qs.get('plan') === 'standard';
  const startVa = qs.get('role') === 'va';

  const listeners = new Map();
  const emit = (ch, data) => {
    const arr = listeners.get(ch);
    if (!arr) return;
    for (const fn of arr) {
      try { fn(data); } catch {}
    }
  };
  const on = (ch, cb) => {
    if (!listeners.has(ch)) listeners.set(ch, new Set());
    listeners.get(ch).add(cb);
    return () => listeners.get(ch)?.delete(cb);
  };

  let authState = startUnauth
    ? { authenticated: false, workspaceHasPro: false, role: 'owner', proPricePerPhone: 15, phones: [] }
    : {
        authenticated: true,
        workspaceHasPro: !startStandard,
        role: startVa ? 'va' : 'owner',
        name: startVa ? 'Alex (Morning Shift)' : 'Agency Demo',
        maskedKey: 'SBX-DEMO-••••-3333',
        proPricePerPhone: 10,
        proDaysRemaining: startStandard ? 0 : 24,
        phones: [
          { licenseId: 'demo-phone-1', deviceLabel: 'iPhone X · Studio #1', online: true, proActive: !startStandard },
          { licenseId: 'demo-phone-2', deviceLabel: 'iPhone 8 Plus · UK Growth', online: true, proActive: !startStandard },
        ],
      };

  let aiSplitState = { open: false, provider: 'grok', ratio: 0.4, loading: false };
  const mockDevices = [
    {
      udid: '00008020-DEMO0001',
      name: 'iPhone X · Studio #1',
      model: 'iPhone X',
      productType: 'iPhone10,6',
      iosVersion: '16.7.10',
      chip: 'A11',
      recommendedMethod: 'palerain-mac',
      supported: true,
      jailbroken: true,
      hasSavedToken: true,
      mode: 'normal',
    },
    {
      udid: '00008110-DEMO0002',
      name: 'iPhone 13 · Dopamine #2',
      model: 'iPhone 13',
      productType: 'iPhone14,5',
      iosVersion: '16.5.1',
      chip: 'A15',
      recommendedMethod: 'dopamine-sideload',
      supported: true,
      jailbroken: false,
      hasSavedToken: false,
      mode: 'normal',
    },
  ];

  // Visual preview iframe for embedded Dashboard tabs when viewing /desktop-shell/ in a browser
  let previewFrame = null;
  let splitPane = null;
  const TAB_TO_DASH_HASH = {
    studio: '/dashboard',
    accounts: '/dashboard#accounts',
    wall: '/dashboard#wall',
    media: '/dashboard#media',
    vault: '/dashboard#vault',
    vas: '/dashboard#vas',
    routines: '/dashboard#routines',
    mcp: '/dashboard#mcp',
    proxies: '/dashboard#proxies',
    billing: '/dashboard#billing',
    guides: '/jb',
  };

  function ensureBrowserStage(show, targetUrl) {
    const ws = document.getElementById('native-workspace');
    if (!ws) return;
    if (!show) {
      if (previewFrame) previewFrame.hidden = true;
      if (splitPane) splitPane.hidden = true;
      return;
    }
    if (!previewFrame) {
      previewFrame = document.createElement('iframe');
      previewFrame.id = 'preview-embedded-dashboard';
      previewFrame.title = 'Squiddy Studio Embedded Preview';
      previewFrame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#0b0c0e;z-index:20;';
      ws.style.position = 'relative';
      ws.appendChild(previewFrame);
    }
    if (!splitPane) {
      splitPane = document.createElement('aside');
      splitPane.id = 'preview-ai-split-pane';
      splitPane.style.cssText = 'position:absolute;top:0;right:0;bottom:0;width:40%;background:#111318;border-left:1px solid rgba(255,255,255,0.1);z-index:25;padding:24px;color:#f4f5f6;font-family:system-ui,sans-serif;overflow:auto;';
      const title = document.createElement('h3');
      title.textContent = 'AI Split-Screen Preview (Grok / Claude)';
      title.style.cssText = 'margin:0 0 8px;font-size:16px;';
      const copy = document.createElement('p');
      copy.textContent = 'In Squiddy Desktop (Electron), this right-hand pane hosts the user\'s own Grok or Claude session side-by-side next to Live Studio ($0 API cost).';
      copy.style.cssText = 'margin:0;color:#a7abb3;font-size:13px;line-height:1.5;';
      splitPane.append(title, copy);
      splitPane.hidden = true;
      ws.appendChild(splitPane);
    }
    const nextUrl = targetUrl || '/dashboard';
    if (previewFrame.dataset.url !== nextUrl) {
      previewFrame.dataset.url = nextUrl;
      previewFrame.src = nextUrl;
    }
    previewFrame.hidden = false;
    const pct = Math.round((aiSplitState.ratio || 0.4) * 100);
    if (aiSplitState.open) {
      previewFrame.style.width = `${100 - pct}%`;
      splitPane.style.width = `${pct}%`;
      splitPane.hidden = false;
    } else {
      previewFrame.style.width = '100%';
      splitPane.hidden = true;
    }
  }

  function makePlaceholderQrSvg(label) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180"><rect width="180" height="180" rx="12" fill="#fff"/><rect x="16" y="16" width="44" height="44" fill="#0b0c0e"/><rect x="24" y="24" width="28" height="28" fill="#fff"/><rect x="30" y="30" width="16" height="16" fill="#0b0c0e"/><rect x="120" y="16" width="44" height="44" fill="#0b0c0e"/><rect x="128" y="24" width="28" height="28" fill="#fff"/><rect x="134" y="30" width="16" height="16" fill="#0b0c0e"/><rect x="16" y="120" width="44" height="44" fill="#0b0c0e"/><rect x="24" y="128" width="28" height="28" fill="#fff"/><rect x="30" y="134" width="16" height="16" fill="#0b0c0e"/><rect x="76" y="76" width="28" height="28" rx="4" fill="#0b0c0e"/><rect x="120" y="84" width="14" height="14" fill="#0b0c0e"/><rect x="144" y="120" width="20" height="20" fill="#0b0c0e"/><rect x="84" y="132" width="16" height="28" fill="#0b0c0e"/><text x="90" y="174" text-anchor="middle" font-family="monospace" font-size="9" fill="#555">${String(label || 'QR PREVIEW').slice(0, 22)}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  window.squiddyDesktop = {
    getAppInfo: async () => ({ isMac: true, isWin: false, isLinux: false, version: '1.7.1', platform: 'darwin', arch: 'arm64' }),
    getAuthStatus: async () => ({ ...authState }),
    loginOwner: async (licenseKey) => {
      authState = {
        authenticated: true,
        workspaceHasPro: true,
        role: 'owner',
        name: 'Agency Demo',
        maskedKey: String(licenseKey || 'SBX-DEMO-1111-2222-3333').slice(0, 12) + '••••',
        proPricePerPhone: 10,
        proDaysRemaining: 24,
        phones: mockDevices.map((d, i) => ({ licenseId: `demo-phone-${i + 1}`, deviceLabel: d.name, online: true, proActive: true })),
      };
      emit('auth:updated', authState);
      return { ok: true, ...authState };
    },
    loginVa: async ({ email }) => {
      authState = {
        authenticated: true,
        workspaceHasPro: true,
        role: 'va',
        name: email || 'Alex (VA)',
        maskedKey: 'VA Session',
        proPricePerPhone: 10,
        phones: [{ licenseId: 'demo-phone-1', deviceLabel: 'iPhone X · Studio #1', online: true, proActive: true }],
      };
      emit('auth:updated', authState);
      return { ok: true, ...authState };
    },
    logout: async () => {
      ensureBrowserStage(false);
      authState = { authenticated: false, workspaceHasPro: false, role: 'owner', proPricePerPhone: 15, phones: [] };
      emit('auth:updated', authState);
      return { ok: true };
    },
    startProUpgrade: async () => ({ ok: true, message: 'Preview mode — upgrade checkout opens in Stripe/Crypto on production.' }),

    listDevices: async () => {
      setTimeout(() => emit('devices:updated', mockDevices), 40);
      return mockDevices;
    },
    setViewMode: async (mode, opts = {}) => {
      const targetTab = opts.tab || mode;
      if (mode === 'native' || mode === 'jailbreak' || mode === 'devices' || mode === 'upgrade') {
        ensureBrowserStage(false);
      } else {
        ensureBrowserStage(true, TAB_TO_DASH_HASH[targetTab] || '/dashboard');
      }
      return { ok: true };
    },
    openAdmin: async () => ({ ok: false, error: 'Admin panel is excluded from the public UI preview repo.' }),
    getAdminState: async () => ({ unlocked: false, active: false }),
    setModalOpen: async () => ({ ok: true }),
    webviewAction: async (action) => {
      if (action === 'reload' && previewFrame) previewFrame.src = previewFrame.src;
      if (action === 'external' && previewFrame) window.open(previewFrame.src, '_blank', 'noopener');
      return { ok: true };
    },
    openUsbTurbo: async () => {
      ensureBrowserStage(true, '/dashboard');
      return { ok: true };
    },
    saveUsbToken: async () => ({ ok: true }),
    getAiSplitState: async () => ({ ...aiSplitState }),
    toggleAiSplit: async (opts = {}) => {
      aiSplitState.open = typeof opts.open === 'boolean' ? opts.open : !aiSplitState.open;
      if (opts.provider) aiSplitState.provider = opts.provider;
      ensureBrowserStage(!previewFrame?.hidden, previewFrame?.dataset?.url);
      emit('ai-split:updated', { ...aiSplitState });
      return { ok: true, ...aiSplitState };
    },
    setAiSplitProvider: async (provider) => {
      aiSplitState.provider = provider || 'grok';
      emit('ai-split:updated', { ...aiSplitState });
      return { ok: true, ...aiSplitState };
    },
    setAiSplitRatio: async (ratio) => {
      aiSplitState.ratio = Number(ratio) || 0.4;
      ensureBrowserStage(!previewFrame?.hidden, previewFrame?.dataset?.url);
      emit('ai-split:updated', { ...aiSplitState });
      return { ok: true, ...aiSplitState };
    },
    aiSplitAction: async (action) => {
      if (action === 'close') {
        aiSplitState.open = false;
        ensureBrowserStage(!previewFrame?.hidden, previewFrame?.dataset?.url);
        emit('ai-split:updated', { ...aiSplitState });
      }
      return { ok: true };
    },
    makeQr: async (text) => makePlaceholderQrSvg(text),
    openExternal: async (url) => { if (url) window.open(url, '_blank', 'noopener'); return { ok: true }; },
    revealPath: async () => ({ ok: true }),

    startPalerain: async () => {
      emit('palerain:state', { step: 'waiting_enter', progress: 35, headline: 'Preview Mode: Ready for DFU countdown', instruction: 'This is a static UI preview — no real USB jailbreak runs in the browser.' });
      return { ok: true };
    },
    sendPalerainEnter: async () => ({ ok: true }),
    cancelPalerain: async () => ({ ok: true }),
    listUsbDrives: async () => [{ diskNumber: 2, label: 'SanDisk Ultra 32GB (Demo USB)', sizeGB: 32 }],
    flashWindowsUsb: async () => ({ ok: true, message: 'UI preview only — USB flashing runs in Squiddy Desktop.' }),
    rebootToBootMenu: async () => ({ ok: true }),
    startDopamine: async () => ({ ok: true, message: 'UI preview only — sideloader opens in Squiddy Desktop.' }),

    checkForUpdate: async () => ({ ok: true, available: false, latestVersion: '1.7.1' }),
    installUpdate: async () => ({ ok: true }),
    dismissUpdate: async () => ({ ok: true }),

    onAuthUpdated: (cb) => on('auth:updated', cb),
    onAdminUpdated: (cb) => on('admin:updated', cb),
    onAiSplitUpdated: (cb) => on('ai-split:updated', cb),
    onSwitchTab: (cb) => on('nav:switch-tab', cb),
    onUpdateStatus: (cb) => on('update:status', cb),
    onUpdateProgress: (cb) => on('update:progress', cb),
    onDevicesUpdated: (cb) => on('devices:updated', cb),
    onUsbOpenedFromStudio: (cb) => on('usb:opened-from-studio', cb),
    onUsbRequestToken: (cb) => on('usb:request-token', cb),
    onWebviewStatus: (cb) => on('webview:status', cb),
    onPalerainState: (cb) => on('palerain:state', cb),
    onPalerainLog: (cb) => on('palerain:log', cb),
    onPalerainUsbModes: (cb) => on('palerain:usb-modes', cb),
    onPalerainExit: (cb) => on('palerain:exit', cb),
    onPalerainError: (cb) => on('palerain:error', cb),
    onUsbFlashProgress: (cb) => on('usb-flash:progress', cb),
    onDopamineProgress: (cb) => on('dopamine:progress', cb),
  };
})();
