// ---- window manager + shell (desktop, icons, strips, menus, toasts) ----
const UI = { TOP: 12, BOT: 14, TH: 12, GRIP: 9, narrow: false };
class Win {
  constructor(name, app, task) {
    this.name = name; this.app = app; this.task = task; this.index = WM.nextIndex++;
    this.x = 20; this.y = 30; this.w = 300; this.h = 200; this.maxed = false; this.prev = null;
    this.surface = null; this.g = null; this.dirty = true; this.openT = performance.now(); this.blinkPhase = -1; this.ws = WM.ws; this.anim = null; this.seq = this.index;
  }
  get cw() { return Math.max(1, this.w - 2); }
  get ch() { return Math.max(1, this.h - UI.TH - 2); }
  contentOrigin() { return { x: this.x + 1, y: this.y + UI.TH + 1 }; }
  invalidate() { this.dirty = true; }
  title() { const s = this.app.sub ? this.app.sub() : ''; return (this.app.title + (s ? ' / ' + s : '')).toUpperCase(); }
  ensureSurface() {
    if (!this.surface || this.surface.width !== this.cw || this.surface.height !== this.ch) {
      this.surface = makeCanvas(this.cw, this.ch); this.g = new G(this.surface.getContext('2d')); this.dirty = true;
    }
  }
  part(x, y) {
    if (x < this.x - 2 || y < this.y - 2 || x >= this.x + this.w + 2 || y >= this.y + this.h + 2) return null;
    const TH = UI.TH, g = UI.GRIP;
    if (!this.maxed && x >= this.x + this.w - g - 2 && y >= this.y + this.h - g - 2) return 'grip';
    if (y < this.y + TH + 1) {
      if (x >= this.x + this.w - TH - 1) return 'close';
      if (x >= this.x + this.w - TH * 2 - 2) return 'max';
      return 'title';
    }
    return 'content';
  }
}
// ---- drop-down WIRED: one terminal that slides down over any workspace, like Hyprland's special workspace ----
const DROP = {
  on: false,
  win() { return WM.wins.find(w => w.ws === 0) || null; },
  rect() { const a = WM.work(); return { x: a.x, y: a.y, w: a.w, h: Math.max(UI.TH + 40, Math.round(a.h * (UI.narrow ? 0.6 : 0.45))) }; },
  layout() { const w = this.win(); if (!w || w.anim) return; const r = this.rect(); w.maxed = false; Object.assign(w, r); w.invalidate(); },
  toggle() { if (this.on) this.hide(); else this.show(); },
  show() {
    let w = this.win(); const r = this.rect();
    if (!w) w = WM.open('wired', {}, { ...r, ws: 0 });
    if (!w) return;
    this.on = true; w.maxed = false; Object.assign(w, r);
    w.anim = { from: { x: r.x, y: r.y - r.h, w: r.w, h: r.h }, to: r, t0: performance.now() };
    w.y = r.y - r.h; WM.focusWin(w); K.cmd = 'DROP WIRED'; SND.blip(880);
  },
  hide() {
    const w = this.win(); if (!w) { this.on = false; return; }
    const r = this.rect();
    w.anim = { from: { x: w.x, y: w.y, w: w.w, h: w.h }, to: { x: r.x, y: r.y - r.h, w: r.w, h: r.h }, t0: performance.now(), hide: true };
    if (WM.focus === w) { Input.blurEditor(); WM.focus = null; WM.focusWin(WM.topVis()); }
    K.cmd = 'HIDE WIRED'; SND.blip(600);
  },
};
const WM = {
  W: 960, H: 540, wins: [], focus: null, nextIndex: 1, menu: null, op: null, ghosts: [], px: -1, py: -1, sessionT: 0, ws: 1, WS_N: 4, wsT: -1e9, auto: {}, snap: null,
  vis() { return this.wins.filter(w => w.ws === this.ws); },
  // on screen now: this workspace, and the drop-down when it is down
  shown(w) { return w.ws === this.ws || (w.ws === 0 && DROP.on); },
  // auto-tiling keeps a workspace's windows tiled as they open, close and move
  isAuto(n = this.ws) { return !!this.auto[n]; },
  retile(n) { if (this.isAuto(n)) KEYS.tile(n, true); },
  topVis() { const v = this.vis(); return v[v.length - 1] || null; },
  goWs(n, quiet) {
    n = clamp(n | 0, 1, this.WS_N); if (n === this.ws) return;
    if (this.op) this.op = null; this.closeMenu();
    this.ws = n; this.wsT = performance.now(); K.cmd = 'WORKSPACE ' + n;
    this.focusWin(this.topVis()); if (!this.focus) Input.blurEditor();
    if (!quiet) SND.blip(520 + n * 90);
    this.saveSession();
  },
  sendWs(win, n) {
    n = clamp(n | 0, 1, this.WS_N); if (!win || win.ws === n) return;
    const from = win.ws; win.ws = n; K.cmd = 'SEND ' + win.app.title.toUpperCase() + ' TO ' + n;
    if (this.focus === win) { Input.blurEditor(); this.focus = null; this.focusWin(this.topVis()); }
    this.retile(from); this.retile(n);
    SND.blip(400); this.saveSession();
  },
  // slide a window to a new rect; phosphor leaves the trail
  tween(win, to) {
    if (win.maxed) { win.maxed = false; win.prev = null; }
    win.anim = { from: { x: win.x, y: win.y, w: win.w, h: win.h }, to, t0: performance.now() };
  },
  setSize(W, H) {
    this.W = W; this.H = H; UI.narrow = W < 460;
    const big = Input.coarse || UI.narrow;
    UI.TOP = big ? 14 : 12; UI.BOT = big ? 22 : 14; UI.TH = big ? 16 : 12; UI.GRIP = big ? 14 : 9;
    for (const w of this.wins) this.clampWin(w);
    DROP.layout();
    if (this.isAuto()) KEYS.tile(this.ws, true);
    SHELL.layoutIcons();
  },
  work() { return { x: 0, y: UI.TOP + 2, w: this.W, h: this.H - UI.TOP - UI.BOT - 4 }; },
  clampWin(w) {
    const a = this.work();
    if (w.maxed) { w.x = a.x; w.y = a.y; w.w = a.w; w.h = a.h; return; }
    w.w = clamp(w.w, Math.min(w.app.minW || 120, a.w), a.w); w.h = clamp(w.h, Math.min(w.app.minH || 60, a.h), a.h);
    w.x = clamp(w.x, a.x - w.w + 40, a.x + a.w - 40); w.y = clamp(w.y, a.y, a.y + a.h - UI.TH - 2);
  },
  open(name, args = {}, rect) {
    const def = APPS[name]; if (!def) return null;
    // single-instance apps focus their window
    if (def.single) { const ex = this.wins.find(w => w.name === name); if (ex) { if (ex.ws !== this.ws) this.goWs(ex.ws); this.focusWin(ex); return ex; } }
    const app = def.create(args);
    const task = K.spawn({ name: app.task || def.task || name, kind: 'app', budget: def.budget || 4,
      tick: (t, dt) => app.tick && app.tick(dt), stop: () => app.close && app.close() });
    const win = new Win(name, app, task); task.win = win;
    const a = this.work(), n = this.vis().length;
    if (rect) { Object.assign(win, rect); win.ws = rect.ws === 0 ? 0 : clamp((rect.ws | 0) || 1, 1, this.WS_N); }
    else if (UI.narrow) { win.x = 2; win.w = a.w - 4; win.y = a.y + 2 + (n % 4) * 10; win.h = a.h - 4 - (n % 4) * 10; }
    else { win.w = Math.min(app.w || 320, a.w - 8); win.h = Math.min(app.h || 220, a.h - 8); win.x = clamp(70 + (n % 7) * 22, 4, a.w - win.w - 4); win.y = clamp(a.y + 8 + (n % 7) * 16, a.y, a.y + a.h - win.h); }
    if (rect && rect.maxed) { win.maxed = false; this.toggleMax(win); }
    this.clampWin(win);
    this.wins.push(win);
    K.run(task, () => app.init && app.init(win));
    if (win.ws === this.ws) this.focusWin(win);
    if (!rect && win.ws === this.ws) this.retile(win.ws);
    K.cmd = 'OPEN ' + (app.title || name).toUpperCase();
    SND.blip(990);
    this.saveSession();
    return win;
  },
  dropWindow(win, how) {
    const i = this.wins.indexOf(win); if (i < 0) return;
    this.wins.splice(i, 1);
    if (Input.active && Input.active.win === win) Input.blurEditor();
    this.ghosts.push({ x: win.x, y: win.y, w: win.w, h: win.h, t0: performance.now(), how, surface: win.surface });
    if (this.focus === win) this.focus = this.topVis();
    if (this.focus) this.focus.invalidate();
    if (this.op && this.op.win === win) { this.op = null; this.snap = null; }
    if (win.ws === 0) DROP.on = false;
    else if (!BOOT.shuttingDown) this.retile(win.ws);
    SND.blip(how === 'close' ? 440 : 180);
    if (!BOOT.shuttingDown) this.saveSession();
  },
  close(win) { K.kill(win.task.pid, 'closed'); K.cmd = 'CLOSE ' + win.app.title.toUpperCase(); },
  focusWin(win) {
    if (this.focus === win) return;
    if (Input.active && (!win || Input.active.win !== win)) Input.blurEditor();
    if (this.focus) this.focus.invalidate();
    this.focus = win;
    if (win) { const i = this.wins.indexOf(win); this.wins.splice(i, 1); this.wins.push(win); win.invalidate(); win.app.onFocus && win.app.onFocus(); }
  },
  toggleMax(win) {
    if (win.maxed) { win.maxed = false; Object.assign(win, win.prev || {}); }
    else { win.prev = { x: win.x, y: win.y, w: win.w, h: win.h }; win.maxed = true; }
    this.clampWin(win); win.invalidate(); this.saveSession();
  },
  winAt(x, y) {
    const d = DROP.on && DROP.win(); if (d) { const p = d.part(x, y); if (p) return [d, p]; }
    for (let i = this.wins.length - 1; i >= 0; i--) { if (this.wins[i].ws !== this.ws) continue; const p = this.wins[i].part(x, y); if (p) return [this.wins[i], p]; }
    return [null, null];
  },
  appEvent(win, ev) { let r = false; K.run(win.task, () => { r = win.app.event ? win.app.event(ev) : false; }); return r; },
  local(win, x, y) { const o = win.contentOrigin(); return { x: x - o.x, y: y - o.y }; },

  pointer(type, x, y, o) {
    this.px = x; this.py = y;
    if (this.menu) { if (this.menuPointer(type, x, y)) return; }
    if (TOUCHKEYS.pointer(type, x, y)) return;
    if (type === 'down') {
      if (SHELL.toastHit(x, y)) return;
      if (SHELL.stripHit(x, y, true)) return;
      const [win, part] = this.winAt(x, y);
      if (win && o.sup) {
        this.focusWin(win);
        if (win.maxed) this.toggleMax(win);
        win.anim = null;
        if (o.button === 2) this.op = { kind: 'size', win, dx: win.x + win.w - x, dy: win.y + win.h - y };
        else this.op = { kind: 'move', win, dx: x - win.x, dy: y - win.y };
        K.cmd = o.button === 2 ? 'SUPER RESIZE' : 'SUPER MOVE';
        return;
      }
      if (win) {
        this.focusWin(win);
        if (part === 'close') { this.close(win); return; }
        if (part === 'max') { this.toggleMax(win); return; }
        if (part === 'title') { if (o.dbl) { this.toggleMax(win); return; } if (!win.maxed) { win.anim = null; this.op = { kind: 'move', win, dx: x - win.x, dy: y - win.y }; } return; }
        if (part === 'grip') { win.anim = null; this.op = { kind: 'size', win, dx: win.x + win.w - x, dy: win.y + win.h - y }; return; }
        const l = this.local(win, x, y);
        this.op = { kind: 'app', win };
        this.appEvent(win, { type: 'down', x: l.x, y: l.y, dbl: o.dbl, touch: o.touch });
        return;
      }
      this.focusWin(null); Input.blurEditor();
      SHELL.iconDown(x, y, o);
      return;
    }
    if (type === 'drag') {
      const op = this.op; if (!op) return;
      if (op.kind === 'move') { op.win.x = Math.round(x - op.dx); op.win.y = Math.round(y - op.dy); this.clampWin(op.win); op.moved = true; this.snap = op.win.ws === 0 ? null : this.snapAt(x, y, op.win); }
      else if (op.kind === 'size') { const a = this.work(); op.win.w = Math.round(clamp(x + op.dx - op.win.x, op.win.app.minW || 120, a.x + a.w - op.win.x)); op.win.h = Math.round(clamp(y + op.dy - op.win.y, op.win.app.minH || 60, a.y + a.h - op.win.y)); op.win.invalidate(); op.moved = true; }
      else if (op.kind === 'app') { const l = this.local(op.win, x, y); this.appEvent(op.win, { type: 'drag', x: l.x, y: l.y }); }
      else if (op.kind === 'icon') SHELL.iconDrag(op, x, y);
      return;
    }
    if (type === 'up' || type === 'cancel') {
      const op = this.op; this.op = null; if (!op) return;
      if (op.kind === 'app') { const l = this.local(op.win, x, y); this.appEvent(op.win, { type, x: l.x, y: l.y }); }
      else if (op.kind === 'icon') SHELL.iconUp(op);
      else if (op.kind === 'move' && op.moved && this.dropMove(op, x, y, type)) {}
      else if (op.moved) this.saveSession();
      return;
    }
    if (type === 'menu') {
      this.op = null;
      const [win, part] = this.winAt(x, y);
      if (win) {
        this.focusWin(win);
        let items = null;
        if (part === 'content') { const l = this.local(win, x, y); K.run(win.task, () => { items = win.app.menu ? win.app.menu(l.x, l.y) : null; }); }
        items = (items && items.length ? items.concat([{ sep: true }]) : []).concat(this.winMenu(win));
        this.openMenu(x, y, items, win.title().split(' / ')[0]);
        return;
      }
      if (SHELL.stripHit(x, y, false)) return;
      this.openMenu(x, y, SHELL.desktopMenu(x, y), 'DESKTOP');
    }
  },
  // dragging a window to an edge: halves at the sides, quarters at the corners, maximise at the top
  snapAt(x, y, win) {
    const a = this.work(), e = UI.narrow || Input.coarse ? 14 : 8, g = 4;
    if (this.isAuto(win.ws)) { const o = this.vis().find(w => w !== win && x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h); return o ? { kind: 'swap', other: o, r: { x: o.x, y: o.y, w: o.w, h: o.h } } : null; }
    const L = x <= a.x + e, R = x >= a.x + a.w - e, T = y <= a.y + e, B = y >= a.y + a.h - e;
    const hw = Math.round((a.w - g * 3) / 2), hh = Math.round((a.h - g * 3) / 2);
    const xl = a.x + g, xr = a.x + g * 2 + hw, yt = a.y + g, yb = a.y + g * 2 + hh;
    if ((L || R) && (T || B)) return { kind: 'rect', r: { x: L ? xl : xr, y: T ? yt : yb, w: hw, h: hh } };
    if (L || R) return { kind: 'rect', r: { x: L ? xl : xr, y: yt, w: hw, h: a.h - g * 2 } };
    if (T) return { kind: 'max', r: { x: a.x, y: a.y, w: a.w, h: a.h } };
    return null;
  },
  // what happens when a moved window is let go: snap, swap or fall back into the tiling
  dropMove(op, x, y, type) {
    const s = this.snap, win = op.win; this.snap = null;
    if (type === 'cancel') { this.retile(win.ws); return false; }
    if (this.isAuto(win.ws)) {
      if (s && s.kind === 'swap') { const q = win.seq; win.seq = s.other.seq; s.other.seq = q; K.cmd = 'SWAP'; SND.blip(760); }
      KEYS.tile(win.ws, true); this.saveSession(); return true;
    }
    if (!s) return false;
    if (s.kind === 'max') { if (!win.maxed) this.toggleMax(win); K.cmd = 'SNAP MAX'; return true; }
    win.prev = null; this.tween(win, s.r); K.cmd = 'SNAP'; SND.blip(760); return true;
  },
  winMenu(win) {
    return [
      { label: win.maxed ? 'RESTORE' : 'MAXIMISE', fn: () => this.toggleMax(win) },
      { label: 'CLOSE', fn: () => this.close(win) },
      { label: `KILL PID ${win.task.pid}`, warn: true, fn: () => { K.kill(win.task.pid, 'killed'); K.cmd = 'KILL ' + win.task.pid; } },
    ];
  },
  wheel(x, y, dy) {
    const [win, part] = this.winAt(x, y);
    if (win && part === 'content') { const l = this.local(win, x, y); this.appEvent(win, { type: 'wheel', x: l.x, y: l.y, dy: Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / 40)) }); }
  },
  key(e) {
    if (this.menu) {
      const m = this.menu, n = m.items.length;
      const step = d => { let i = m.sel; for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!m.items[i].sep && !m.items[i].disabled) { m.sel = i; return; } } };
      if (e.key === 'Escape') this.closeMenu(); else if (e.key === 'ArrowDown') step(1); else if (e.key === 'ArrowUp') step(-1);
      else if (e.key === 'Enter' && m.sel >= 0) this.runMenu(m.items[m.sel]);
      else if (e.key && e.key.length === 1 && /[a-z0-9]/i.test(e.key) && !e.altKey && !e.metaKey && !e.ctrlKey) {
        const ch = e.key.toUpperCase(); for (let k = 1; k <= n; k++) { const i = (Math.max(m.sel, 0) + k) % n; const it = m.items[i]; if (!it.sep && !it.disabled && (it.label || '').trim().startsWith(ch)) { m.sel = i; break; } }
      } else return false;
      return true;
    }
    if (this.focus) return this.appEvent(this.focus, { type: 'key', key: e.key, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
    return SHELL.desktopKey(e);
  },

  // ---- menus ----
  openMenu(x, y, items, head) {
    if (!items.length) return;
    const w = Math.max(...items.map(i => (i.label || '').length), (head || '').length) * CW + 14;
    const ih = UI.narrow || Input.coarse ? 16 : 12;
    const h = items.reduce((s, i) => s + (i.sep ? 5 : ih), 0) + (head ? ih : 0) + 3;
    const mx = clamp(x, 2, this.W - w - 2), my = clamp(y, UI.TOP + 2, this.H - h - 2);
    this.menu = { x: mx, y: my, w, h, ih, items, head, sel: -1, pressed: -1 };
    SND.click();
  },
  closeMenu() { this.menu = null; },
  menuIndex(x, y) {
    const m = this.menu; if (x < m.x || x >= m.x + m.w || y < m.y || y >= m.y + m.h) return -2;
    let yy = m.y + 2 + (m.head ? m.ih : 0);
    for (let i = 0; i < m.items.length; i++) { const hh = m.items[i].sep ? 5 : m.ih; if (y >= yy && y < yy + hh) return m.items[i].sep || m.items[i].disabled ? -1 : i; yy += hh; }
    return -1;
  },
  menuPointer(type, x, y) {
    const i = this.menuIndex(x, y);
    if (type === 'hover' || type === 'drag') { if (i >= 0) this.menu.sel = i; return true; }
    if (type === 'down' || type === 'menu') { if (i === -2) { this.closeMenu(); return type === 'menu' ? false : true; } this.menu.pressed = i; this.menu.sel = i; return true; }
    if (type === 'up') { if (i >= 0 && (i === this.menu.pressed || this.menu.pressed === -1)) this.runMenu(this.menu.items[i]); else if (i === -2 && this.menu.pressed >= -1) {} return true; }
    if (type === 'cancel') return true;
    return false;
  },
  runMenu(item) { this.closeMenu(); if (item && item.fn) { SND.click(); try { item.fn(); } catch (e) { K.notify('shell', e.message, 'warn'); } } },
  drawMenu(g) {
    const m = this.menu; if (!m) return;
    g.rect(m.x, m.y, m.w, m.h, PAL.bg); g.frame(m.x, m.y, m.w, m.h, PAL.fg); g.ticks(m.x, m.y, m.w, m.h, PAL.fg);
    let yy = m.y + 2; const off = Math.floor((m.ih - CH) / 2) + 1;
    if (m.head) { g.rect(m.x + 1, yy - 1, m.w - 2, m.ih, PAL.deep); g.text(m.head, m.x + 6, yy + off, PAL.mid); yy += m.ih; }
    m.items.forEach((it, i) => {
      if (it.sep) { g.dash(m.x + 3, yy + 2, m.w - 6, PAL.dim); yy += 5; return; }
      const c = it.disabled ? PAL.dim : it.warn ? PAL.amber : PAL.fg;
      if (i === m.sel && !it.disabled) { g.rect(m.x + 1, yy, m.w - 2, m.ih, it.warn ? PAL.amber : PAL.fg); g.text(it.label, m.x + 6, yy + off, PAL.bg); }
      else g.text(it.label, m.x + 6, yy + off, c);
      yy += m.ih;
    });
  },

  // ---- render ----
  render(g, t) {
    const now = performance.now();
    for (const win of this.wins) if (win.ws === this.ws) this.drawWin(g, win, t, now);
    if (this.snap) { const r = this.snap.r; g.ctx.globalAlpha = 0.18; g.rect(r.x, r.y, r.w, r.h, PAL.fg); g.ctx.globalAlpha = 1; for (const [xx, yy, ww] of [[r.x, r.y, r.w], [r.x, r.y + r.h - 1, r.w]]) g.dash(xx, yy, ww, PAL.fg, 3, 3); for (let yy = r.y; yy < r.y + r.h; yy += 6) { g.rect(r.x, yy, 1, 3, PAL.fg); g.rect(r.x + r.w - 1, yy, 1, 3, PAL.fg); } }
    const d = DROP.win(); if (d && DROP.on) this.drawWin(g, d, t, now);
    this.ghosts = this.ghosts.filter(gh => this.drawGhost(g, gh, now));
  },
  drawWin(g, win, t, now) {
    const focused = win === this.focus;
    if (win.anim) {
      const an = win.anim, k = clamp((now - an.t0) / 150, 0, 1), e = 1 - (1 - k) * (1 - k);
      for (const q of ['x', 'y', 'w', 'h']) win[q] = Math.round(an.from[q] + (an.to[q] - an.from[q]) * e);
      if (k >= 1) { const hide = an.hide; win.anim = null; if (hide) { DROP.on = false; DROP.layout(); return; } this.clampWin(win); this.saveSession(); }
      win.invalidate();
    }
    win.ensureSurface();
    const phase = Math.floor(t / 530) % 2;
    if (focused && phase !== win.blinkPhase) { win.blinkPhase = phase; if (Input.active && Input.active.win === win) win.dirty = true; }
    if ((win.dirty || win.app.animated) && K.shouldRun(win.task)) {
      win.dirty = false;
      K.run(win.task, () => { win.g.clear(PAL.bg); win.app.draw(win.g, win.cw, win.ch, t); });
    }
    const open = clamp((now - win.openT) / 160, 0, 1);
    const hh = Math.max(UI.TH + 2, Math.round(win.h * (open < 1 ? 0.15 + 0.85 * open * open : 1)));
    const { x, y, w } = win, TH = UI.TH;
    const fc = focused ? PAL.fg : PAL.dim;
    g.rect(x, y, w, hh, PAL.bg);
    const ctx = g.ctx;
    if (!focused) ctx.globalAlpha = 0.5;
    ctx.drawImage(win.surface, 0, 0, win.cw, Math.min(win.ch, hh - TH - 2), x + 1, y + TH + 1, win.cw, Math.min(win.ch, hh - TH - 2));
    ctx.globalAlpha = 1;
    // title strip
    if (focused) g.rect(x + 1, y + 1, w - 2, TH - 1, PAL.deep);
    const ty = y + Math.floor((TH - CH) / 2) + 1;
    const iw = g.block(lpad(win.index, 2, '0'), x + 3, ty, fc, PAL.bg);
    const room = w - iw - TH * 2 - 14;
    g.text(win.title(), x + iw + 6, ty, focused ? PAL.fg : PAL.mid, room);
    // max + close boxes
    const bx = x + w - TH - 1;
    g.frame(bx, y + 2, TH - 2, TH - 3, fc); g.line(bx + 3, y + 5, bx + TH - 6, y + TH - 5, fc); g.line(bx + TH - 6, y + 5, bx + 3, y + TH - 5, fc);
    const mx = bx - TH - 1;
    g.frame(mx, y + 2, TH - 2, TH - 3, fc); g.frame(mx + 3, y + 5, TH - 8, TH - 9, fc);
    g.hline(x, y + TH, w, fc);
    g.frame(x, y, w, hh, fc);
    if (focused) g.ticks(x, y, w, hh, PAL.fg); else g.ticks(x, y, w, hh, PAL.deep);
    if (!win.maxed && open >= 1) { const gx = x + w - 2, gy = y + win.h - 2; for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) g.rect(gx - 2 - (i - j) * 2 - (UI.GRIP > 9 ? 2 : 0), gy - 2 - j * 2 - (UI.GRIP > 9 ? 2 : 0), 1, 1, fc); }
  },
  drawGhost(g, gh, now) {
    const age = now - gh.t0;
    if (gh.how === 'close') {
      const k = age / 220; if (k >= 1) return false;
      const h = Math.max(1, gh.h * (1 - k) * (1 - k)), w = k < 0.7 ? gh.w : gh.w * (1 - (k - 0.7) / 0.3);
      g.frame(gh.x + (gh.w - w) / 2, gh.y + (gh.h - h) / 2, Math.max(1, w), h, PAL.fg); return true;
    }
    const k = age / 900; if (k >= 1) return false;
    const h = Math.max(1, gh.h * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4)), yy = gh.y + (gh.h - h) / 2;
    g.rect(gh.x, yy, gh.w, h, PAL.bg);
    if (gh.surface && k < 0.25) { const c = g.ctx; c.globalAlpha = 0.6; for (let r = 0; r < gh.h - UI.TH; r += 3) c.drawImage(gh.surface, 0, r, gh.surface.width, 2, gh.x + 1 + (Math.random() - 0.5) * 30 * k * 4, gh.y + UI.TH + r, gh.surface.width, 2); c.globalAlpha = 1; }
    g.noise(gh.x, yy, gh.w, h, 0.25, PAL.mid); g.noise(gh.x, yy, gh.w, h, 0.05, PAL.fg);
    g.frame(gh.x, yy, gh.w, h, gh.how === 'crash' ? PAL.amber : PAL.dim);
    if (h > 14) g.block(gh.how === 'crash' ? 'SIGNAL LOST' : 'TERMINATED', gh.x + 4, yy + 4, gh.how === 'crash' ? PAL.amber : PAL.fg, PAL.bg);
    return true;
  },
  saveSession() {
    clearTimeout(this.sessionT);
    this.sessionT = setTimeout(() => {
      if (BOOT.phase !== 'up') return;
      try { this.writeSession(); } catch (e) {}
    }, 120);
  },
  writeSession() {
    const s = this.wins.map(w => { const r = w.anim ? w.anim.to : w.maxed && w.prev ? w.prev : w; return { app: w.name, args: w.app.saveArgs ? w.app.saveArgs() : {}, x: r.x, y: r.y, w: r.w, h: r.h, maxed: w.maxed, ws: w.ws, seq: w.seq, focus: w === this.focus }; });
    VFS.write('/sys/session.json', JSON.stringify(s));
    const auto = Object.keys(this.auto).filter(n => this.auto[n]).map(Number);
    VFS.write('/sys/workspace.json', JSON.stringify({ ws: this.ws, auto }));
  },
};

// ---- shell: desktop, icons, top and bottom strips, toasts ----
const SHELL = {
  task: null, icons: [], sel: null, pos: {}, fitems: [],
  builtins: [
    { id: 'files', label: 'FILES', icon: 'files' }, { id: 'waveform', label: 'WAVEFORM', icon: 'wave' },
    { id: 'wired', label: 'WIRED', icon: 'wired' }, { id: 'notes', label: 'NOTES', icon: 'notes' },
    { id: 'memory', label: 'MEMORY', icon: 'memory' }, { id: 'display', label: 'DISPLAY', icon: 'display' },
    { id: 'strudel', label: 'STRUDEL', icon: 'strudel' }, { id: 'keys', label: 'KEYS', icon: 'keys' },
    { id: 'steps', label: 'STEPS', icon: 'steps' }, { id: 'agent', label: 'AGENT', icon: 'agent' },
  ],
  loadIcons() {
    try { this.pos = VFS.exists('/sys/desktop.json') ? JSON.parse(VFS.read('/sys/desktop.json')) : {}; } catch (e) { this.pos = {}; }
    const icons = this.builtins.map(b => ({ ...b, open: () => SHELL.openBuiltin(b.id) }));
    for (const f of VFS.list('/apps')) {
      if (!f.path.endsWith('.app')) continue;
      try { const d = JSON.parse(f.data); icons.push({ id: 'app:' + f.path, label: (d.title || VFS.base(f.path)).toUpperCase().slice(0, 12), icon: 'app', app: f.path, open: () => WM.open('sketch', { app: f.path }) }); }
      catch (e) { K.log('shell', 'bad app file ' + f.path, 'warn'); }
    }
    this.icons = icons; this.layoutIcons();
  },
  layoutIcons() {
    const a = WM.work(); const cw = UI.narrow ? Math.floor((a.w - 4) / 4) : 58, chh = UI.narrow ? 40 : 38;
    const perCol = Math.max(1, Math.floor((a.h - 6) / chh));
    this.icons.forEach((ic, i) => {
      const p = this.pos[ic.id];
      if (p) { ic.x = clamp(p[0], 0, WM.W - cw); ic.y = clamp(p[1], a.y, a.y + a.h - chh); }
      else if (UI.narrow) { ic.x = 2 + (i % 4) * cw; ic.y = a.y + 4 + Math.floor(i / 4) * chh; }
      else { ic.x = 6 + Math.floor(i / perCol) * cw; ic.y = a.y + 6 + (i % perCol) * chh; }
      ic.w = cw; ic.h = chh - 4;
    });
  },
  openBuiltin(id) {
    if (id === 'waveform') return WM.open('waveform', { path: '/home/sketches/terrain.js' });
    if (id === 'notes') {
      const notes = VFS.list('/home/notes').filter(f => !f.dir).sort((a, b) => b.mtime - a.mtime);
      return WM.open('notes', { path: notes.length ? notes[0].path : SHELL.newNotePath() });
    }
    if (id === 'strudel') {
      const pats = VFS.isDir('/home/patterns') ? VFS.list('/home/patterns').filter(f => !f.dir && f.path.endsWith('.str')).sort((a, b) => b.mtime - a.mtime) : [];
      return WM.open('strudel', { path: pats.length ? pats[0].path : '/home/patterns/pulse.str' });
    }
    if (id === 'steps') {
      const grids = VFS.isDir('/home/patterns') ? VFS.list('/home/patterns').filter(f => !f.dir && SEQ.parse(f.data)).sort((a, b) => b.mtime - a.mtime) : [];
      return WM.open('steps', { path: grids.length ? grids[0].path : '/home/patterns/steps.str' });
    }
    return WM.open(id);
  },
  newNotePath() { const p = VFS.uniq('/home/notes', 'note', '.txt'); VFS.write(p, ''); return p; },
  newSketchPath() {
    const p = VFS.uniq('/home/sketches', 'sketch', '.js');
    VFS.write(p, `// new sketch\n// draw(ctx, t) runs every frame\n\nfunction draw(ctx, t) {\n  const w = ctx.canvas.width, h = ctx.canvas.height;\n  ctx.fillStyle = P.bg;\n  ctx.fillRect(0, 0, w, h);\n  ctx.fillStyle = P.data;\n  const r = 20 + Math.sin(t * 2) * 10;\n  ctx.fillRect(w / 2 - r, h / 2 - r, r * 2, r * 2);\n}\n`);
    return p;
  },
  iconAt(x, y) { for (let i = this.icons.length - 1; i >= 0; i--) { const ic = this.icons[i]; if (x >= ic.x && y >= ic.y && x < ic.x + ic.w && y < ic.y + ic.h) return ic; } return null; },
  iconDown(x, y, o) {
    const ic = this.iconAt(x, y); this.sel = ic;
    if (!ic) return;
    if (o.dbl) { K.cmd = 'OPEN ' + ic.label; ic.open(); return; }
    WM.op = { kind: 'icon', ic, dx: x - ic.x, dy: y - ic.y, moved: false, x0: x, y0: y };
  },
  iconDrag(op, x, y) { if (!op.moved && Math.abs(x - op.x0) + Math.abs(y - op.y0) < 5) return; op.moved = true; const a = WM.work(); op.ic.x = clamp(Math.round(x - op.dx), 0, WM.W - op.ic.w); op.ic.y = clamp(Math.round(y - op.dy), a.y, a.y + a.h - op.ic.h); },
  iconUp(op) { if (!op.moved) return; this.pos[op.ic.id] = [op.ic.x, op.ic.y]; VFS.write('/sys/desktop.json', JSON.stringify(this.pos)); },
  desktopKey(e) {
    if (e.key === 'Enter' && this.sel) { this.sel.open(); return true; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const i = this.icons.indexOf(this.sel); this.sel = this.icons[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, this.icons.length - 1)] || this.icons[0]; return true; }
    return false;
  },
  // the live eye behind the icons; off leaves a plain desktop and idles the presence task
  setEye(on) {
    K.settings.eye = !!on; K.saveSettings(); K.cmd = 'EYE ' + (on ? 'ON' : 'OFF');
    K.log('shell', 'desktop eye ' + (on ? 'on' : 'off'));
    for (const w of WM.wins) if (w.name === 'display') w.invalidate();
  },
  setTheme(name, quiet) {
    if (!THEMES[name]) return false;
    const map = applyTheme(name);
    Object.assign(SKETCH.P, PAL);
    // text that was kept as a color string follows the theme too
    const fix = c => map.get(c) || c;
    for (const w of WM.wins) {
      const a = w.app; if (!a) continue;
      if (Array.isArray(a.lines)) for (const l of a.lines) if (l && l.c) l.c = fix(l.c);
      if (a.ed && a.ed.color) a.ed.color = fix(a.ed.color);
      w.invalidate();
    }
    if (DAEMONS.presence) DAEMONS.presence.stale = true;
    if (CRT.p) { CRT.p.fillStyle = PAL.bg; CRT.p.fillRect(0, 0, CRT.W, CRT.H); }
    if (quiet) return true;
    K.settings.theme = name; K.saveSettings(); K.cmd = 'THEME ' + name.toUpperCase();
    K.log('shell', 'theme ' + name);
    return true;
  },
  desktopMenu(x, y) {
    const ic = this.iconAt(x, y);
    if (ic) {
      this.sel = ic;
      const items = [{ label: 'OPEN ' + ic.label, fn: () => ic.open() }];
      if (ic.app) {
        items.push({ label: 'EDIT SOURCE', fn: () => { const d = JSON.parse(VFS.read(ic.app)); WM.open('waveform', { path: d.sketch }); } });
        items.push({ label: 'UNINSTALL', warn: true, fn: () => { VFS.rm(ic.app); delete this.pos[ic.id]; K.log('shell', 'uninstalled ' + ic.label); this.loadIcons(); } });
      }
      return items;
    }
    return [
      { label: 'NEW NOTE', fn: () => WM.open('notes', { path: this.newNotePath() }) },
      { label: 'NEW SKETCH', fn: () => WM.open('waveform', { path: this.newSketchPath() }) },
      { sep: true },
      { label: 'FILES', fn: () => WM.open('files') }, { label: 'WIRED', fn: () => WM.open('wired') },
      { label: 'STRUDEL', fn: () => this.openBuiltin('strudel') }, { label: 'STEPS', fn: () => this.openBuiltin('steps') },
      { label: 'AGENT', fn: () => WM.open('agent') }, { label: 'KEYS', fn: () => WM.open('keys') },
      { label: 'MEMORY', fn: () => WM.open('memory') }, { label: 'DISPLAY', fn: () => WM.open('display') },
      { label: K.settings.eye ? 'HIDE EYE' : 'SHOW EYE', fn: () => this.setEye(!K.settings.eye) },
      { label: 'TIDY ICONS', fn: () => { this.pos = {}; VFS.write('/sys/desktop.json', '{}'); this.layoutIcons(); } },
      { sep: true },
      { label: 'REBOOT', warn: true, fn: () => BOOT.reboot() },
    ];
  },
  fkey(n) {
    const map = { 1: () => WM.open('files'), 2: () => this.openBuiltin('waveform'), 3: () => WM.open('wired'), 4: () => this.openBuiltin('notes'), 5: () => WM.open('memory'), 6: () => WM.open('display'), 8: () => this.openBuiltin('strudel'), 9: () => WM.open('keys'), 7: () => { K.settings.sound = !K.settings.sound; SND.start(); SND.apply(); K.saveSettings(); K.cmd = 'SOUND ' + (K.settings.sound ? 'ON' : 'OFF'); }, 10: () => BOOT.reboot(), 11: () => this.moreMenu() };
    if (!map[n]) return false; WM.closeMenu(); map[n](); return true;
  },
  // everything the SUPER keys do, for touch
  moreMenu() {
    const d = (name, arg) => () => DISPATCH[name].run(arg);
    const f = WM.focus, auto = WM.isAuto(WM.ws);
    WM.openMenu(WM.W, WM.H, [
      { label: 'STRUDEL', fn: () => this.openBuiltin('strudel') },
      { label: 'STEPS', fn: () => this.openBuiltin('steps') },
      { label: 'AGENT', fn: () => WM.open('agent') },
      { label: 'MEMORY', fn: () => WM.open('memory') },
      { label: 'DISPLAY', fn: () => WM.open('display') },
      { label: 'KEYS', fn: () => WM.open('keys') },
      { sep: true },
      { label: DROP.on ? 'HIDE DROP-DOWN WIRED' : 'DROP-DOWN WIRED', fn: () => DROP.toggle() },
      { label: 'NEXT WINDOW', fn: d('cyclenext'), disabled: WM.vis().length < 2 },
      { label: 'TILE THIS WORKSPACE', fn: d('tile') },
      { label: auto ? 'AUTO-TILE OFF' : 'AUTO-TILE ON', fn: d('autotile') },
      { label: 'CLOSE WINDOW', fn: d('killactive'), disabled: !f },
      { sep: true },
      { label: 'NEXT COLOR', fn: d('theme') },
      { label: K.settings.eye ? 'HIDE EYE' : 'SHOW EYE', fn: d('eye') },
      { label: 'INSTALL APP', fn: () => INSTALL.run() },
      { label: 'SCREENSAVER NOW', fn: d('saver') },
      { label: 'SAVE SCREENSHOT', fn: () => PICS.snap() },
      { label: 'REBOOT', warn: true, fn: () => BOOT.reboot() },
    ], 'MORE');
    // sit above the strip so MORE itself stays visible and a second tap closes the menu
    const m = WM.menu; if (m) m.y = Math.max(UI.TOP + 2, WM.H - UI.BOT - m.h - 1);
  },
  stripHit(x, y, run) {
    if (y <= UI.TOP) { const b = (this.wsBoxes || []).find(b => x >= b.x - 1 && x < b.x + b.w + 1); if (!b) return false; if (run) { SND.click(); WM.goWs(b.n); } return true; }
    if (y < WM.H - UI.BOT) return false;
    if (!run) return true;
    const it = this.fitems.find(f => x >= f.x && x < f.x + f.w); if (it) { SND.click(); this.fkey(it.n); }
    return true;
  },
  toastHit(x, y) { for (const t of K.toasts) if (t.box && x >= t.box.x && x < t.box.x + t.box.w && y >= t.box.y && y < t.box.y + t.box.h) { t.t0 = -1e9; return true; } return false; },

  drawDesktop(g, t) {
    g.clear(PAL.bg);
    const mt = DAEMONS.presence.task;
    if (!K.settings.eye) { /* plain desktop: the eye is switched off in DISPLAY */ }
    else if (mt && K.tasks.has(mt.pid)) K.run(mt, () => DAEMONS.presence.drawPresence(g, t));
    else DAEMONS.presence.drawAbsent(g, t);
    for (const ic of this.icons) {
      const sel = ic === this.sel, cx = ic.x + Math.floor(ic.w / 2);
      ICONS[ic.icon](g, cx - 7, ic.y + 3, sel ? PAL.fg : PAL.mid);
      const lab = ic.label.slice(0, Math.floor(ic.w / CW)); const lw = lab.length * CW;
      if (sel) g.block(lab, cx - lw / 2 - 1, ic.y + 21, PAL.fg, PAL.bg); else { g.rect(cx - lw / 2 - 1, ic.y + 20, lw + 2, CH, PAL.bg); g.text(lab, cx - lw / 2, ic.y + 21, PAL.fg); }
    }
  },
  drawStrips(g, t) {
    const W = WM.W, H = WM.H, top = UI.TOP;
    // top data strip
    g.rect(0, 0, W, top, PAL.bg); g.hline(0, top, W, PAL.dim);
    const y = Math.floor((top - CH) / 2) + 2;
    const f = WM.focus;
    const disk = VFS.backend === 'idb' ? 'IDB' : VFS.backend === 'ls' ? 'LOCAL' : 'VOLATILE';
    const vfsdAlive = DAEMONS.vfsd.task && K.tasks.has(DAEMONS.vfsd.task.pid);
    const unsynced = VFS.dirty.size > 0 && (!vfsdAlive || VFS.error);
    const status = f ? (f.app.status ? f.app.status() : 'READY') : 'DESKTOP';
    const right = [['TASKS', K.tasks.size], ['LOAD', Math.round(K.load() * 100) + '%'], ['FPS', Math.round(K.fps)], ['DISK', unsynced ? 'UNSYNCED' : disk]];
    let rx = W - 4 - fmtTime().length * CW - 2;
    g.block(fmtTime(), rx, y, PAL.fg, PAL.bg);
    let wx = 3; this.wsBoxes = [];
    for (let n = 1; n <= WM.WS_N; n++) {
      const cur = n === WM.ws, used = WM.wins.some(w => w.ws === n), bw = CW + 4;
      if (cur) g.rect(wx, 1, bw, top - 2, PAL.fg); else g.frame(wx, 1, bw, top - 2, used ? PAL.mid : PAL.deep);
      g.text(String(n), wx + 2, y, cur ? PAL.bg : used ? PAL.fg : PAL.dim);
      if (WM.auto[n]) g.rect(wx + 1, top - 3, bw - 2, 1, cur ? PAL.bg : PAL.data); // auto-tiled
      this.wsBoxes.push({ n, x: wx, w: bw }); wx += bw + 2;
    }
    wx += 4;
    if (UI.narrow) {
      const fps = 'FPS ' + Math.round(K.fps); rx -= fps.length * CW + 6; g.text(fps, rx, y, PAL.mid);
      let x = wx; x += g.block(f ? lpad(f.index, 2, '0') : '--', x, y) + 4;
      g.text((f ? f.app.title : 'DESKTOP').toUpperCase(), x, y, PAL.fg, rx - x - 6);
      if (unsynced) g.block('UNSYNCED', rx - 54, y, PAL.amber, PAL.bg);
      return this.drawFStrip(g, t);
    }
    for (let i = right.length - 1; i >= 0; i--) {
      const [k, v] = right[i]; const w = (k.length + String(v).length) * CW + 7; rx -= w + 6;
      const warn = k === 'DISK' && (unsynced || disk === 'VOLATILE');
      g.text(k, rx, y, PAL.mid); g.block(v, rx + k.length * CW + 3, y, warn ? PAL.amber : PAL.fg, PAL.bg);
    }
    let x = wx;
    const fields = [['INDEX', f ? lpad(f.index, 2, '0') : '--'], ['COMMAND', K.cmd.slice(0, 22)], ['VOICE', f ? f.app.title.toUpperCase() : 'NONE'], ['STATUS', String(status).slice(0, 16)]];
    for (const [k, v] of fields) {
      const w = (k.length + String(v).length) * CW + 9;
      if (x + w > rx - 8) break;
      const warn = k === 'STATUS' && /ERR|FAIL|DELETED/.test(v);
      g.text(k, x, y, PAL.mid); g.block(v, x + k.length * CW + 3, y, warn ? PAL.amber : PAL.fg, PAL.bg); x += w + 6;
    }
    this.drawFStrip(g, t);
  },
  drawFStrip(g, t) {
    const W = WM.W, H = WM.H, bh = UI.BOT, y0 = H - bh;
    g.rect(0, y0, W, bh, PAL.bg); g.hline(0, y0, W, PAL.dim);
    // a phone has no F keys or SUPER, so its strip keeps the four main apps and a MORE menu for the rest
    const items = UI.narrow ? [[1, 'FILES'], [2, 'CODE'], [3, 'WIRED'], [4, 'NOTES'], [7, 'SND ' + (K.settings.sound ? 'ON' : 'OFF')], [11, 'MORE']]
      : [[1, 'FILES'], [2, 'CODE'], [3, 'WIRED'], [4, 'NOTES'], [5, 'MEMORY'], [6, 'DISPLAY'], [7, 'SND ' + (K.settings.sound ? 'ON' : 'OFF')], [8, 'STRUDEL'], [9, 'KEYS'], [10, 'REBOOT']];
    this.fitems = [];
    const ty = y0 + Math.floor((bh - CH) / 2) + 2;
    if (UI.narrow) {
      const cw = W / items.length;
      items.forEach(([n, lab], i) => {
        const x = Math.round(i * cw), w = Math.round((i + 1) * cw) - x;
        const short = lab.replace('SND ON', 'SND').replace('SND OFF', 'MUTE');
        if (i) g.vline(x, y0 + 3, bh - 6, PAL.dim);
        g.text(short, x + Math.round((w - short.length * CW) / 2), ty, n === 7 && !K.settings.sound ? PAL.dim : PAL.fg);
        this.fitems.push({ n, x, w });
      });
      return;
    }
    let x = 4;
    for (const [n, lab] of items) {
      const k = 'F' + n, w = (k.length + lab.length) * CW + 12;
      if (x + w > W - 4) break;
      g.frame(x, y0 + 2, w, bh - 3, PAL.dim);
      g.text(k, x + 3, ty, PAL.mid); g.text(lab, x + 3 + (k.length + 1) * CW, ty, n === 7 && !K.settings.sound ? PAL.dim : n === 10 ? PAL.amber : PAL.fg);
      this.fitems.push({ n, x, w }); x += w + 3;
    }
    const bootStr = 'UP ' + Math.floor((performance.now() - K.bootAt) / 1000) + 'S';
    if (x + bootStr.length * CW + 8 < W) g.text(bootStr, W - 4 - bootStr.length * CW, ty, PAL.dim);
  },
  drawToasts(g) {
    const now = performance.now(); K.toasts = K.toasts.filter(t => now - t.t0 < 6000);
    const w = Math.min(UI.narrow ? WM.W - 8 : 240, WM.W - 8); let y = UI.TOP + 6;
    const x = WM.W - w - 4;
    for (const t of K.toasts) {
      const cols = Math.floor((w - 8) / CW); const words = (`[${t.from.toUpperCase()}] ` + t.text); const lines = [];
      let line = '';
      for (let wd of words.split(' ')) {
        while (wd.length > cols) { if (line) { lines.push(line); line = ''; } lines.push(wd.slice(0, cols)); wd = wd.slice(cols); }
        if (line && line.length + 1 + wd.length > cols) { lines.push(line); line = wd; } else line = line ? line + ' ' + wd : wd;
      }
      if (line) lines.push(line);
      if (lines.length > 4) { lines.length = 4; lines[3] = lines[3].slice(0, cols - 3) + '...'; }
      const h = lines.length * CH + 6; const age = now - t.t0; const a = age > 5400 ? 1 - (age - 5400) / 600 : 1;
      g.ctx.globalAlpha = clamp(a, 0, 1);
      const c = t.level === 'warn' ? PAL.amber : PAL.fg;
      g.rect(x, y, w, h, PAL.bg); g.frame(x, y, w, h, c); g.ticks(x, y, w, h, c, 2);
      lines.forEach((l, i) => g.text(l, x + 4, y + 4 + i * CH, i === 0 ? c : PAL.fg));
      g.ctx.globalAlpha = 1; t.box = { x, y, w, h }; y += h + 4;
    }
  },
};
