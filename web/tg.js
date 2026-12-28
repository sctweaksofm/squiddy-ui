(() => {
  'use strict';

  const tgWebApp = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;
  const $ = id => document.getElementById(id);

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = String(v);
      else if (k === 'text') node.textContent = String(v);
      else if (k.startsWith('data-')) node.setAttribute(k, String(v));
      else if (k in node && k !== 'type') node[k] = v;
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const child of (Array.isArray(children) ? children : [children])) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function haptic(kind = 'light') {
    try {
      if (kind === 'ok' || kind === 'error' || kind === 'warning') {
        tgWebApp?.HapticFeedback?.notificationOccurred?.(kind === 'ok' ? 'success' : kind);
      } else {
        tgWebApp?.HapticFeedback?.impactOccurred?.(kind);
      }
    } catch { /* ignore */ }
  }

  const state = {
    authenticated: false,
    csrf: '',
    sessionToken: '', // In-memory fallback for cross-site Telegram Web iframes where SameSite=Lax cookies are blocked
    telegramInitData: '',
    telegramUser: null,
    role: 'owner',
    aiAgentEnabled: false,
    phones: [],
    selectedPhoneId: '',
    tab: 'live',
    slotFilter: 'all',
    slotSearch: '',
    quality: 'auto', // 'lite' | 'auto' | 'hd'
    stream: {
      active: false,
      ws: null,
      wsPhoneId: '',
      decoder: null,
      decoderCfgKey: '',
      awaitingKey: true,
      lastTsUs: 0,
      fallbackJpeg: false,
      decodeErrors: 0,
      fpsCount: 0,
      fpsLastAt: performance.now(),
      fps: 0,
      rttMs: null,
      lastFrameAt: 0,
      httpTimer: null,
      httpBusy: false,
      seq: 0,
    },
    ai: {
      loaded: false,
      balance: 0,
      mode: 'auto',
      running: false,
      aborted: false,
      abortCtrl: null,
      activeRunId: '',
      workerConfigured: false,
      statusText: '',
      apiMessages: [],
      displayItems: [],
      workingMemory: null,
      pendingAsks: [],
      automations: [],
      telegramAlerts: { enabled: true, notifyOnDone: true, connected: false, handle: '' },
    },
  };

  let toastTimer = null;
  function showToast(msg, kind = 'info') {
    const box = $('tg-toast');
    if (!box) return;
    box.textContent = String(msg || '');
    box.className = `tg-toast${kind === 'ok' ? ' is-ok' : (kind === 'error' ? ' is-err' : '')}`;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, 3200);
  }

  async function api(path, { method = 'GET', json: bodyObj = null, signal = null } = {}) {
    const headers = {};
    if (state.sessionToken) headers['x-squiddy-session'] = state.sessionToken;
    if (method !== 'GET' && state.csrf) headers['x-csrf-token'] = state.csrf;
    let body;
    if (bodyObj !== null) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(bodyObj);
    }
    const res = await fetch(path, { method, credentials: 'same-origin', headers, body, signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data.code || '';
      throw err;
    }
    return data;
  }

  function selectedPhone() {
    return state.phones.find(p => p.licenseId === state.selectedPhoneId) || state.phones[0] || null;
  }

  /* ---- TELEGRAM MINI APP BOOT ---- */
  function initTelegramChrome() {
    if (!tgWebApp) return;
    try {
      tgWebApp.ready();
      tgWebApp.expand();
      tgWebApp.setHeaderColor?.('#0b0c0e');
      tgWebApp.setBackgroundColor?.('#0b0c0e');
      tgWebApp.disableVerticalSwipes?.();
      state.telegramInitData = String(tgWebApp.initData || '').trim();
    } catch { /* ignore */ }
  }

  function parseDeepLinkParams() {
    const qs = new URLSearchParams(window.location.search);
    const tab = (qs.get('tab') || '').trim().toLowerCase();
    const phone = (qs.get('phone') || '').trim();
    const ask = (qs.get('ask') || '').trim();
    return {
      tab: ['live', 'containers', 'ai', 'hub'].includes(tab) ? tab : '',
      phone,
      ask,
    };
  }

  function applyPortalState(data) {
    state.authenticated = Boolean(data.authenticated);
    if (data.csrf) state.csrf = data.csrf;
    if (data.sessionToken) state.sessionToken = data.sessionToken;
    if (data.telegramUser) state.telegramUser = data.telegramUser;
    state.role = data.role || 'owner';
    state.aiAgentEnabled = Boolean(data.aiAgentEnabled);
    state.phones = Array.isArray(data.phones) ? data.phones : [];

    const dl = parseDeepLinkParams();
    if (!state.selectedPhoneId) {
      if (dl.phone && state.phones.some(p => p.licenseId === dl.phone)) {
        state.selectedPhoneId = dl.phone;
      } else {
        const firstOnline = state.phones.find(p => p.online) || state.phones[0];
        state.selectedPhoneId = firstOnline ? firstOnline.licenseId : '';
      }
    } else if (!state.phones.some(p => p.licenseId === state.selectedPhoneId)) {
      state.selectedPhoneId = state.phones[0]?.licenseId || '';
    }
  }

  async function boot() {
    initTelegramChrome();
    const dl = parseDeepLinkParams();
    try {
      let data = null;
      if (state.telegramInitData) {
        $('tg-loading-msg').textContent = 'Signing in with Telegram…';
        data = await api('/api/client-auth', {
          method: 'POST',
          json: { mode: 'telegram', initData: state.telegramInitData },
        });
      } else {
        // Fallback when previewed in mobile browser outside Telegram WebView
        data = await api('/api/client-auth');
      }

      if (data?.authenticated) {
        applyPortalState(data);
        showAppShell(dl.tab || 'live');
        return;
      }

      // Telegram verified, needs 1-time license key link
      $('tg-loading').hidden = true;
      $('tg-auth').hidden = false;
      if (data?.telegramUser?.firstName) {
        $('tg-auth-greeting').textContent = `Hey ${data.telegramUser.firstName} 👋`;
      }
      if (!state.telegramInitData) {
        $('tg-auth-sub').textContent = 'Enter your Squiddy license key to sign in.';
      }
    } catch (err) {
      $('tg-loading').hidden = true;
      $('tg-auth').hidden = false;
      const errEl = $('tg-auth-err');
      if (errEl) {
        errEl.textContent = err.message || 'Could not authenticate automatically.';
        errEl.hidden = false;
      }
    }
  }

  function showAppShell(initialTab = 'live') {
    $('tg-loading').hidden = true;
    $('tg-auth').hidden = true;
    $('tg-app').hidden = false;
    renderHeader();
    renderContainers();
    renderHub();
    switchTab(initialTab);
    loadAiData();
    startBackgroundRefresh();
  }

  let bgRefreshTimer = null;
  function startBackgroundRefresh() {
    clearInterval(bgRefreshTimer);
    bgRefreshTimer = setInterval(async () => {
      if (!state.authenticated || document.visibilityState !== 'visible') return;
      await refreshAll(true);
    }, 8000);
  }

  async function refreshAll(silent = false) {
    try {
      const data = await api('/api/client-auth');
      if (!data?.authenticated) return;
      const prevPhone = state.selectedPhoneId;
      applyPortalState(data);
      renderHeader();
      renderLiveMeta();
      renderContainers();
      renderHub();
      if (state.aiAgentEnabled) {
        const snap = await api('/api/ai-agent').catch(() => null);
        if (snap?.ok) applyAiSnapshot(snap);
      }
      if (prevPhone !== state.selectedPhoneId && state.tab === 'live') {
        restartLiveStream();
      }
      if (!silent) showToast('Synced', 'ok');
    } catch { /* silent */ }
  }

  async function loadAiData() {
    if (!state.aiAgentEnabled) {
      renderAiPane();
      return;
    }
    try {
      const [snap, autos] = await Promise.all([
        api('/api/ai-agent').catch(() => null),
        api('/api/ai-automations').catch(() => null),
      ]);
      if (snap?.ok) applyAiSnapshot(snap);
      if (Array.isArray(autos?.automations)) state.ai.automations = autos.automations;
      renderHeader();
      renderAiPane();
      renderHub();
    } catch { /* ignore */ }
  }

  function applyAiSnapshot(snap) {
    state.ai.loaded = true;
    state.ai.balance = Number(snap.balance || 0);
    state.ai.workerConfigured = Boolean(snap.workerConfigured);
    if (snap.telegramAlerts) state.ai.telegramAlerts = { ...state.ai.telegramAlerts, ...snap.telegramAlerts };
    if (Array.isArray(snap.pendingAsks)) state.ai.pendingAsks = snap.pendingAsks;
    renderHeader();
    renderPendingAsks();
    renderHub();
  }

  /* ---- HEADER & TABS ---- */
  function renderHeader() {
    const p = selectedPhone();
    const dot = $('tg-phone-dot');
    const nameEl = $('tg-phone-name');
    if (dot) dot.className = `tg-dot ${p ? (p.online ? 'is-online' : 'is-offline') : ''}`;
    if (nameEl) nameEl.textContent = p ? (p.deviceLabel || p.model || 'iPhone') : 'No iPhone';

    const crPill = $('tg-credits-pill');
    if (crPill) {
      crPill.hidden = !state.aiAgentEnabled;
      crPill.textContent = `⚡ ${state.ai.balance.toLocaleString('en-US')} cr`;
    }
    const askBadge = $('tg-asks-badge');
    if (askBadge) {
      const n = state.ai.pendingAsks.length;
      askBadge.hidden = n === 0;
      askBadge.textContent = `${n} Input`;
    }
  }

  function renderLiveMeta() {
    const p = selectedPhone();
    const slotPill = $('tg-active-slot-pill');
    const shieldPill = $('tg-shield-pill');
    if (!p) {
      if (slotPill) slotPill.textContent = 'No iPhone linked';
      if (shieldPill) shieldPill.hidden = true;
      return;
    }
    const active = (p.containers || []).find(c => c.active);
    if (slotPill) {
      slotPill.textContent = active ? `#${active.cid} · ${active.name || 'Container'}` : 'Stock Mode';
    }
    if (shieldPill) {
      if (!active) {
        shieldPill.hidden = true;
      } else {
        const lvl = String(active.shieldLevel || 'none').toLowerCase();
        shieldPill.hidden = false;
        shieldPill.className = `tg-pill ${lvl === 'green' ? 'tg-pill-ok' : (lvl === 'amber' ? 'tg-pill-warn' : 'tg-pill-subtle')}`;
        shieldPill.textContent = lvl === 'green' ? '🛡 Green' : (lvl === 'amber' ? '🛡 Amber' : 'No Proxy');
      }
    }
  }

  function switchTab(nextTab) {
    if (!['live', 'containers', 'ai', 'hub'].includes(nextTab)) nextTab = 'live';
    state.tab = nextTab;
    haptic('light');
    for (const id of ['live', 'containers', 'ai', 'hub']) {
      const pane = $(`tg-pane-${id}`);
      if (pane) pane.hidden = (id !== nextTab);
    }
    document.querySelectorAll('.tg-tab').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.tab === nextTab);
    });
    if (nextTab === 'live') {
      renderLiveMeta();
      startLiveStream();
    } else {
      stopLiveStream();
      if (nextTab === 'containers') renderContainers();
      else if (nextTab === 'ai') renderAiPane();
      else if (nextTab === 'hub') renderHub();
    }
  }

  /* ---- ULTRA-FAST LIVE STREAM (CLOUDFLARE EDGE WS H.264/JPEG + HTTP FALLBACK) ---- */
  function clearCanvasMsg(msg) {
    const ov = $('tg-canvas-overlay');
    const txt = $('tg-canvas-overlay-text');
    if (txt) txt.textContent = msg;
    if (ov) ov.hidden = !msg;
  }

  function closeDecoder() {
    if (state.stream.decoder) {
      try { state.stream.decoder.close(); } catch { /* ignore */ }
      state.stream.decoder = null;
      state.stream.decoderCfgKey = '';
    }
    state.stream.awaitingKey = true;
  }

  function drawBitmapToCanvas(source, w, h) {
    const canvas = $('tg-canvas');
    if (!canvas) return;
    if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    clearCanvasMsg('');
    state.stream.lastFrameAt = performance.now();
    state.stream.fpsCount += 1;
    const now = performance.now();
    if (now - state.stream.fpsLastAt >= 1000) {
      state.stream.fps = Math.round((state.stream.fpsCount * 1000) / (now - state.stream.fpsLastAt));
      state.stream.fpsCount = 0;
      state.stream.fpsLastAt = now;
      updateStreamStatText();
    }
  }

  function updateStreamStatText() {
    const elStat = $('tg-stream-stat');
    if (!elStat) return;
    const fps = state.stream.fps;
    const rtt = state.stream.rttMs;
    if (fps > 0) {
      elStat.textContent = `${fps} fps${rtt ? ` · ${rtt}ms` : ''}`;
    } else if (state.stream.ws && state.stream.ws.readyState === WebSocket.OPEN) {
      elStat.textContent = 'Edge live…';
    } else {
      elStat.textContent = 'Connecting…';
    }
  }

  function splitAnnexBNalus(data) {
    const nalus = [];
    let i = 0;
    const n = data.length;
    const findStart = pos => {
      for (let p = pos; p + 3 <= n; p++) {
        if (data[p] === 0 && data[p + 1] === 0) {
          if (data[p + 2] === 1) return { idx: p, len: 3 };
          if (p + 3 < n && data[p + 2] === 0 && data[p + 3] === 1) return { idx: p, len: 4 };
        }
      }
      return null;
    };
    let cur = findStart(0);
    while (cur) {
      const start = cur.idx + cur.len;
      const next = findStart(start);
      const end = next ? next.idx : n;
      if (end > start) nalus.push(data.subarray(start, end));
      cur = next;
    }
    return nalus;
  }

  function buildAvcC(annexB) {
    const nalus = splitAnnexBNalus(annexB);
    let sps = null;
    let pps = null;
    const sliceNalus = [];
    for (const nu of nalus) {
      const t = nu[0] & 0x1f;
      if (t === 7) sps = nu;
      else if (t === 8) pps = nu;
      else if (t === 1 || t === 5 || t === 6) sliceNalus.push(nu);
    }
    let total = 0;
    for (const nu of sliceNalus) total += 4 + nu.length;
    const avccPayload = total > 0 ? new Uint8Array(total) : null;
    if (avccPayload) {
      let off = 0;
      for (const nu of sliceNalus) {
        avccPayload[off] = (nu.length >>> 24) & 0xff;
        avccPayload[off + 1] = (nu.length >>> 16) & 0xff;
        avccPayload[off + 2] = (nu.length >>> 8) & 0xff;
        avccPayload[off + 3] = nu.length & 0xff;
        avccPayload.set(nu, off + 4);
        off += 4 + nu.length;
      }
    }
    let avcC = null;
    let codec = '';
    let cfgKey = '';
    if (sps && pps && sps.length >= 4) {
      const hex = b => b.toString(16).padStart(2, '0');
      codec = `avc1.${hex(sps[1])}${hex(sps[2])}${hex(sps[3])}`;
      avcC = new Uint8Array(11 + sps.length + pps.length);
      avcC[0] = 1; avcC[1] = sps[1]; avcC[2] = sps[2]; avcC[3] = sps[3]; avcC[4] = 0xff;
      avcC[5] = 0xe1; avcC[6] = (sps.length >> 8) & 0xff; avcC[7] = sps.length & 0xff;
      avcC.set(sps, 8);
      const pOff = 8 + sps.length;
      avcC[pOff] = 1; avcC[pOff + 1] = (pps.length >> 8) & 0xff; avcC[pOff + 2] = pps.length & 0xff;
      avcC.set(pps, pOff + 3);
      cfgKey = `${codec}:${sps.length}:${pps.length}`;
    }
    return { avccPayload, avcC, codec, cfgKey };
  }

  function ensureH264Decoder(codec, avcC, cfgKey) {
    if (typeof window.VideoDecoder !== 'function' || typeof window.EncodedVideoChunk !== 'function') return null;
    if (state.stream.decoder && state.stream.decoder.state === 'configured' && state.stream.decoderCfgKey === cfgKey) {
      return state.stream.decoder;
    }
    closeDecoder();
    try {
      const dec = new window.VideoDecoder({
        output: frame => {
          try { drawBitmapToCanvas(frame, frame.displayWidth || frame.codedWidth, frame.displayHeight || frame.codedHeight); }
          finally { frame.close(); }
        },
        error: () => {
          closeDecoder();
          state.stream.decodeErrors += 1;
          if (state.stream.decodeErrors >= 4) requestJpegFallback();
        },
      });
      dec.configure({ codec, description: avcC, optimizeForLatency: true, hardwareAcceleration: 'prefer-hardware' });
      state.stream.decoder = dec;
      state.stream.decoderCfgKey = cfgKey;
      return dec;
    } catch {
      return null;
    }
  }

  function requestJpegFallback() {
    state.stream.fallbackJpeg = true;
    closeDecoder();
    const ws = state.stream.ws;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ type: 'cmd', cmd: { type: 'set_codec', codec: 'jpeg' } })); } catch { /* ignore */ }
    }
  }

  let jpegDecodeBusy = false;
  let pendingJpegBlob = null;
  async function renderJpegBlob(blob) {
    pendingJpegBlob = blob;
    if (jpegDecodeBusy) return;
    jpegDecodeBusy = true;
    try {
      while (pendingJpegBlob) {
        const next = pendingJpegBlob;
        pendingJpegBlob = null;
        if (typeof createImageBitmap === 'function') {
          const bmp = await createImageBitmap(next);
          try { drawBitmapToCanvas(bmp, bmp.width, bmp.height); } finally { bmp.close(); }
        } else {
          const url = URL.createObjectURL(next);
          await new Promise(res => {
            const img = new Image();
            img.onload = () => { drawBitmapToCanvas(img, img.naturalWidth, img.naturalHeight); URL.revokeObjectURL(url); res(); };
            img.onerror = () => { URL.revokeObjectURL(url); res(); };
            img.src = url;
          });
        }
      }
    } catch { /* ignore */ }
    finally { jpegDecodeBusy = false; }
  }

  function handleSqv1(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 17) return;
    const dv = new DataView(buffer);
    if (dv.getUint32(0, false) !== 0x53515631) return;
    const codec = dv.getUint8(4);
    const flags = dv.getUint8(5);
    const payload = new Uint8Array(buffer, 16);

    if (codec === 2) {
      renderJpegBlob(new Blob([payload], { type: 'image/jpeg' }));
      return;
    }
    if (codec === 1) {
      if (state.stream.fallbackJpeg) { requestJpegFallback(); return; }
      const isKey = (flags & 1) !== 0;
      const parsed = buildAvcC(payload);
      if (!parsed.avccPayload) return;
      if (isKey) {
        const dec = ensureH264Decoder(parsed.codec, parsed.avcC, parsed.cfgKey);
        if (!dec) { requestJpegFallback(); return; }
      } else if (!state.stream.decoder || state.stream.decoder.state !== 'configured' || state.stream.awaitingKey) {
        return;
      }
      try {
        state.stream.awaitingKey = false;
        let ts = Math.round(performance.now() * 1000);
        if (ts <= state.stream.lastTsUs) ts = state.stream.lastTsUs + 1000;
        state.stream.lastTsUs = ts;
        state.stream.decoder.decode(new window.EncodedVideoChunk({ type: isKey ? 'key' : 'delta', timestamp: ts, data: parsed.avccPayload }));
      } catch {
        closeDecoder();
        state.stream.decodeErrors += 1;
        if (state.stream.decodeErrors >= 4) requestJpegFallback();
      }
    }
  }

  function stopLiveStream() {
    state.stream.active = false;
    if (state.stream.httpTimer) { clearInterval(state.stream.httpTimer); state.stream.httpTimer = null; }
    if (state.stream.ws) {
      try { state.stream.ws.close(1000, 'tab_switch'); } catch { /* ignore */ }
      state.stream.ws = null;
      state.stream.wsPhoneId = '';
    }
    closeDecoder();
  }

  function restartLiveStream() {
    stopLiveStream();
    startLiveStream();
  }

  async function startLiveStream() {
    const p = selectedPhone();
    if (!p) { clearCanvasMsg('No iPhone linked yet'); return; }
    if (state.stream.active && state.stream.wsPhoneId === p.licenseId) return;
    stopLiveStream();
    state.stream.active = true;
    state.stream.wsPhoneId = p.licenseId;
    state.stream.fps = 0;
    state.stream.fpsCount = 0;
    state.stream.decodeErrors = 0;
    state.stream.fallbackJpeg = typeof window.VideoDecoder !== 'function';
    clearCanvasMsg(p.online ? `Connecting to ${p.deviceLabel || p.model}…` : `${p.deviceLabel || p.model} is offline — tap Wake`);

    try {
      const cfg = await api(`/api/remote-relay-token?licenseId=${encodeURIComponent(p.licenseId)}`);
      if (!state.stream.active || state.stream.wsPhoneId !== p.licenseId) return;
      if (cfg?.configured && cfg.wsUrl) {
        const ws = new WebSocket(cfg.wsUrl);
        ws.binaryType = 'arraybuffer';
        state.stream.ws = ws;
        let pingT = null;
        ws.onopen = () => {
          if (state.stream.fallbackJpeg) {
            requestJpegFallback();
          } else {
            try {
              ws.send(JSON.stringify({ type: 'cmd', cmd: { type: 'set_codec', codec: 'h264' } }));
              ws.send(JSON.stringify({ type: 'request_idr' }));
            } catch { /* ignore */ }
          }
          sendQualitySetting();
          pingT = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              try { ws.send(JSON.stringify({ type: 'ping_phone', ts: Math.round(performance.now()) })); } catch { /* ignore */ }
            }
          }, 4000);
          // If H.264 hasn't rendered within 5s, automatically switch to JPEG for universal WebView support!
          setTimeout(() => {
            if (state.stream.active && ws === state.stream.ws && state.stream.lastFrameAt === 0 && !state.stream.fallbackJpeg) {
              requestJpegFallback();
            }
          }, 5000);
        };
        ws.onmessage = ev => {
          if (ev.data instanceof ArrayBuffer) {
            handleSqv1(ev.data);
            return;
          }
          if (typeof ev.data === 'string') {
            try {
              const m = JSON.parse(ev.data);
              if (m.type === 'pong' && typeof m.ts === 'number') {
                const rtt = Math.round(performance.now() - m.ts);
                if (rtt > 0 && rtt < 5000) { state.stream.rttMs = rtt; updateStreamStatText(); }
              } else if (m.type === 'hello' && m.phoneOnline) {
                try { ws.send(JSON.stringify({ type: 'request_idr' })); } catch { /* ignore */ }
              }
            } catch { /* ignore */ }
          }
        };
        ws.onclose = () => {
          clearInterval(pingT);
          if (state.stream.active && state.stream.ws === ws) {
            state.stream.ws = null;
            startHttpFrameFallback(p.licenseId);
          }
        };
        ws.onerror = () => { try { ws.close(); } catch { /* ignore */ } };
        return;
      }
    } catch { /* fall through to HTTP JPEG stream */ }

    startHttpFrameFallback(p.licenseId);
  }

  function startHttpFrameFallback(phoneId) {
    if (!state.stream.active || state.stream.wsPhoneId !== phoneId) return;
    if (state.stream.httpTimer) clearInterval(state.stream.httpTimer);
    const poll = async () => {
      if (!state.stream.active || state.stream.httpBusy || state.stream.wsPhoneId !== phoneId) return;
      state.stream.httpBusy = true;
      try {
        const headers = state.sessionToken ? { 'x-squiddy-session': state.sessionToken } : {};
        const res = await fetch(`/api/remote-frame?licenseId=${encodeURIComponent(phoneId)}&after=${state.stream.seq}`, { credentials: 'same-origin', headers });
        if (res.status === 200) {
          const seq = Number(res.headers.get('x-frame-seq') || 0);
          if (seq > 0) state.stream.seq = seq;
          const blob = await res.blob();
          await renderJpegBlob(blob);
        }
      } catch { /* retry next tick */ }
      finally { state.stream.httpBusy = false; }
    };
    poll();
    state.stream.httpTimer = setInterval(poll, 350);
  }

  function sendQualitySetting() {
    const q = state.quality;
    const cmd = q === 'lite'
      ? { type: 'set_quality', fps: 12, scale: 0.35, quality: 0.45 }
      : (q === 'hd'
        ? { type: 'set_quality', fps: 30, scale: 0.72, quality: 0.78 }
        : { type: 'set_quality', fps: 24, scale: 0.50, quality: 0.60 });
    sendLiveCmd(cmd, { silent: true });
  }

  async function sendLiveCmd(cmd, { silent = false } = {}) {
    const p = selectedPhone();
    if (!p) return false;
    const ws = state.stream.ws;
    if (ws && ws.readyState === WebSocket.OPEN && state.stream.wsPhoneId === p.licenseId && ['tap', 'double_tap', 'long_press', 'swipe', 'key', 'type_text', 'button', 'set_quality', 'wake_phone'].includes(cmd.type)) {
      try {
        ws.send(JSON.stringify(cmd.type === 'wake_phone' ? { type: 'wake_phone' } : { type: 'cmd', cmd }));
        return true;
      } catch { /* fallback to HTTP */ }
    }
    try {
      await api('/api/remote-cmd', { method: 'POST', json: { licenseId: p.licenseId, cmd } });
      return true;
    } catch (err) {
      if (!silent) showToast(err.message || 'Command failed', 'error');
      return false;
    }
  }

  /* ---- DIRECT TOUCH & SWIPE ON LIVE CANVAS ---- */
  function wireTouchCanvas() {
    const canvas = $('tg-canvas');
    if (!canvas) return;
    let down = null;
    const normPos = ev => {
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
      const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / Math.max(1, rect.height)));
      return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)), px: ev.clientX - rect.left, py: ev.clientY - rect.top };
    };
    const showRipple = (px, py) => {
      const rip = $('tg-tap-ripple');
      if (!rip) return;
      rip.hidden = false;
      rip.style.left = `${px}px`;
      rip.style.top = `${py}px`;
      rip.classList.remove('tg-tap-ripple');
      void rip.offsetWidth;
      rip.classList.add('tg-tap-ripple');
    };
    canvas.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      canvas.setPointerCapture?.(ev.pointerId);
      down = { ...normPos(ev), at: performance.now() };
    });
    canvas.addEventListener('pointerup', ev => {
      if (!down) return;
      ev.preventDefault();
      const up = normPos(ev);
      const dt = performance.now() - down.at;
      const dist = Math.hypot(up.x - down.x, up.y - down.y);
      if (dist >= 0.035) {
        haptic('light');
        sendLiveCmd({
          type: 'swipe',
          x1: down.x,
          y1: down.y,
          x2: up.x,
          y2: up.y,
          durationMs: Math.max(140, Math.min(900, Math.round(dt))),
        });
      } else if (dt >= 480) {
        haptic('medium');
        showRipple(up.px, up.py);
        sendLiveCmd({ type: 'long_press', x: up.x, y: up.y, durationMs: 650 });
      } else {
        haptic('light');
        showRipple(up.px, up.py);
        sendLiveCmd({ type: 'tap', x: up.x, y: up.y });
      }
      down = null;
    });
    canvas.addEventListener('pointercancel', () => { down = null; });
  }

  function captureLiveCanvasJpeg() {
    const canvas = $('tg-canvas');
    if (!canvas || !canvas.width || !canvas.height) return '';
    try {
      const maxW = 280;
      const scale = Math.min(1, maxW / canvas.width);
      const w = Math.max(120, Math.round(canvas.width * scale));
      const h = Math.max(200, Math.round(canvas.height * scale));
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      const ctx = tmp.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(canvas, 0, 0, w, h);
      const dataUrl = tmp.toDataURL('image/jpeg', 0.56);
      return dataUrl.length <= 95000 ? dataUrl : '';
    } catch { return ''; }
  }

  /* ---- TAB 2: CONTAINERS ---- */
  function renderContainers() {
    const listEl = $('tg-slot-list');
    if (!listEl) return;
    listEl.textContent = '';
    const p = selectedPhone();
    if (!p) {
      listEl.appendChild(el('div', { class: 'tg-card' }, [el('p', { class: 'tg-muted', text: 'No iPhone connected to this account yet.' })]));
      return;
    }
    const q = state.slotSearch.trim().toLowerCase();
    const proxies = Array.isArray(p.proxies) ? p.proxies : [];
    const containers = (p.containers || []).filter(c => {
      if (state.slotFilter === 'active' && !c.active) return false;
      if (state.slotFilter === 'green' && String(c.shieldLevel || '').toLowerCase() !== 'green') return false;
      if (q) {
        const blob = `${c.cid} ${c.name || ''} ${c.proxyName || ''} ${c.exitIP || ''} ${Object.values(c.accounts || {}).join(' ')}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
    if (!containers.length) {
      listEl.appendChild(el('div', { class: 'tg-card' }, [el('p', { class: 'tg-muted', text: 'No matching containers on this iPhone.' })]));
      return;
    }

    for (const c of containers) {
      const lvl = String(c.shieldLevel || 'none').toLowerCase();
      const shieldClass = lvl === 'green' ? 'tg-pill-ok' : (lvl === 'amber' ? 'tg-pill-warn' : 'tg-pill-subtle');
      const shieldText = lvl === 'green' ? '🛡 Green' : (lvl === 'amber' ? '🛡 Amber' : 'No Proxy');
      const accts = Object.entries(c.accounts || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ');
      const proxyObj = proxies.find(pr => pr.id === c.proxyID || pr.name === c.proxyName);
      const canRotate = Boolean(proxyObj?.rotationURL);

      const activateBtn = el('button', {
        type: 'button',
        class: `tg-btn tg-btn-xs ${c.active ? 'tg-btn-secondary' : 'tg-btn-primary'}`,
        text: c.active ? '✓ Active' : 'Switch Here',
      });
      activateBtn.addEventListener('click', async () => {
        haptic('medium');
        activateBtn.disabled = true;
        const ok = await sendLiveCmd({ type: 'squiddy_switch', cid: String(c.cid) });
        if (ok) {
          showToast(`Switching to #${c.cid} ${c.name || ''}`, 'ok');
          setTimeout(() => refreshAll(true), 1200);
        }
        activateBtn.disabled = false;
      });

      const igBtn = el('button', { type: 'button', class: 'tg-btn tg-btn-xs tg-btn-secondary', text: 'Open IG' });
      igBtn.addEventListener('click', async () => {
        haptic('light');
        await sendLiveCmd({ type: 'squiddy_launch', cid: String(c.cid), appKind: 'instagram' });
        showToast(`Opening IG on #${c.cid}`, 'ok');
        switchTab('live');
      });

      const actions = [activateBtn, igBtn];
      if (canRotate) {
        const rotBtn = el('button', { type: 'button', class: 'tg-btn tg-btn-xs tg-btn-ghost', text: '↻ Rotate IP' });
        rotBtn.addEventListener('click', async () => {
          haptic('medium');
          rotBtn.disabled = true;
          const ok = await sendLiveCmd({ type: 'squiddy_rotate_proxy', proxyID: proxyObj.id });
          if (ok) showToast(`Rotating IP on ${proxyObj.name}…`, 'ok');
          rotBtn.disabled = false;
        });
        actions.push(rotBtn);
      }

      listEl.appendChild(el('div', { class: `tg-card${c.active ? ' is-active-slot' : ''}` }, [
        el('div', { class: 'tg-card-top' }, [
          el('div', { class: 'tg-card-title' }, [
            el('span', { text: `#${c.cid} · ${c.name || 'Container'}` }),
          ]),
          el('span', { class: `tg-pill ${shieldClass}`, text: shieldText }),
        ]),
        el('div', { class: 'tg-card-sub', text: `${c.proxyName || 'No proxy'}${c.exitIP ? ` · ${c.exitIP}` : ''}${accts ? `\n${accts}` : ''}` }),
        el('div', { class: 'tg-card-actions' }, actions),
      ]));
    }
  }

  /* ---- TAB 3: SQUIDDY AI & PENDING DECISIONS ---- */
  function renderPendingAsks() {
    const wrap = $('tg-ai-asks');
    if (!wrap) return;
    wrap.textContent = '';
    const asks = state.ai.pendingAsks || [];
    wrap.hidden = asks.length === 0;
    for (const ask of asks) {
      const optNodes = (ask.options || []).map(opt => {
        const b = el('button', { type: 'button', class: 'tg-btn tg-btn-xs tg-btn-primary', text: opt });
        b.addEventListener('click', () => answerPendingAsk(ask, opt, false));
        return b;
      });
      const stopB = el('button', { type: 'button', class: 'tg-btn tg-btn-xs tg-btn-danger', text: 'Stop' });
      stopB.addEventListener('click', () => answerPendingAsk(ask, 'STOP', true));
      optNodes.push(stopB);

      wrap.appendChild(el('div', { class: 'tg-ask-card' }, [
        el('div', { class: 'tg-card-top' }, [
          el('strong', { text: `🤖 Waiting · ${ask.phoneLabel || 'iPhone'}${ask.containerId ? ` #${ask.containerId}` : ''}` }),
          el('span', { class: 'tg-pill tg-pill-warn', text: 'Input Needed' }),
        ]),
        el('div', { class: 'tg-ask-q', text: ask.question }),
        el('div', { class: 'tg-ask-opts' }, optNodes),
      ]));
    }
  }

  async function answerPendingAsk(ask, answer, stop = false) {
    haptic(stop ? 'warning' : 'ok');
    try {
      await api('/api/ai-credits-settings', {
        method: 'POST',
        json: { action: 'resolve_ask', askId: ask.askId, answer, stop },
      });
      state.ai.pendingAsks = state.ai.pendingAsks.filter(a => a.askId !== ask.askId);
      renderHeader();
      renderPendingAsks();
      if (stop) {
        showToast('Automation stopped', 'info');
        return;
      }
      showToast(`Sent: "${answer}"`, 'ok');
      if (ask.phoneId && state.phones.some(p => p.licenseId === ask.phoneId)) {
        state.selectedPhoneId = ask.phoneId;
      }
      runAiPrompt(answer);
    } catch (err) {
      showToast(err.message || 'Failed to send reply', 'error');
    }
  }

  function renderAiPane() {
    renderPendingAsks();
    const feed = $('tg-ai-feed');
    if (!feed) return;
    feed.textContent = '';

    if (!state.aiAgentEnabled) {
      feed.appendChild(el('div', { class: 'tg-card' }, [
        el('strong', { text: 'Squiddy AI Beta' }),
        el('p', { class: 'tg-muted', text: 'Squiddy AI is currently rolling out in Beta for Pro owners. Use Live Screen & Containers right away!' }),
      ]));
      return;
    }

    if (!state.ai.displayItems.length) {
      const p = selectedPhone();
      feed.appendChild(el('div', { class: 'tg-card' }, [
        el('strong', { text: `Squiddy AI · ${p ? (p.deviceLabel || p.model) : 'Select iPhone'}` }),
        el('p', { class: 'tg-muted', text: 'Tell me what to run on this iPhone (edit profile, post reel, warmup, engage, or fleet audit). If I hit an ambiguous choice while you close Telegram, I will DM you with 1-tap buttons!' }),
      ]));
    } else {
      for (const item of state.ai.displayItems) {
        if (item.kind === 'user') {
          feed.appendChild(el('div', { class: 'tg-msg tg-msg-user', text: item.text }));
        } else if (item.kind === 'assistant') {
          feed.appendChild(el('div', { class: 'tg-msg tg-msg-ai', text: item.text }));
        } else if (item.kind === 'steps') {
          const tags = [
            el('span', { class: 'tg-step-tag', text: `${item.routedTier === 'smart' ? 'Smart' : 'Fast'} · ${item.creditsCharged || 1} cr` }),
            ...(item.events || []).map(ev => el('span', {
              class: `tg-step-tag ${ev.ok ? 'is-ok' : 'is-err'}`,
              text: `${ev.ok ? '✓' : '✕'} ${ev.summary || ev.name}`,
            })),
          ];
          feed.appendChild(el('div', { class: 'tg-steps-pill' }, tags));
        } else if (item.kind === 'error') {
          const errChildren = [el('span', { text: `${item.text}${item.errorCode ? ` (${item.errorCode})` : ''}` })];
          if (item.incidentId && !item.reported) {
            const repBtn = el('button', { type: 'button', class: 'tg-btn tg-btn-xs tg-btn-secondary', text: 'Send to Support' });
            repBtn.addEventListener('click', async () => {
              repBtn.disabled = true;
              await api('/api/error-report', {
                method: 'POST',
                json: { incidentId: item.incidentId, errorCode: item.errorCode, phoneLabel: selectedPhone()?.deviceLabel || '' },
              }).catch(() => {});
              item.reported = true;
              showToast('Sent incident to Squiddy Support', 'ok');
              renderAiPane();
            });
            errChildren.push(repBtn);
          }
          feed.appendChild(el('div', { class: 'tg-msg tg-msg-err' }, errChildren));
        }
      }
    }

    const sb = $('tg-ai-status-bar');
    if (sb) sb.hidden = !state.ai.running;
    if ($('tg-ai-status-txt')) $('tg-ai-status-txt').textContent = state.ai.statusText || 'Running…';
    if ($('tg-ai-send-btn')) $('tg-ai-send-btn').disabled = state.ai.running;

    feed.scrollTop = feed.scrollHeight;
  }

  async function runAiPrompt(text) {
    const clean = String(text || '').trim();
    if (!clean || state.ai.running) return;
    const p = selectedPhone();
    if (!p) { showToast('Select an iPhone first', 'error'); return; }
    haptic('light');

    state.ai.apiMessages.push({ role: 'user', content: clean });
    state.ai.displayItems.push({ kind: 'user', text: clean });
    state.ai.running = true;
    state.ai.aborted = false;
    state.ai.statusText = `Reading live screen on ${p.deviceLabel || p.model}…`;
    renderAiPane();

    let steps = 0;
    const maxSteps = 24;
    try {
      while (!state.ai.aborted && steps < maxSteps) {
        const abortCtrl = new AbortController();
        state.ai.abortCtrl = abortCtrl;
        const liveFrameDataUrl = captureLiveCanvasJpeg();
        const headers = {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        };
        if (state.sessionToken) headers['x-squiddy-session'] = state.sessionToken;
        if (state.csrf) headers['x-csrf-token'] = state.csrf;

        const res = await fetch('/api/ai-agent', {
          method: 'POST',
          credentials: 'same-origin',
          signal: abortCtrl.signal,
          headers,
          body: JSON.stringify({
            phoneId: p.licenseId,
            messages: state.ai.apiMessages,
            mode: state.ai.mode,
            stream: true,
            ...(liveFrameDataUrl ? { liveFrameDataUrl } : {}),
            ...(state.ai.workingMemory ? { workingMemory: state.ai.workingMemory } : {}),
          }),
        });

        const ctype = String(res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !ctype.includes('text/event-stream') || !res.body) {
          const d = await res.json().catch(() => ({ error: 'Squiddy AI unavailable', code: 'SQ-AI-502' }));
          if (typeof d.balance === 'number') state.ai.balance = d.balance;
          state.ai.displayItems.push({ kind: 'error', text: d.error || 'Step failed', errorCode: d.code || 'SQ-AI-502', incidentId: d.incidentId || '' });
          haptic('error');
          break;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        let finished = false;
        let cont = false;

        const handleBlock = block => {
          let evName = 'message';
          const lines = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith(':')) continue;
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) lines.push(line.slice(5).trim());
          }
          if (!lines.length) return;
          let obj = null;
          try { obj = JSON.parse(lines.join('\n')); } catch { return; }

          if (evName === 'status') {
            state.ai.statusText = obj.message || `Step ${steps + 1}…`;
            if ($('tg-ai-status-txt')) $('tg-ai-status-txt').textContent = state.ai.statusText;
          } else if (evName === 'step') {
            steps += 1;
            if (typeof obj.balance === 'number') state.ai.balance = obj.balance;
            if (Array.isArray(obj.messages)) state.ai.apiMessages = obj.messages;
            if (obj.workingMemory) state.ai.workingMemory = obj.workingMemory;
            if (obj.reply) state.ai.displayItems.push({ kind: 'assistant', text: obj.reply });
            if (Array.isArray(obj.toolEvents) && obj.toolEvents.length) {
              state.ai.displayItems.push({ kind: 'steps', events: obj.toolEvents, routedTier: obj.routedTier, creditsCharged: obj.creditsCharged });
            }
            renderHeader();
            renderAiPane();
          } else if (evName === 'error') {
            if (typeof obj.balance === 'number') state.ai.balance = obj.balance;
            state.ai.displayItems.push({ kind: 'error', text: obj.error || 'Error', errorCode: obj.code || 'SQ-AI-900', incidentId: obj.incidentId || '' });
            haptic('error');
            finished = true;
          } else if (evName === 'done') {
            if (typeof obj.balance === 'number') state.ai.balance = obj.balance;
            if (obj.workingMemory) state.ai.workingMemory = obj.workingMemory;
            if (obj.needsHuman && obj.humanAsk) {
              state.ai.pendingAsks = [obj.humanAsk, ...state.ai.pendingAsks.filter(a => a.askId !== obj.humanAsk.askId)];
              haptic('warning');
              finished = true;
            } else if (obj.done) {
              haptic('ok');
              finished = true;
            } else if (obj.continueMore) {
              cont = true;
            }
          }
        };

        while (!state.ai.aborted) {
          const { done, value } = await reader.read();
          if (value) {
            buf += decoder.decode(value, { stream: true });
            const parts = buf.split(/\r?\n\r?\n/);
            buf = parts.pop() || '';
            for (const part of parts) if (part.trim()) handleBlock(part);
          }
          if (done) break;
        }
        if (buf.trim()) handleBlock(buf);
        if (finished || !cont) break;
      }
    } catch (err) {
      if (err?.name !== 'AbortError' && !state.ai.aborted) {
        state.ai.displayItems.push({ kind: 'error', text: 'Connection lost during step. Send "continue" to resume.', errorCode: 'SQ-AI-502' });
      }
    } finally {
      state.ai.abortCtrl = null;
      state.ai.running = false;
      state.ai.statusText = '';
      renderHeader();
      renderAiPane();
    }
  }

  /* ---- TAB 4: HUB (FLEET, AUTOMATIONS, ALERTS, CREDITS) ---- */
  function renderHub() {
    if ($('tg-fleet-count')) $('tg-fleet-count').textContent = `${state.phones.length}`;
    const fList = $('tg-fleet-list');
    if (fList) {
      fList.textContent = '';
      for (const p of state.phones) {
        const active = (p.containers || []).find(c => c.active);
        const card = el('div', { class: `tg-card${p.licenseId === state.selectedPhoneId ? ' is-active-slot' : ''}` }, [
          el('div', { class: 'tg-card-top' }, [
            el('div', { class: 'tg-card-title' }, [
              el('span', { class: `tg-dot ${p.online ? 'is-online' : 'is-offline'}` }),
              el('span', { text: p.deviceLabel || p.model || 'iPhone' }),
            ]),
            el('span', { class: `tg-pill ${p.online ? 'tg-pill-ok' : 'tg-pill-subtle'}`, text: p.online ? 'Online' : 'Offline' }),
          ]),
          el('div', { class: 'tg-card-sub', text: `${p.model || 'iPhone'} · ${p.iosVersion || ''} · ${(p.containers || []).length} containers${active ? ` · Active: #${active.cid}` : ''}` }),
        ]);
        card.addEventListener('click', () => {
          state.selectedPhoneId = p.licenseId;
          renderHeader();
          switchTab('live');
        });
        fList.appendChild(card);
      }
    }

    if ($('tg-auto-count')) $('tg-auto-count').textContent = `${state.ai.automations.length}`;
    const aList = $('tg-auto-list');
    if (aList) {
      aList.textContent = '';
      if (!state.ai.automations.length) {
        aList.appendChild(el('div', { class: 'tg-card' }, [el('p', { class: 'tg-muted', text: 'No saved automations yet. Create one in Squiddy AI Hub and trigger it here in 1 tap.' })]));
      } else {
        for (const a of state.ai.automations) {
          const runBtn = el('button', { type: 'button', class: 'tg-btn tg-btn-xs tg-btn-primary', text: '▶ Run Now' });
          runBtn.addEventListener('click', () => {
            if (a.phoneId && state.phones.some(p => p.licenseId === a.phoneId)) state.selectedPhoneId = a.phoneId;
            renderHeader();
            switchTab('ai');
            runAiPrompt(`[AUTOMATION: ${a.name}]\n${a.sop}`);
          });
          const togBtn = el('button', { type: 'button', class: 'tg-btn tg-btn-xs tg-btn-ghost', text: a.enabled ? 'Pause' : 'Enable' });
          togBtn.addEventListener('click', async () => {
            const res = await api('/api/ai-automations', { method: 'POST', json: { action: 'toggle', id: a.id, enabled: !a.enabled } }).catch(() => null);
            if (Array.isArray(res?.automations)) { state.ai.automations = res.automations; renderHub(); }
          });
          aList.appendChild(el('div', { class: 'tg-card' }, [
            el('div', { class: 'tg-card-top' }, [
              el('strong', { text: a.name }),
              el('span', { class: `tg-pill ${a.enabled ? 'tg-pill-ok' : 'tg-pill-subtle'}`, text: a.scheduleMinutes ? `Every ${Math.round(a.scheduleMinutes / 60)}h` : 'Manual' }),
            ]),
            el('div', { class: 'tg-card-sub', text: a.lastSummary || a.sop.slice(0, 120) }),
            el('div', { class: 'tg-card-actions' }, [runBtn, togBtn]),
          ]));
        }
      }
    }

    const tgAlerts = state.ai.telegramAlerts || {};
    if ($('tg-set-alerts')) $('tg-set-alerts').checked = tgAlerts.enabled !== false;
    if ($('tg-set-done')) $('tg-set-done').checked = tgAlerts.notifyOnDone !== false;
    if ($('tg-copilot-pill')) {
      $('tg-copilot-pill').textContent = tgAlerts.enabled !== false ? 'Active' : 'Paused';
      $('tg-copilot-pill').className = `tg-pill ${tgAlerts.enabled !== false ? 'tg-pill-ok' : 'tg-pill-subtle'}`;
    }
    if ($('tg-hub-balance')) $('tg-hub-balance').textContent = `${state.ai.balance.toLocaleString('en-US')} cr`;
  }

  /* ---- PHONE PICKER SHEET ---- */
  function openPhoneSheet() {
    const list = $('tg-sheet-phones');
    if (!list) return;
    list.textContent = '';
    for (const p of state.phones) {
      const card = el('div', { class: `tg-card${p.licenseId === state.selectedPhoneId ? ' is-active-slot' : ''}` }, [
        el('div', { class: 'tg-card-top' }, [
          el('div', { class: 'tg-card-title' }, [
            el('span', { class: `tg-dot ${p.online ? 'is-online' : 'is-offline'}` }),
            el('span', { text: p.deviceLabel || p.model || 'iPhone' }),
          ]),
          el('span', { class: 'tg-pill tg-pill-subtle', text: `${(p.containers || []).length} slots` }),
        ]),
      ]);
      card.addEventListener('click', () => {
        haptic('light');
        state.selectedPhoneId = p.licenseId;
        $('tg-sheet-backdrop').hidden = true;
        renderHeader();
        renderLiveMeta();
        renderContainers();
        if (state.tab === 'live') restartLiveStream();
      });
      list.appendChild(card);
    }
    $('tg-sheet-backdrop').hidden = false;
  }

  /* ---- WIRE EVENTS ---- */
  function wireEvents() {
    $('tg-auth-form')?.addEventListener('submit', async ev => {
      ev.preventDefault();
      const key = ($('tg-key-input')?.value || '').trim();
      if (!key) return;
      const btn = $('tg-auth-submit');
      const errEl = $('tg-auth-err');
      if (btn) btn.disabled = true;
      if (errEl) errEl.hidden = true;
      try {
        const res = await api('/api/client-auth', {
          method: 'POST',
          json: state.telegramInitData
            ? { mode: 'telegram_link', initData: state.telegramInitData, licenseKey: key }
            : { mode: 'owner', licenseKey: key },
        });
        if (res?.authenticated) {
          haptic('ok');
          applyPortalState(res);
          showAppShell(parseDeepLinkParams().tab || 'live');
          showToast('Telegram linked & signed in!', 'ok');
        }
      } catch (err) {
        haptic('error');
        if (errEl) { errEl.textContent = err.message || 'Invalid license key.'; errEl.hidden = false; }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.querySelectorAll('.tg-tab').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    $('tg-phone-picker-btn')?.addEventListener('click', openPhoneSheet);
    $('tg-sheet-close')?.addEventListener('click', () => { $('tg-sheet-backdrop').hidden = true; });
    $('tg-sheet-backdrop')?.addEventListener('click', ev => { if (ev.target === $('tg-sheet-backdrop')) $('tg-sheet-backdrop').hidden = true; });
    $('tg-refresh-btn')?.addEventListener('click', () => { haptic('light'); refreshAll(false); });
    $('tg-asks-badge')?.addEventListener('click', () => switchTab('ai'));
    $('tg-credits-pill')?.addEventListener('click', () => switchTab('hub'));

    $('tg-quality-btn')?.addEventListener('click', () => {
      const order = ['auto', 'lite', 'hd'];
      state.quality = order[(order.indexOf(state.quality) + 1) % order.length];
      $('tg-quality-btn').textContent = state.quality === 'hd' ? 'HD' : (state.quality === 'lite' ? 'Lite' : 'Auto');
      haptic('light');
      sendQualitySetting();
    });

    $('tg-btn-back')?.addEventListener('click', () => { haptic('light'); sendLiveCmd({ type: 'swipe', x1: 0.03, y1: 0.5, x2: 0.72, y2: 0.5, durationMs: 240 }); });
    $('tg-btn-home')?.addEventListener('click', () => { haptic('light'); sendLiveCmd({ type: 'button', button: 'home' }); });
    $('tg-btn-apps')?.addEventListener('click', () => { haptic('light'); sendLiveCmd({ type: 'button', button: 'app_switcher' }); });
    $('tg-btn-wake')?.addEventListener('click', () => { haptic('light'); sendLiveCmd({ type: 'wake_phone' }); showToast('Waking iPhone…', 'ok'); });
    $('tg-btn-lock')?.addEventListener('click', () => { haptic('medium'); sendLiveCmd({ type: 'button', button: 'lock' }); });
    $('tg-btn-type')?.addEventListener('click', () => {
      const bar = $('tg-type-bar');
      if (!bar) return;
      bar.hidden = !bar.hidden;
      if (!bar.hidden) $('tg-type-input')?.focus();
    });
    $('tg-type-bar')?.addEventListener('submit', async ev => {
      ev.preventDefault();
      const inp = $('tg-type-input');
      const txt = inp?.value || '';
      if (!txt) return;
      inp.value = '';
      haptic('light');
      await sendLiveCmd({ type: 'type_text', text: txt });
    });
    $('tg-type-enter-btn')?.addEventListener('click', () => { haptic('light'); sendLiveCmd({ type: 'key', key: 'return' }); });

    $('tg-slot-search')?.addEventListener('input', ev => { state.slotSearch = ev.target.value || ''; renderContainers(); });
    document.querySelectorAll('[data-slot-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.slotFilter = btn.dataset.slotFilter || 'all';
        document.querySelectorAll('[data-slot-filter]').forEach(b => b.classList.toggle('is-active', b === btn));
        renderContainers();
      });
    });

    document.querySelectorAll('[data-ai-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.ai.mode = btn.dataset.aiMode || 'auto';
        document.querySelectorAll('[data-ai-mode]').forEach(b => b.classList.toggle('is-active', b === btn));
        haptic('light');
      });
    });
    document.querySelectorAll('[data-ai-prompt]').forEach(btn => {
      btn.addEventListener('click', () => runAiPrompt(btn.dataset.aiPrompt || ''));
    });
    $('tg-ai-clear-btn')?.addEventListener('click', () => {
      if (state.ai.running) return;
      state.ai.apiMessages = [];
      state.ai.displayItems = [];
      state.ai.workingMemory = null;
      renderAiPane();
    });
    $('tg-ai-stop-btn')?.addEventListener('click', () => {
      state.ai.aborted = true;
      try { state.ai.abortCtrl?.abort(); } catch { /* ignore */ }
      const p = selectedPhone();
      if (p) api('/api/ai-cancel-batch', { method: 'POST', json: { phoneId: p.licenseId } }).catch(() => {});
      haptic('warning');
    });
    $('tg-ai-form')?.addEventListener('submit', ev => {
      ev.preventDefault();
      const inp = $('tg-ai-input');
      const txt = (inp?.value || '').trim();
      if (!txt) return;
      inp.value = '';
      runAiPrompt(txt);
    });

    const saveTgPrefs = async () => {
      const res = await api('/api/ai-credits-settings', {
        method: 'POST',
        json: {
          action: 'save_telegram_alerts',
          telegramEnabled: Boolean($('tg-set-alerts')?.checked),
          notifyOnDone: Boolean($('tg-set-done')?.checked),
        },
      }).catch(() => null);
      if (res?.telegramAlerts) {
        state.ai.telegramAlerts = res.telegramAlerts;
        renderHub();
        showToast('Copilot alerts updated', 'ok');
      }
    };
    $('tg-set-alerts')?.addEventListener('change', saveTgPrefs);
    $('tg-set-done')?.addEventListener('change', saveTgPrefs);

    const startTopup = async usd => {
      try {
        const res = await api('/api/ai-credits-checkout', { method: 'POST', json: { amountUsd: usd, provider: 'stripe' } });
        if (res?.url) {
          if (tgWebApp?.openLink) tgWebApp.openLink(res.url);
          else window.open(res.url, '_blank', 'noopener,noreferrer');
        }
      } catch (err) {
        showToast(err.message || 'Checkout unavailable', 'error');
      }
    };
    $('tg-topup-20-btn')?.addEventListener('click', () => startTopup(20));
    $('tg-topup-50-btn')?.addEventListener('click', () => startTopup(50));

    wireTouchCanvas();
  }

  wireEvents();
  boot();
})();
