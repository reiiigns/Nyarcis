// ---- boot, reboot, main loop ----
const BOOT = {
  phase: 'off', lines: [], t0: 0, ready: false, skipped: false, shuttingDown: false,
  line(text, c = 'fg') { const at = this.lines.length ? Math.max(this.lines[this.lines.length - 1].at + 70, performance.now()) : performance.now() + 500; this.lines.push({ text, c, at: this.skipped ? 0 : at }); },
  skip() { if (this.phase === 'down') return; this.skipped = true; for (const l of this.lines) l.at = 0; CRT.power = 1; CRT.powerTarget = 1; },
  async start() {
    this.phase = 'boot'; this.lines = []; this.ready = false; this.skipped = false; this.shuttingDown = false; this.t0 = performance.now();
    CRT.power = 0; CRT.powerTarget = 1; CRT.powerSpeed = 2.2;
    SAVER.on = false; K.tasks.clear(); K.nextPid = 0; K.toasts = []; K.bootAt = performance.now(); K.cmd = 'BOOT';
    WM.wins = []; WM.focus = null; WM.ghosts = []; WM.menu = null; WM.nextIndex = 1; WM.ws = 1;
    const nav = globalThis.navigator || {};
    this.line(`${OS_NAME} ${OS_VERSION}`, 'fg');
    this.line(`CPU      ${nav.hardwareConcurrency || '?'} threads`, 'mid');
    this.line(`MEMORY   ${nav.deviceMemory ? nav.deviceMemory + ' GB reported' : 'not reported by browser'}`, 'mid');
    this.line(`DISPLAY  ${CRT.cssW}x${CRT.cssH} -> ${CRT.W}x${CRT.H} logical, ${CRT.dpr}x dpr`, 'mid');
    this.line(`INPUT    ${Input.coarse ? 'touch' : 'mouse'} + keyboard`, 'mid');
    this.line('VFS      mounting indexeddb:' + VFS_DB, 'mid');
    let m;
    try { m = await VFS.mount(); } catch (e) { m = { n: 0, seeded: false }; }
    if (VFS.backend === 'idb') this.line(`VFS      ${m.n} files, ${fmtBytes(VFS.bytes())}${m.seeded ? ', new disk formatted' : ''}   OK`, 'fg');
    else this.line(`VFS      indexeddb unavailable (${VFS.error}), using ${VFS.backend === 'ls' ? 'localStorage' : 'memory only'}`, 'amber');
    K.loadSettings();
    this.line(`SCHED    rAF loop, frame budget ${K.FRAME_BUDGET.toFixed(1)} ms`, 'mid');
    DAEMONS.kernel.spawn(); DAEMONS.presence.spawn(); DAEMONS.klogd.spawn(); DAEMONS.vfsd.spawn(); DAEMONS.shell.spawn();
    for (const t of K.tasks.values()) this.line(`SPAWN    pid ${t.pid} ${pad(t.name, 9)} budget ${t.budget.toFixed(1)} ms`, 'mid');
    SHELL.loadIcons();
    let restored = 0;
    try {
      const s = VFS.exists('/sys/session.json') ? JSON.parse(VFS.read('/sys/session.json')) : [];
      this.session = s; restored = s.length;
    } catch (e) { this.session = []; }
    this.line(`SESSION  ${restored} window${restored === 1 ? '' : 's'} to restore`, 'mid');
    this.line('READY', 'fg');
    this.ready = true;
  },
  finish() {
    this.phase = 'up'; K.cmd = 'READY';
    let focusWin = null;
    WM.auto = {}; DROP.on = false;
    try { if (VFS.exists('/sys/workspace.json')) { const j = JSON.parse(VFS.read('/sys/workspace.json')); WM.ws = clamp(j.ws | 0 || 1, 1, WM.WS_N); for (const n of Array.isArray(j.auto) ? j.auto : []) if (n >= 1 && n <= WM.WS_N) WM.auto[n] = true; } } catch (e) { WM.ws = 1; }
    const gone = [];
    for (const s of this.session || []) {
      if (!APPS[s.app]) continue;
      const need = s.args && (s.args.path || s.args.app);
      if (need && !VFS.exists(need)) { gone.push(VFS.base(need)); continue; }
      const w = WM.open(s.app, s.args || {}, { x: s.x, y: s.y, w: s.w, h: s.h, maxed: s.maxed, ws: s.ws === 0 ? 0 : s.ws || 1 });
      if (w && typeof s.seq === 'number') w.seq = s.seq;
      if (w && s.focus) focusWin = w;
    }
    if (focusWin && focusWin.ws === WM.ws) WM.focusWin(focusWin); else WM.focusWin(WM.topVis());
    for (let n = 1; n <= WM.WS_N; n++) if (WM.auto[n]) KEYS.tile(n, true);
    if (gone.length) { K.notify('shell', `${gone.length === 1 ? 'one window' : gone.length + ' windows'} stayed closed because the file is gone: ${gone.slice(0, 4).join(', ')}${gone.length > 4 ? '...' : ''}`, 'warn'); K.log('shell', 'not reopened, file gone: ' + gone.join(', '), 'warn'); }
    if (!(this.session || []).length) { WM.ws = 1; WM.open('notes', { path: '/home/notes/first.txt' }); }
    K.log('kernel', `boot complete in ${Math.round(performance.now() - this.t0)} ms`);
    SHARE.fromHash();
    WM.saveSession();
  },
  async reboot(o = {}) {
    if (this.phase !== 'up') return;
    K.log('kernel', 'reboot requested'); K.cmd = 'REBOOT';
    clearTimeout(WM.sessionT);
    if (!o.asIs) WM.writeSession();
    if (!o.asIs) VFS.write('/var/log/klog', K.klog.slice(-300).map(l => `${fmtDate(l.t)} ${l.src}: ${l.msg}`).join('\n'));
    this.phase = 'down'; this.shuttingDown = true; Input.blurEditor(); WM.closeMenu();
    for (const t of [...K.tasks.values()].reverse()) { if (t.spec.stop) try { t.spec.stop(t, 'reboot'); } catch (e) {} }
    while (VFS.syncing) await new Promise(r => setTimeout(r, 20));
    await VFS.sync();
    CRT.powerTarget = 0; CRT.powerSpeed = 3;
    await new Promise(r => setTimeout(r, 450));
    await this.start();
  },
  draw(g, t) {
    g.clear(PAL.bg);
    const now = performance.now();
    if (this.phase === 'down') { WM.render(g, t); return; }
    let y = 10; const x = 10;
    const vis = this.lines.filter(l => l.at <= now);
    vis.forEach((l, i) => {
      if (i === 0) { const c = g.ctx; const a = fontAtlas(PAL[l.c] || l.c); for (let k = 0; k < l.text.length; k++) { const gi = GLYPH_INDEX.get(l.text[k]); if (gi === undefined || l.text[k] === ' ') continue; c.drawImage(a, gi * CW, 0, CW, CH, x + k * CW * 2, y, CW * 2, CH * 2); } y += 26; return; }
      g.text(l.text, x, y, PAL[l.c] || l.c, WM.W - 20); y += 11;
    });
    if (Math.floor(now / 400) % 2 === 0) g.rect(x, y + 1, 5, 8, PAL.fg);
    const hint = Input.coarse ? 'TAP TO SKIP' : 'PRESS ANY KEY TO SKIP';
    g.text(hint, WM.W - hint.length * CW - 10, WM.H - 16, PAL.dim);
    if (this.ready && vis.length === this.lines.length && now - this.lines[this.lines.length - 1].at > (this.skipped ? 0 : 450) && CRT.power >= 1) this.finish();
  },
};

function layout() {
  const vv = globalThis.visualViewport;
  const w = vv ? vv.width : innerWidth, h = vv ? vv.height : innerHeight;
  if (CRT.resize(w, h)) { WM.setSize(CRT.W, CRT.H); for (const win of WM.wins) win.invalidate(); }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp(now - (K.now || now - 16.7), 1, 250);
  K.now = now; K.dt = dt; K.frame++; K.fps = K.fps * 0.95 + (1000 / dt) * 0.05;
  layout();
  Input.poll();
  const g = CRT.sg, t = now;
  if (BOOT.phase === 'up') {
    K.tickAll(dt);
    const sh = DAEMONS.shell.task;
    SAVER.check(now);
    if (SAVER.on) K.run(sh, () => SAVER.draw(g, t));
    else {
      K.run(sh, () => SHELL.drawDesktop(g, t));
      WM.render(g, t);
      K.run(sh, () => { SHELL.drawStrips(g, t); TOUCHKEYS.draw(g); SHELL.drawToasts(g); KEYS.drawOverlay(g, t); WM.drawMenu(g); });
    }
    if (performance.now() - K.lastInput > 120000 && !K.idleNoted && K.lastInput) { K.idleNoted = true; K.log('kernel', 'input idle for 2 minutes'); }
  } else BOOT.draw(g, t);
  const kt = DAEMONS.kernel.task;
  if (kt && K.tasks.has(kt.pid)) K.run(kt, () => CRT.composite(t)); else CRT.composite(t);
  K.endFrame(); K.sampleFrame(dt);
}
function main() {
  document.title = OS_NAME;
  const cv = document.getElementById('screen');
  CRT.init(cv); Input.init(cv);
  layout();
  WM.setSize(CRT.W, CRT.H);
  if (globalThis.visualViewport) visualViewport.addEventListener('resize', layout);
  addEventListener('resize', layout);
  addEventListener('pagehide', () => { if (VFS.dirty.size) VFS.sync(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && VFS.dirty.size) VFS.sync(); });
  BOOT.start();
  requestAnimationFrame(frame);
}
