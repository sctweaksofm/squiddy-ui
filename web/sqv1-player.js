(() => {
  'use strict';

  function parseAnnexBNalus(bytes) {
    const nalus = [];
    if (!(bytes instanceof Uint8Array) || bytes.length < 4) return nalus;
    const len = bytes.length;
    const findStart = pos => {
      for (let p = pos; p <= len - 3; p++) {
        if (bytes[p] === 0 && bytes[p + 1] === 0) {
          if (bytes[p + 2] === 1) return { idx: p, scLen: 3 };
          if (p <= len - 4 && bytes[p + 2] === 0 && bytes[p + 3] === 1) return { idx: p, scLen: 4 };
        }
      }
      return null;
    };
    let cur = findStart(0);
    while (cur) {
      const start = cur.idx + cur.scLen;
      const next = findStart(start);
      const end = next ? next.idx : len;
      if (end > start) nalus.push(bytes.subarray(start, end));
      cur = next;
    }
    return nalus;
  }

  function buildAvcCFromAnnexB(bytes) {
    const nalus = parseAnnexBNalus(bytes);
    let sps = null;
    let pps = null;
    const sliceNalus = [];
    for (const n of nalus) {
      const t = n[0] & 0x1f;
      if (t === 7) sps = n;
      else if (t === 8) pps = n;
      else if (t !== 9) sliceNalus.push(n);
    }
    let avcC = null;
    let codec = 'avc1.4D401F';
    let configKey = '';
    if (sps && sps.length >= 4 && pps && pps.length >= 1) {
      const hex = v => v.toString(16).toUpperCase().padStart(2, '0');
      codec = `avc1.${hex(sps[1])}${hex(sps[2])}${hex(sps[3])}`;
      avcC = new Uint8Array(11 + sps.length + pps.length);
      avcC[0] = 1;
      avcC[1] = sps[1];
      avcC[2] = sps[2];
      avcC[3] = sps[3];
      avcC[4] = 0xff;
      avcC[5] = 0xe1;
      avcC[6] = (sps.length >> 8) & 0xff;
      avcC[7] = sps.length & 0xff;
      avcC.set(sps, 8);
      let off = 8 + sps.length;
      avcC[off++] = 1;
      avcC[off++] = (pps.length >> 8) & 0xff;
      avcC[off++] = pps.length & 0xff;
      avcC.set(pps, off);
      const toHex = u8 => Array.from(u8, b => b.toString(16).padStart(2, '0')).join('');
      configKey = `${codec}:${toHex(sps)}:${toHex(pps)}`;
    }
    let totalAvcc = 0;
    for (const n of sliceNalus) totalAvcc += 4 + n.length;
    let avccPayload = null;
    if (totalAvcc > 0) {
      avccPayload = new Uint8Array(totalAvcc);
      const dv = new DataView(avccPayload.buffer);
      let off = 0;
      for (const n of sliceNalus) {
        dv.setUint32(off, n.length, false);
        avccPayload.set(n, off + 4);
        off += 4 + n.length;
      }
    }
    return { codec, avcC, configKey, avccPayload };
  }

  class SquiddyStreamPlayer {
    constructor({ canvas, getWsUrl, onStatus, onMetrics, quality = '' }) {
      this.canvas = canvas;
      this.ctx = canvas ? (canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d')) : null;
      this.getWsUrl = getWsUrl;
      this.onStatus = onStatus || (() => {});
      this.onMetrics = onMetrics || (() => {});
      this.quality = quality || '';

      this.active = false;
      this.ws = null;
      this.dec = null;
      this.decConfigKey = '';
      this.awaitingKey = true;
      this.decErrors = 0;
      this.lastTsUs = 0;
      this.pendingFrame = null;
      this.rafId = 0;
      this.blobPending = null;
      this.blobBusy = false;
      this.fallbackJpeg = (typeof window.VideoDecoder !== 'function' || typeof window.EncodedVideoChunk !== 'function');
      this.jpegSentWs = null;
      this.lastIdrAt = 0;
      this.fpsSamples = [];
      this.transport = '';
      this.lastW = 0;
      this.lastH = 0;
      this.reconnectTimer = null;
      this.backoffMs = 1000;
      this.pingTimer = null;
      this.watchTimer = null;
    }

    start() {
      if (this.active) return;
      this.active = true;
      this.backoffMs = 1000;
      this._connectLoop();
    }

    destroy() {
      this.active = false;
      if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
      this._teardownSocket();
      this._closeDecoder();
    }

    sendCmd(cmd) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      try {
        this.ws.send(JSON.stringify({ type: 'cmd', cmd }));
        return true;
      } catch {
        return false;
      }
    }

    requestWake() {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      try {
        this.ws.send(JSON.stringify({ type: 'wake_phone' }));
        this._sendIdr(true);
        return true;
      } catch {
        return false;
      }
    }

    _teardownSocket() {
      if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
      if (this.watchTimer) { clearInterval(this.watchTimer); this.watchTimer = null; }
      if (this.ws) {
        const s = this.ws;
        this.ws = null;
        s.onopen = s.onmessage = s.onerror = s.onclose = null;
        try { s.close(1000, 'cleanup'); } catch { /* ignore */ }
      }
    }

    _closeDecoder() {
      if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = 0; }
      if (this.pendingFrame) { try { this.pendingFrame.close(); } catch {} this.pendingFrame = null; }
      if (this.dec) { try { this.dec.close(); } catch {} this.dec = null; }
      this.decConfigKey = '';
      this.awaitingKey = true;
    }

    _flushFrame() {
      if (this.rafId) return;
      this.rafId = requestAnimationFrame(() => {
        this.rafId = 0;
        const frame = this.pendingFrame;
        this.pendingFrame = null;
        if (!frame) return;
        try {
          const w = frame.displayWidth || frame.codedWidth || 0;
          const h = frame.displayHeight || frame.codedHeight || 0;
          if (this.canvas && this.ctx && w > 0 && h > 0) {
            if (this.canvas.width !== w || this.canvas.height !== h) {
              this.canvas.width = w;
              this.canvas.height = h;
            }
            this.ctx.drawImage(frame, 0, 0, w, h);
            this._recordFrame(w, h);
          }
        } finally {
          try { frame.close(); } catch {}
        }
      });
    }

    _recordFrame(w, h) {
      if (w > 0 && h > 0) { this.lastW = w; this.lastH = h; }
      const now = performance.now();
      this.fpsSamples.push(now);
      while (this.fpsSamples.length && now - this.fpsSamples[0] > 2500) this.fpsSamples.shift();
      const fps = Math.round(this.fpsSamples.length / 2.5);
      this.onMetrics({ fps, transport: this.transport, w: this.lastW, h: this.lastH });
    }

    _sendIdr(force = false) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const now = performance.now();
      if (!force && now - this.lastIdrAt < 1200) return;
      this.lastIdrAt = now;
      try { this.ws.send(JSON.stringify({ type: 'request_idr' })); } catch { /* ignore */ }
    }

    _requestJpegFallback() {
      this.fallbackJpeg = true;
      this._closeDecoder();
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.jpegSentWs !== this.ws) {
        this.jpegSentWs = this.ws;
        try { this.ws.send(JSON.stringify({ type: 'cmd', cmd: { type: 'set_codec', codec: 'jpeg' } })); } catch { /* ignore */ }
      }
    }

    _ensureDecoder(codecStr, avcC, configKey) {
      if (this.fallbackJpeg || typeof window.VideoDecoder !== 'function' || typeof window.EncodedVideoChunk !== 'function') return null;
      if (this.dec && this.dec.state === 'configured' && (!configKey || this.decConfigKey === configKey)) return this.dec;
      if (!avcC || !configKey) return null;
      this._closeDecoder();
      try {
        this.dec = new window.VideoDecoder({
          output: frame => {
            this.decErrors = 0;
            if (this.pendingFrame) { try { this.pendingFrame.close(); } catch {} }
            this.pendingFrame = frame;
            this._flushFrame();
          },
          error: () => {
            this._closeDecoder();
            this.decErrors++;
            if (this.decErrors >= 6) { this._requestJpegFallback(); return; }
            this._sendIdr(false);
          },
        });
        this.dec.configure({
          codec: codecStr || 'avc1.4D401F',
          description: avcC,
          optimizeForLatency: true,
          hardwareAcceleration: 'prefer-hardware',
        });
        this.decConfigKey = configKey;
        this.awaitingKey = true;
        return this.dec;
      } catch {
        this._closeDecoder();
        this.decErrors++;
        if (this.decErrors >= 6) this._requestJpegFallback();
        return null;
      }
    }

    _drainBlob() {
      if (this.blobBusy || !this.blobPending) return;
      const blob = this.blobPending;
      this.blobPending = null;
      this.blobBusy = true;

      const finish = () => {
        this.blobBusy = false;
        if (this.blobPending) this._drainBlob();
      };

      if (typeof createImageBitmap === 'function') {
        createImageBitmap(blob).then(bmp => {
          try {
            if (this.canvas && this.ctx && bmp.width > 0 && bmp.height > 0) {
              if (this.canvas.width !== bmp.width || this.canvas.height !== bmp.height) {
                this.canvas.width = bmp.width;
                this.canvas.height = bmp.height;
              }
              this.ctx.drawImage(bmp, 0, 0, bmp.width, bmp.height);
              this._recordFrame(bmp.width, bmp.height);
            }
          } finally {
            try { bmp.close(); } catch {}
            finish();
          }
        }).catch(finish);
        return;
      }

      const u = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        if (this.canvas && this.ctx && img.naturalWidth > 0 && img.naturalHeight > 0) {
          if (this.canvas.width !== img.naturalWidth || this.canvas.height !== img.naturalHeight) {
            this.canvas.width = img.naturalWidth;
            this.canvas.height = img.naturalHeight;
          }
          this.ctx.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
          this._recordFrame(img.naturalWidth, img.naturalHeight);
        }
        URL.revokeObjectURL(u);
        finish();
      };
      img.onerror = () => { URL.revokeObjectURL(u); finish(); };
      img.src = u;
    }

    _handleSQV1(buffer) {
      if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 17) return;
      const dv = new DataView(buffer);
      if (dv.getUint32(0, false) !== 0x53515631) return;
      const codec = dv.getUint8(4);
      const flags = dv.getUint8(5);
      const payload = new Uint8Array(buffer, 16);

      if (codec === 1) {
        if (this.quality) {
          try { sock.send(JSON.stringify({ type: 'cmd', cmd: { type: 'set_quality', quality: this.quality } })); } catch {}
        }
        if (this.fallbackJpeg) { this._requestJpegFallback(); return; }
        const isKey = (flags & 1) !== 0;
        this.transport = 'H.264';
        const parsed = buildAvcCFromAnnexB(payload);
        if (!parsed.avccPayload) return;
        if (isKey) {
          if (!this._ensureDecoder(parsed.codec, parsed.avcC, parsed.configKey)) return;
        } else if (!this.dec || this.dec.state !== 'configured' || this.awaitingKey) {
          this._sendIdr(false);
          return;
        }
        if (!this.dec || this.dec.state !== 'configured') return;
        if (this.dec.decodeQueueSize > 2 && !isKey) {
          this.awaitingKey = true;
          this._sendIdr(false);
          return;
        }
        try {
          this.awaitingKey = false;
          let tsUs = Math.round(performance.now() * 1000);
          if (tsUs <= this.lastTsUs) tsUs = this.lastTsUs + 1000;
          this.lastTsUs = tsUs;
          this.dec.decode(new window.EncodedVideoChunk({
            type: isKey ? 'key' : 'delta',
            timestamp: tsUs,
            data: parsed.avccPayload,
          }));
        } catch {
          this._closeDecoder();
          this.decErrors++;
          if (this.decErrors >= 6) { this._requestJpegFallback(); return; }
          this._sendIdr(false);
        }
        return;
      }

      if (codec === 2) {
        this.transport = 'JPEG';
        this.blobPending = new Blob([payload], { type: 'image/jpeg' });
        this._drainBlob();
      }
    }

    async _connectLoop() {
      if (!this.active) return;
      this._teardownSocket();
      this._closeDecoder();
      this.onStatus('warn', 'Connecting…');

      let wsUrl = '';
      try {
        wsUrl = await this.getWsUrl();
      } catch {
        wsUrl = '';
      }
      if (!this.active) return;
      if (!wsUrl) {
        this.onStatus('off', 'Offline / Pro required');
        this._scheduleReconnect();
        return;
      }

      let sock;
      try {
        sock = new WebSocket(wsUrl);
      } catch {
        this.onStatus('off', 'Relay URL invalid');
        this._scheduleReconnect();
        return;
      }
      sock.binaryType = 'arraybuffer';
      this.ws = sock;

      let openedAt = 0;
      let lastFrameAt = 0;
      let lastPongAt = 0;
      let phoneOnline = false;
      let stallStep = 0;

      const sendPing = () => {
        if (sock.readyState === WebSocket.OPEN) {
          try { sock.send(JSON.stringify({ type: 'ping_phone', ts: Math.round(performance.now()) })); } catch {}
        }
      };

      sock.onopen = () => {
        if (this.ws !== sock) return;
        openedAt = performance.now();
        this.backoffMs = 1000;
        this.decErrors = 0;
        this.fallbackJpeg = (typeof window.VideoDecoder !== 'function' || typeof window.EncodedVideoChunk !== 'function');
        this.jpegSentWs = null;
        this.onStatus('warn', 'Waiting for iPhone…');
        if (this.quality) {
          try { sock.send(JSON.stringify({ type: 'cmd', cmd: { type: 'set_quality', quality: this.quality } })); } catch {}
        }
        if (this.fallbackJpeg) {
          this._requestJpegFallback();
        } else {
          try { sock.send(JSON.stringify({ type: 'cmd', cmd: { type: 'set_codec', codec: 'h264' } })); } catch {}
          this._sendIdr(true);
        }
        sendPing();
        this.pingTimer = setInterval(sendPing, 4500);
        this.watchTimer = setInterval(() => {
          if (!this.active || sock.readyState !== WebSocket.OPEN) return;
          const now = performance.now();
          if (lastFrameAt > openedAt) {
            stallStep = 0;
            const fSil = now - lastFrameAt;
            const pSil = lastPongAt > 0 ? (now - lastPongAt) : fSil;
            if (fSil >= 14000 && pSil >= 12000) {
              this.onStatus('warn', 'Reconnecting…');
              try { sock.close(4000, 'stall'); } catch {}
            }
            return;
          }
          const waited = now - openedAt;
          if (waited >= 3200 && stallStep < 1) {
            stallStep = 1;
            this.requestWake();
            sendPing();
          } else if (waited >= 6000 && stallStep < 2) {
            stallStep = 2;
            this.requestWake();
            if (phoneOnline && !this.fallbackJpeg) this._requestJpegFallback();
            this.onStatus('warn', phoneOnline ? 'Compat stream…' : 'Waking iPhone…');
          } else if (waited >= 12500 && stallStep < 3) {
            stallStep = 3;
            try { sock.close(4000, 'timeout'); } catch {}
          }
        }, 1800);
      };

      sock.onmessage = ev => {
        if (this.ws !== sock) return;
        if (ev.data instanceof ArrayBuffer) {
          if (lastFrameAt === 0) this.onStatus('live', 'Live');
          lastFrameAt = performance.now();
          phoneOnline = true;
          this._handleSQV1(ev.data);
          return;
        }
        if (typeof ev.data === 'string') {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === 'hello') {
              phoneOnline = Boolean(msg.phoneOnline);
              if (phoneOnline) {
                this.onStatus('warn', 'Loading screen…');
                this._sendIdr(true);
              } else {
                this.onStatus('off', 'iPhone offline');
              }
            } else if (msg.type === 'phone_status') {
              phoneOnline = Boolean(msg.online);
              if (phoneOnline) {
                this.onStatus('warn', 'Phone online…');
                this._sendIdr(true);
              } else {
                this.onStatus('off', 'iPhone offline');
              }
            } else if (msg.type === 'pong_phone') {
              lastPongAt = performance.now();
              phoneOnline = true;
            }
          } catch { /* ignore */ }
        }
      };

      sock.onerror = () => {
        if (this.ws !== sock) return;
        this.onStatus('warn', 'Stream error');
      };

      sock.onclose = () => {
        if (this.ws !== sock) return;
        this._teardownSocket();
        if (this.active) {
          this.onStatus('warn', 'Reconnecting…');
          this._scheduleReconnect();
        }
      };
    }

    _scheduleReconnect() {
      if (!this.active) return;
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      const delay = this.backoffMs;
      this.backoffMs = Math.min(6000, Math.round(this.backoffMs * 1.5));
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this._connectLoop();
      }, delay);
    }
  }

  window.SquiddyStreamPlayer = SquiddyStreamPlayer;
})();
