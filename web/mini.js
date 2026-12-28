(() => {
  'use strict';

  const $ = id => document.getElementById(id);

  const state = {
    csrf: '',
    scope: 'full',
    view: 'wall',
    phones: [],
    audit: [],
    selectedPhoneId: '',
    auditOpen: false,
    promptsOpen: false,
    wallPlayers: new Map(),
    focusPlayer: null,
    pollTimer: null,
    toastTimer: null,
  };

  function showToast(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }

  function setConnPill(kind, txt) {
    const el = $('conn-pill');
    if (!el) return;
    el.className = `pill ${kind}`;
    el.textContent = txt;
  }

  async function fetchLiveRelayData() {
    const res = await fetch('/api/mcp-live-relay', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      const err = new Error(data.error || `Sign in required (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function destroyWallPlayers() {
    for (const entry of state.wallPlayers.values()) {
      try { entry.player.destroy(); } catch {}
    }
    state.wallPlayers.clear();
  }

  function destroyFocusPlayer() {
    if (state.focusPlayer) {
      try { state.focusPlayer.destroy(); } catch {}
      state.focusPlayer = null;
    }
  }

  function getPhoneById(id) {
    return state.phones.find(p => p.phoneId === id) || null;
  }

  function formatAgo(tsSec) {
    const sec = Math.max(0, Math.floor(Date.now() / 1000) - Number(tsSec || 0));
    if (sec < 60) return `${sec}s`;
    if (sec < 3600) return `${Math.floor(sec / 60)}m`;
    return `${Math.floor(sec / 3600)}h`;
  }

  function renderAudit() {
    const list = $('audit-list');
    const summary = $('audit-summary');
    if (!list || !summary) return;
    const entries = state.audit || [];
    if (!entries.length) {
      summary.textContent = 'No recent AI calls';
      list.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'muted xs-txt';
      empty.textContent = 'MCP tool calls from Grok Bot or Claude appear here live.';
      list.appendChild(empty);
      return;
    }
    const latest = entries[0];
    summary.textContent = `${latest.tool} · ${latest.ok ? 'OK' : 'ERR'} · ${formatAgo(latest.ts)} ago`;
    list.textContent = '';
    for (const e of entries.slice(0, 12)) {
      const row = document.createElement('div');
      row.className = 'audit-row';
      const left = document.createElement('span');
      left.className = 'audit-tool';
      left.textContent = `${e.tool}${e.reason ? ' · ' + String(e.reason).slice(0, 26) : ''}`;
      const right = document.createElement('span');
      right.className = e.ok ? 'audit-ok' : 'audit-err';
      right.textContent = `${e.ok ? 'OK' : 'ERR'} ${Number(e.ms || 0)}ms · ${formatAgo(e.ts)}`;
      row.appendChild(left);
      row.appendChild(right);
      list.appendChild(row);
    }
  }

  function renderWall() {
    const grid = $('wall-grid');
    const empty = $('wall-empty');
    if (!grid || !empty) return;
    destroyFocusPlayer();

    if (!state.phones.length) {
      destroyWallPlayers();
      grid.textContent = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    const currentTiles = Array.from(grid.querySelectorAll('.wall-tile')).map(el => el.dataset.phoneId);
    const desiredIds = state.phones.map(p => p.phoneId);
    const sameRoster = currentTiles.length === desiredIds.length && currentTiles.every((id, i) => id === desiredIds[i]);

    if (!sameRoster) {
      destroyWallPlayers();
      grid.textContent = '';
      for (const p of state.phones) {
        const tile = document.createElement('div');
        tile.className = 'wall-tile';
        tile.dataset.phoneId = p.phoneId;

        const head = document.createElement('div');
        head.className = 'tile-head';
        const name = document.createElement('span');
        name.className = 'tile-name';
        name.textContent = p.deviceLabel || 'Squiddy iPhone';
        const badge = document.createElement('span');
        badge.className = `pill ${p.online ? 'live' : 'off'}`;
        badge.textContent = p.online ? 'Live' : 'Off';
        head.appendChild(name);
        head.appendChild(badge);

        const stage = document.createElement('div');
        stage.className = 'tile-stage';
        const canvas = document.createElement('canvas');
        canvas.width = 360;
        canvas.height = 780;
        const overlay = document.createElement('div');
        overlay.className = 'tile-overlay';
        overlay.textContent = !p.proActive ? 'Pro required' : (p.online ? 'Connecting…' : 'iPhone offline');
        stage.appendChild(canvas);
        stage.appendChild(overlay);

        const agentEl = document.createElement('div');
        agentEl.className = 'tile-agent';
        agentEl.hidden = true;

        const meta = document.createElement('div');
        meta.className = 'tile-meta';
        const leftMeta = document.createElement('span');
        leftMeta.dataset.role = 'cid';
        const rightMeta = document.createElement('span');
        rightMeta.dataset.role = 'fps';
        rightMeta.textContent = p.proActive ? '-- fps' : 'STD';
        meta.appendChild(leftMeta);
        meta.appendChild(rightMeta);

        tile.appendChild(head);
        tile.appendChild(stage);
        tile.appendChild(agentEl);
        tile.appendChild(meta);
        tile.addEventListener('click', () => {
          state.selectedPhoneId = p.phoneId;
          setView('focus');
        });
        grid.appendChild(tile);

        if (p.proActive && window.SquiddyStreamPlayer) {
          const player = new window.SquiddyStreamPlayer({
            canvas,
            quality: state.phones.length > 1 ? 'eco' : 'balanced',
            getWsUrl: async () => {
              const cur = getPhoneById(p.phoneId);
              if (cur?.wsUrl && cur.exp && (cur.exp - Math.floor(Date.now() / 1000)) > 60) return cur.wsUrl;
              const fresh = await fetchLiveRelayData().catch(() => null);
              if (fresh?.phones) {
                state.phones = fresh.phones;
                if (fresh.csrf) state.csrf = fresh.csrf;
                return getPhoneById(p.phoneId)?.wsUrl || '';
              }
              return cur?.wsUrl || '';
            },
            onStatus: (kind, txt) => {
              overlay.hidden = kind === 'live';
              if (kind !== 'live') overlay.textContent = txt;
            },
            onMetrics: m => {
              overlay.hidden = true;
              rightMeta.textContent = `${m.fps} fps · ${m.transport || 'Live'}`;
            },
          });
          player.start();
          state.wallPlayers.set(p.phoneId, { player, overlayEl: overlay, fpsEl: rightMeta });
        }
      }
    }

    for (const p of state.phones) {
      const tile = grid.querySelector(`.wall-tile[data-phone-id="${CSS.escape(p.phoneId)}"]`);
      if (!tile) continue;
      const badge = tile.querySelector('.pill');
      if (badge) {
        badge.className = `pill ${p.online ? 'live' : 'off'}`;
        badge.textContent = p.online ? 'Live' : 'Off';
      }
      const cidEl = tile.querySelector('[data-role="cid"]');
      if (cidEl) cidEl.textContent = `${p.activeContainer ? '#' + p.activeContainer : 'No slot'} · ${p.containersCount || 0} slots`;
      const agentEl = tile.querySelector('.tile-agent');
      if (agentEl) {
        if (p.humanPaused) {
          agentEl.hidden = false;
          agentEl.className = 'tile-agent paused';
          agentEl.textContent = 'PAUSED · Human Takeover';
        } else if (p.leaseBusy) {
          agentEl.hidden = false;
          agentEl.className = 'tile-agent';
          agentEl.textContent = `AI · ${p.leaseAgent || 'active'} (${p.leaseIdleSec || 0}s)`;
        } else {
          agentEl.hidden = true;
        }
      }
    }
  }

  function renderFocusMeta() {
    const sel = $('focus-phone-select');
    if (sel) {
      sel.textContent = '';
      for (const p of state.phones) {
        const opt = document.createElement('option');
        opt.value = p.phoneId;
        opt.textContent = `${p.deviceLabel || 'iPhone'} ${p.online ? '●' : '○'}`;
        if (p.phoneId === state.selectedPhoneId) opt.selected = true;
        sel.appendChild(opt);
      }
    }
    const p = getPhoneById(state.selectedPhoneId) || state.phones[0];
    if (!p) return;
    state.selectedPhoneId = p.phoneId;

    const pauseBtn = $('ctrl-pause-ai');
    if (pauseBtn) {
      pauseBtn.classList.toggle('is-paused', Boolean(p.humanPaused));
      pauseBtn.textContent = p.humanPaused ? 'Resume AI' : 'Pause AI';
      pauseBtn.disabled = state.scope === 'read_only';
    }

    const agentStrip = $('focus-agent-strip');
    const agentTxt = $('focus-agent-txt');
    if (agentStrip && agentTxt) {
      if (p.humanPaused) {
        agentStrip.hidden = false;
        agentStrip.className = 'agent-strip paused';
        agentTxt.textContent = 'Paused — You control this iPhone (AI blocked until Resume)';
      } else if (p.leaseBusy) {
        agentStrip.hidden = false;
        agentStrip.className = 'agent-strip';
        agentTxt.textContent = `AI controlling (${p.leaseAgent || 'active'} · ${p.leaseIdleSec || 0}s ago)`;
      } else {
        agentStrip.hidden = true;
      }
    }

    const cWrap = $('containers-wrap');
    const cBar = $('containers-bar');
    const cMeta = $('containers-meta');
    const containers = Array.isArray(p.containers) ? p.containers : [];
    if (cWrap && cBar) {
      cWrap.hidden = containers.length === 0;
      if (cMeta) cMeta.textContent = p.activeContainer ? `· active #${p.activeContainer}` : '';
      cBar.textContent = '';
      for (const c of containers) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'c-chip' + (String(c.cid) === String(p.activeContainer) ? ' active' : '');
        btn.title = c.name || `Container #${c.cid}`;
        if (String(c.shieldLevel || '').toLowerCase() === 'green') {
          const dot = document.createElement('span');
          dot.className = 'shield-dot';
          btn.appendChild(dot);
        }
        const label = document.createElement('span');
        label.textContent = c.name ? `#${c.cid} ${String(c.name).slice(0, 12)}` : `#${c.cid}`;
        btn.appendChild(label);
        btn.addEventListener('click', () => {
          if (state.scope === 'read_only') return showToast('Read-only access');
          if (state.focusPlayer?.sendCmd({ type: 'squiddy_activate', cid: String(c.cid) })) {
            showToast(`Switching to container #${c.cid}…`);
            p.activeContainer = String(c.cid);
            renderFocusMeta();
          } else {
            showToast('Stream not connected yet');
          }
        });
        cBar.appendChild(btn);
      }
    }
  }

  function startFocusStream() {
    destroyWallPlayers();
    destroyFocusPlayer();
    renderFocusMeta();

    const p = getPhoneById(state.selectedPhoneId);
    const canvas = $('focus-canvas');
    const overlay = $('focus-overlay');
    const fpsEl = $('focus-fps');
    if (!p || !canvas || !overlay) return;

    overlay.hidden = false;
    overlay.textContent = !p.proActive ? 'Squiddy Pro required for live stream' : (p.online ? 'Connecting 60 FPS stream…' : 'iPhone offline');
    if (fpsEl) fpsEl.textContent = '-- fps';
    if (!p.proActive || !window.SquiddyStreamPlayer) return;

    const player = new window.SquiddyStreamPlayer({
      canvas,
      quality: 'balanced',
      getWsUrl: async () => {
        const cur = getPhoneById(p.phoneId);
        if (cur?.wsUrl && cur.exp && (cur.exp - Math.floor(Date.now() / 1000)) > 60) return cur.wsUrl;
        const fresh = await fetchLiveRelayData().catch(() => null);
        if (fresh?.phones) {
          state.phones = fresh.phones;
          if (fresh.csrf) state.csrf = fresh.csrf;
          return getPhoneById(p.phoneId)?.wsUrl || '';
        }
        return cur?.wsUrl || '';
      },
      onStatus: (kind, txt) => {
        overlay.hidden = kind === 'live';
        if (kind !== 'live') overlay.textContent = txt;
      },
      onMetrics: m => {
        overlay.hidden = true;
        if (fpsEl) fpsEl.textContent = `${m.fps} fps · ${m.transport || 'Live'}`;
      },
    });
    player.start();
    state.focusPlayer = player;
  }

  function setView(view) {
    state.view = view === 'focus' ? 'focus' : 'wall';
    $('view-wall').hidden = state.view !== 'wall';
    $('view-focus').hidden = state.view !== 'focus';
    $('tab-wall').classList.toggle('active', state.view === 'wall');
    $('tab-focus').classList.toggle('active', state.view === 'focus');
    if (state.view === 'focus') {
      if (!state.selectedPhoneId && state.phones[0]) state.selectedPhoneId = state.phones[0].phoneId;
      startFocusStream();
    } else {
      renderWall();
    }
  }

  function spawnTapDot(xRatio, yRatio) {
    const layer = $('tap-layer');
    if (!layer) return;
    const dot = document.createElement('div');
    dot.className = 'tap-dot';
    dot.style.left = `${(xRatio * 100).toFixed(2)}%`;
    dot.style.top = `${(yRatio * 100).toFixed(2)}%`;
    layer.appendChild(dot);
    setTimeout(() => dot.remove(), 460);
  }

  function bindCanvasTouch() {
    const canvas = $('focus-canvas');
    if (!canvas) return;
    let down = null;
    const toNorm = ev => {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width))),
        y: Math.max(0, Math.min(1, (ev.clientY - r.top) / Math.max(1, r.height))),
        t: performance.now(),
      };
    };
    canvas.addEventListener('pointerdown', ev => {
      if (ev.button !== 0) return;
      canvas.setPointerCapture?.(ev.pointerId);
      down = toNorm(ev);
    });
    canvas.addEventListener('pointerup', ev => {
      if (!down) return;
      const up = toNorm(ev);
      const start = down;
      down = null;
      if (state.scope === 'read_only') return showToast('Read-only access');
      if (!state.focusPlayer) return;
      if (Math.hypot(up.x - start.x, up.y - start.y) < 0.03) {
        spawnTapDot(up.x, up.y);
        state.focusPlayer.sendCmd({ type: 'tap', x: Number(up.x.toFixed(4)), y: Number(up.y.toFixed(4)) });
      } else {
        spawnTapDot(start.x, start.y);
        spawnTapDot(up.x, up.y);
        const ms = Math.max(120, Math.min(900, Math.round(up.t - start.t)));
        state.focusPlayer.sendCmd({
          type: 'swipe',
          x1: Number(start.x.toFixed(4)),
          y1: Number(start.y.toFixed(4)),
          x2: Number(up.x.toFixed(4)),
          y2: Number(up.y.toFixed(4)),
          ms,
        });
      }
    });
  }

  function buildGrokManagerPrompt() {
    const phoneList = state.phones.length
      ? state.phones.map((p, i) => `- Phone ${i + 1}: "${p.deviceLabel}" (${p.containersCount || 0} containers)`).join('\n')
      : '- Call fleet(op="phones") to inspect available iPhones.';
    return [
      'You are the Squiddy Agency Manager Bot ("Chief of Staff").',
      'Organize media in /workspace/squiddy/queue/<phone_name>/, delegate execution to Phone Worker Bots (1 worker per iPhone so all phones run in parallel), and send concise status reports.',
      '',
      'Connected Fleet:',
      phoneList,
      '',
      'Rules:',
      '1) Call fleet(op="selftest") once on setup (make sure all Squiddy tools are set to "Always allow" in Grok Bot Connector settings!).',
      '2) Call fleet(op="phones") before delegating to check online status, PAUSED_BY_OPERATOR, and active leases (busy=...). Never assign two workers to the same iPhone at once.',
      '3) Call guide(topic="grok_bot") once for the full Squiddy MCP v3 multi-bot protocol.',
    ].join('\n');
  }

  function buildGrokWorkerPrompt() {
    const firstPhone = state.phones[0]?.deviceLabel || 'iPhone X';
    return [
      `You are a Squiddy Phone Worker Bot assigned exclusively to "${firstPhone}".`,
      '',
      'Strict Operating Protocol (Squiddy MCP v3):',
      `1) Start every job with session(op="open", phone="${firstPhone}", agent="worker-1"). Release with session(op="close") when finished.`,
      '2) ALWAYS call map(app="instagram", around="...") first, then execute multi-screen flows in 1-2 turns using run(dev, app, account="@handle", program=[...]) with semantic selectors (name=, role=, text=) and commit=true on Post/Send/Delete.',
      '3) Upload local media from /workspace straight to iPhone Photos (EXIF stripped):',
      '   - Photos <=4MB: media(op="upload", filename=..., data_base64=..., dev=..., cid="3")',
      '   - Videos <=120MB: media(op="upload_init") -> curl -sS -X PUT --upload-file <path> "<putUrl>" -> media(op="upload_complete", dev=..., cid="3")',
      '4) Persist solved icons or popups globally via memo(op="name_icon"|"save").',
    ].join('\n');
  }

  function buildQuickTestPrompt() {
    const firstPhone = state.phones[0]?.deviceLabel || 'iPhone X';
    return `Call fleet(op="selftest"), fleet(op="phones"), and map(app="instagram", around="reels"), open "${firstPhone}" with agent="worker-1", and use run() to watch 3 Reels (~4s each) liking only posts not already liked.`;
  }

  async function copyText(txt, label) {
    try {
      await navigator.clipboard.writeText(txt);
      showToast(`Copied ${label}`);
    } catch {
      showToast('Clipboard blocked — copy manually');
    }
  }

  function showConnectView(errMsg = '') {
    destroyWallPlayers();
    destroyFocusPlayer();
    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
    $('view-connect').hidden = false;
    $('view-main').hidden = true;
    $('top-actions').hidden = true;
    setConnPill('off', 'Sign In');
    const errEl = $('connect-error');
    if (errEl) {
      errEl.hidden = !errMsg;
      errEl.textContent = errMsg;
    }
  }

  async function refreshAll(initial = false) {
    try {
      const data = await fetchLiveRelayData();
      if (data.csrf) state.csrf = data.csrf;
      state.scope = data.scope || 'full';
      state.phones = Array.isArray(data.phones) ? data.phones : [];
      state.audit = Array.isArray(data.audit) ? data.audit : [];

      $('view-connect').hidden = true;
      $('view-main').hidden = false;
      $('top-actions').hidden = false;

      const onlineCount = state.phones.filter(p => p.online).length;
      setConnPill(onlineCount > 0 ? 'live' : 'warn', `${onlineCount}/${state.phones.length} Live`);

      renderAudit();
      if (initial) {
        if (state.phones.length === 1) {
          state.selectedPhoneId = state.phones[0].phoneId;
          setView('focus');
        } else {
          setView('wall');
        }
      } else if (state.view === 'wall') {
        renderWall();
      } else {
        renderFocusMeta();
      }
      return true;
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        showConnectView('');
        return false;
      }
      setConnPill('warn', 'Retrying…');
      return false;
    }
  }

  function bindUI() {
    $('btn-retry-auth').addEventListener('click', () => bootConnect());
    $('tab-wall').addEventListener('click', () => setView('wall'));
    $('tab-focus').addEventListener('click', () => setView('focus'));
    $('btn-back-wall').addEventListener('click', () => setView('wall'));

    $('focus-phone-select').addEventListener('change', ev => {
      state.selectedPhoneId = ev.target.value;
      startFocusStream();
    });

    $('btn-prompts').addEventListener('click', () => {
      state.promptsOpen = !state.promptsOpen;
      $('prompts-drawer').hidden = !state.promptsOpen;
    });
    $('btn-close-prompts').addEventListener('click', () => {
      state.promptsOpen = false;
      $('prompts-drawer').hidden = true;
    });

    $('btn-popout').addEventListener('click', () => {
      window.open('/mini', 'squiddy_mini_popout', 'width=415,height=860,menubar=no,toolbar=no,location=no,status=no');
    });

    $('btn-refresh').addEventListener('click', async () => {
      showToast('Refreshing fleet…');
      await refreshAll(false);
      if (state.view === 'focus') startFocusStream();
    });

    $('ctrl-pause-ai').addEventListener('click', async () => {
      if (state.scope === 'read_only') return showToast('Read-only access');
      const p = getPhoneById(state.selectedPhoneId);
      if (!p) return;
      const wantPause = !Boolean(p.humanPaused);
      try {
        const res = await fetch('/api/mcp-live-control', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': state.csrf || '',
          },
          body: JSON.stringify({ phoneId: p.phoneId, action: wantPause ? 'pause' : 'resume' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `Failed (${res.status})`);
        p.humanPaused = Boolean(data.humanPaused);
        renderFocusMeta();
        showToast(p.humanPaused ? 'AI paused — you have full control' : 'AI resumed on this iPhone');
      } catch (err) {
        showToast(err.message || 'Could not toggle AI pause');
      }
    });

    $('ctrl-home').addEventListener('click', () => {
      if (state.scope === 'read_only') return showToast('Read-only access');
      state.focusPlayer?.sendCmd({ type: 'button', button: 'home' });
    });
    $('ctrl-switcher').addEventListener('click', () => {
      if (state.scope === 'read_only') return showToast('Read-only access');
      state.focusPlayer?.sendCmd({ type: 'button', button: 'app_switcher' });
    });
    $('ctrl-wake').addEventListener('click', () => {
      if (state.scope !== 'read_only') state.focusPlayer?.sendCmd({ type: 'button', button: 'wake' });
      state.focusPlayer?.requestWake();
      showToast('Waking iPhone…');
    });

    $('type-form').addEventListener('submit', ev => {
      ev.preventDefault();
      if (state.scope === 'read_only') return showToast('Read-only access');
      const inp = $('type-input');
      const txt = inp.value;
      if (!txt) return;
      if (state.focusPlayer?.sendCmd({ type: 'text', text: txt })) {
        inp.value = '';
        showToast(`Typed "${txt.slice(0, 20)}"`);
      } else {
        showToast('Stream not connected yet');
      }
    });

    $('btn-toggle-audit').addEventListener('click', () => {
      state.auditOpen = !state.auditOpen;
      $('audit-list').hidden = !state.auditOpen;
    });

    $('copy-grok-manager').addEventListener('click', () => copyText(buildGrokManagerPrompt(), 'Grok Manager Bot Prompt'));
    $('copy-grok-worker').addEventListener('click', () => copyText(buildGrokWorkerPrompt(), 'Grok Worker Bot Prompt'));
    $('copy-ig-test').addEventListener('click', () => copyText(buildQuickTestPrompt(), 'IG Warmup Test Prompt'));

    bindCanvasTouch();
  }

  async function bootConnect() {
    const ok = await refreshAll(true);
    if (ok) {
      if (state.pollTimer) clearInterval(state.pollTimer);
      state.pollTimer = setInterval(() => {
        if ($('view-main').hidden) return;
        refreshAll(false);
      }, 5000);
    }
  }

  bindUI();
  bootConnect();
})();
