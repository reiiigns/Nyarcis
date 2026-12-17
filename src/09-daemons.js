// ---- resident processes ----
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const DAEMONS = {
  kernel: { task: null, spawn() { this.task = K.spawn({ name: 'kernel', kind: 'kernel', budget: 6, critical: true }); } },
  shell: { task: null, spawn() { this.task = K.spawn({ name: 'shell', kind: 'daemon', budget: 3, critical: true }); } },
  // the dithered eye under the icons
  presence: {
    task: null, cv: null, ctx: null, id: null, u32: null, gw: 0, gh: 0, gx: 0, gy: 0, blinkAt: 0, blinkT: -1e9, cell: 2, box: null,
    spawn() {
      if (this.task && K.tasks.has(this.task.pid)) return { ok: false, msg: 'presence already running as pid ' + this.task.pid };
      this.task = K.spawn({ name: 'presence', kind: 'daemon', budget: 3, tick: (t, dt) => this.tick(dt) });
      this.blinkAt = performance.now() + 5000; return { ok: true, msg: 'spawned presence as pid ' + this.task.pid };
    },
    // the desktop under the strips, or the whole screen while the screensaver runs
    area() { return SAVER.on ? { x: 0, y: 0, w: WM.W, h: WM.H } : WM.work(); },
    tick(dt) {
      if (!K.settings.eye && !SAVER.on) return;
      const now = performance.now();
      const a = this.area(), cx = WM.W * 0.56, cy = a.y + a.h * 0.48;
      let tx = WM.px < 0 ? 0 : clamp((WM.px - cx) / (WM.W * 0.5), -1, 1) * 0.3, ty = WM.py < 0 ? 0 : clamp((WM.py - cy) / (a.h * 0.5), -1, 1) * 0.09;
      if (SAVER.on) { tx = 0.28 * Math.sin(now / 2300) * Math.cos(now / 7100); ty = 0.08 * Math.sin(now / 3100); } // nobody at the screen: it looks around
      const e = 1 - Math.pow(0.94, dt / 16.7); this.gx += (tx - this.gx) * e; this.gy += (ty - this.gy) * e;
      if (now > this.blinkAt) { this.blinkT = now; this.blinkAt = now + 5200 + ((K.frame * 2654435761) >>> 0) % 5200; }
    },
    ensure() {
      const a = this.area(), c = this.cell, gw = Math.ceil(WM.W / c), gh = Math.ceil(a.h / c);
      if (gw !== this.gw || gh !== this.gh) {
        this.gw = gw; this.gh = gh; this.cv = makeCanvas(gw, gh); this.ctx = this.cv.getContext('2d');
        this.id = this.ctx.createImageData(gw, gh); this.u32 = new Uint32Array(this.id.data.buffer); this.stale = true;
      }
    },
    field(t) {
      const gw = this.gw, gh = this.gh, u = this.u32, now = performance.now();
      const ex = gw * 0.56, ey = gh * 0.48, R = Math.min(gw * 0.36, gh * 0.95);
      const bk = (now - this.blinkT) / 260; const blink = bk >= 0 && bk < 1 ? Math.abs(1 - 2 * bk) : 1;
      const open = (0.88 + 0.07 * Math.sin(t / 1000 * 0.55)) * blink;
      const gx = this.gx, gy = this.gy, ri = 0.27, rp = 0.095 * (1 + 0.22 * Math.sin(t / 1000 * 0.55 + 1.2));
      const DIM = hexU32(PAL.dim), MID = hexU32(PAL.mid), DEEP = hexU32(PAL.deep), BR = hexU32(PAL.fg);
      const breathe = t / 1000 * 0.7;
      for (let j = 0; j < gh; j++) {
        const ny = (j - ey) / R;
        for (let i = 0; i < gw; i++) {
          const nx = (i - ex) / R; let v;
          const lid = 0.42 * (1 - nx * nx) * open;
          const ay = Math.abs(ny);
          if (nx > -1 && nx < 1 && ay < lid) {
            const dx = nx - gx, dy = ny - gy, d = Math.sqrt(dx * dx + dy * dy);
            if (d < rp) v = (Math.abs(dx + 0.05) < 0.03 && Math.abs(dy + 0.05) < 0.03) ? 1 : 0.0;
            else if (d < ri) { const ang = Math.atan2(dy, dx); v = 0.3 + 0.22 * Math.sin(ang * 22 + d * 40) + 0.35 * (d - rp) / (ri - rp); if (d > ri * 0.9) v = 0.16; }
            else v = 0.14 + 0.16 * (1 - ay / lid);
            if (lid - ay < 0.022) v = 0.8;
          } else {
            const crease = 0.56 * (1 - nx * nx) * (0.7 + 0.3 * open);
            if (nx > -0.9 && nx < 0.9 && Math.abs(-ny - crease) < 0.015) v = 0.4;
            else { const r = Math.sqrt(nx * nx + ny * ny); v = r < 0.95 ? 0 : 0.07 * (0.5 + 0.5 * Math.sin(r * 9 - breathe)) / (0.6 + r * 0.4); }
          }
          const th = BAYER[(i & 3) + ((j & 3) << 2)];
          u[j * gw + i] = v > th ? (v > 0.92 ? BR : v > 0.62 ? MID : v > 0.1 ? DIM : DEEP) : 0;
        }
      }
      this.ctx.putImageData(this.id, 0, 0);
      const c = this.cell, a = this.area();
      this.box = { x: Math.round((ex + gx * R - ri * R * 1.25) * c), y: Math.round(a.y + (ey + gy * R - ri * R * 1.25) * c), s: Math.round(ri * R * 2.5 * c) };
    },
    drawPresence(g, t) {
      this.ensure();
      if (this.stale || (K.frame & 1) === 0) { this.field(t); this.stale = false; }
      const a = this.area();
      g.ctx.drawImage(this.cv, 0, a.y, this.gw * this.cell, this.gh * this.cell);
      const b = this.box; if (!b) return;
      g.frame(b.x, b.y, b.s, b.s, PAL.red);
      const lab = `TRACK ${lpad(Math.max(0, WM.px), 4, '0')},${lpad(Math.max(0, WM.py), 4, '0')}`;
      g.text(lab, b.x, b.y + b.s + 3, PAL.dim);
    },
    drawAbsent(g, t) {
      const a = WM.work();
      g.noise(0, a.y, WM.W, a.h, 0.012, PAL.deep);
      const s = 'PRESENCE OFFLINE', s2 = 'type "spawn presence" in WIRED';
      g.text(s, Math.round(WM.W * 0.56 - s.length * CW / 2), Math.round(a.y + a.h * 0.46), PAL.dim);
      g.text(s2, Math.round(WM.W * 0.56 - s2.length * CW / 2), Math.round(a.y + a.h * 0.46) + 14, PAL.deep);
    },
  },
  // writes the kernel log to disk
  klogd: {
    task: null, acc: 0, seq: 0,
    spawn() {
      if (this.task && K.tasks.has(this.task.pid)) return { ok: false, msg: 'klogd already running as pid ' + this.task.pid };
      this.task = K.spawn({ name: 'klogd', kind: 'daemon', budget: 0.6, tick: (t, dt) => this.tick(dt) }); return { ok: true, msg: 'spawned klogd as pid ' + this.task.pid };
    },
    tick(dt) {
      this.acc += dt; if (this.acc < 2000 || this.seq === K.klogSeq) return; this.acc = 0; this.seq = K.klogSeq;
      VFS.write('/var/log/klog', K.klog.slice(-300).map(l => `${fmtDate(l.t)} ${l.src}: ${l.msg}`).join('\n'));
    },
  },
  // commits dirty files to the disk
  vfsd: {
    task: null, acc: 0, n: 0,
    spawn() {
      if (this.task && K.tasks.has(this.task.pid)) return { ok: false, msg: 'vfsd already running as pid ' + this.task.pid };
      this.task = K.spawn({ name: 'vfsd', kind: 'daemon', budget: 0.6, tick: (t, dt) => this.tick(dt) }); return { ok: true, msg: 'spawned vfsd as pid ' + this.task.pid };
    },
    tick(dt) { this.acc += dt; if (this.acc < 250 || !VFS.dirty.size || VFS.syncing) return; this.acc = 0; VFS.sync().then(n => { this.n += n; }); },
  },
};

// ---- screensaver: after idle minutes the eye fills the screen, any input brings the desktop back ----
const SAVER = {
  on: false, t0: 0, mx: -1, my: -1,
  idleSince() { return Math.max(K.lastInput || 0, K.bootAt || 0); },
  check(now) {
    const m = +K.settings.saver || 0;
    if (this.on || !m || BOOT.phase !== 'up' || (globalThis.document && document.hidden)) return;
    if (now - this.idleSince() > m * 60000) this.start('idle');
  },
  start(why = 'key') {
    if (this.on || BOOT.phase !== 'up') return;
    this.on = true; this.t0 = performance.now(); this.mx = this.my = -1;
    DAEMONS.presence.stale = true; WM.closeMenu(); KEYS.release(); K.cmd = 'SAVER'; K.log('shell', 'screensaver on (' + why + ')');
  },
  stop() {
    if (!this.on) return; this.on = false; K.lastInput = performance.now();
    DAEMONS.presence.stale = true; K.cmd = 'READY'; K.log('shell', 'screensaver off');
    for (const w of WM.wins) w.invalidate();
  },
  // the input that wakes it is swallowed; mouse movement counts once it travels a few pixels
  wake(x, y) {
    if (!this.on) return false;
    if (x !== undefined) { if (this.mx < 0) { this.mx = x; this.my = y; return true; } if (Math.abs(x - this.mx) + Math.abs(y - this.my) < 12) return true; }
    if (performance.now() - this.t0 < 400) return true; // the key that started it is still settling
    this.stop(); return true;
  },
  draw(g, t) {
    g.clear(PAL.bg);
    const P = DAEMONS.presence, mt = P.task;
    if (mt && K.tasks.has(mt.pid)) K.run(mt, () => P.drawPresence(g, t)); else g.noise(0, 0, WM.W, WM.H, 0.012, PAL.deep);
    const d = new Date(), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const a = fontAtlas(PAL.fg), sc = 3, x0 = Math.round(WM.W / 2 - hm.length * CW * sc / 2), y0 = WM.H - CH * sc - 28;
    for (let k = 0; k < hm.length; k++) { const gi = GLYPH_INDEX.get(hm[k]); if (gi === undefined) continue; g.ctx.drawImage(a, gi * CW, 0, CW, CH, x0 + k * CW * sc, y0, CW * sc, CH * sc); }
    const s = Input.coarse ? 'TAP TO WAKE' : 'ANY KEY OR MOVE TO WAKE';
    g.text(s, Math.round(WM.W / 2 - s.length * CW / 2), WM.H - 16, PAL.dim);
  },
};
