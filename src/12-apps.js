// ---- confirm helper: a small menu asking before something is removed ----
function confirmMenu(win, what, fn) {
  const o = win.contentOrigin();
  WM.openMenu(o.x + 10, o.y + 10, [{ label: 'DELETE ' + what.toUpperCase().slice(0, 18), warn: true, fn }, { label: 'KEEP IT', fn: () => {} }], 'ARE YOU SURE');
}

// ---- NOTES: plain text, saves as you type ----
class Notes {
  constructor(a) { this.title = 'NOTES'; this.w = 340; this.h = 260; this.minW = 150; this.minH = 80; this.path = a.path || SHELL.newNotePath(); this.hits = []; this.savedAt = 0; this.state = 'ON DISK'; this.chk = 0; }
  init(win) {
    this.win = win;
    let v = ''; try { v = VFS.exists(this.path) ? VFS.read(this.path) : ''; } catch (e) { this.state = 'UNREADABLE'; }
    this.mtime = (VFS.stat(this.path) || {}).mtime || 0;
    this.ed = new TextEdit({ value: v, wrap: true, win, onChange: (val, save) => {
      if (save) { VFS.sync(); return; }
      try { VFS.write(this.path, val); this.mtime = VFS.stat(this.path).mtime; this.savedAt = Date.now(); this.state = 'SAVED'; } catch (e) { this.state = 'NOT SAVED: ' + e.message; }
    } });
  }
  sub() { return VFS.base(this.path); }
  saveArgs() { return { path: this.path }; }
  status() { return this.state; }
  close() { if (Input.active === this.ed) Input.blurEditor(); }
  tick() {
    if (++this.chk % 20) return;
    const s = VFS.stat(this.path);
    if (!s) { if (this.state !== 'NOT ON DISK') { this.state = 'NOT ON DISK'; this.win.invalidate(); } return; }
    if (s.mtime !== this.mtime && s.data !== this.ed.value) { this.mtime = s.mtime; this.ed.setValue(s.data); this.state = 'CHANGED ON DISK'; this.win.invalidate(); }
  }
  draw(g, w, h, t) {
    this.hits = [];
    let x = 2;
    x += btn(this, g, 'NEW', x, 1, () => WM.open('notes', { path: SHELL.newNotePath() })) + 3;
    x += btn(this, g, 'ALL', x, 1, () => WM.open('files', { path: VFS.parent(this.path) })) + 3;
    const dirty = VFS.dirty.has(this.path);
    const st = this.state === 'SAVED' ? (dirty ? 'WRITING' : 'SAVED ' + fmtTime(new Date(this.savedAt))) : this.state;
    const warn = /NOT|UNREAD/.test(st);
    if (x + st.length * CW + 8 < w) g.text(st, w - st.length * CW - 4, 2, warn ? PAL.amber : PAL.dim);
    g.hline(0, CH + 3, w, PAL.deep);
    this.ed.setRect(3, CH + 5, w - 5, h - CH - 7);
    this.ed.render(g, t);
    if (!this.ed.value && !this.ed.focused) g.text('type here', 3 + (this.ed.gw || 0), CH + 6, PAL.dim);
  }
  event(e) {
    if (hitBtn(this, e)) return true;
    if (e.type === 'wheel') { this.ed.scroll(e.dy * 3); return true; }
    if (e.type === 'key') { this.ed.focus(); if (e.key.length === 1 && !e.ctrl) Input.insertText(e.key); return true; }
    if (e.y > CH + 3 || this.ed.dragging) return this.ed.pointer(e.type, e.x, Math.max(e.y, CH + 5), e);
    return false;
  }
  menu() {
    return [
      { label: 'NEW NOTE', fn: () => WM.open('notes', { path: SHELL.newNotePath() }) },
      { label: 'SELECT ALL', fn: () => { this.ed.focus(); this.ed.s = 0; this.ed.e = this.ed.value.length; Input.setSel(this.ed, 0, this.ed.e); } },
      { label: 'DELETE NOTE', warn: true, fn: () => confirmMenu(this.win, VFS.base(this.path), () => { try { VFS.rm(this.path); } catch (e) {} K.notify('notes', VFS.base(this.path) + ' deleted'); WM.close(this.win); }) },
    ];
  }
}
APPS.notes = { create: a => new Notes(a), budget: 3 };

// ---- FILES ----
const KIND = p => p.dir ? 'DIR' : DISK.audio(p) ? 'SND' : PICS.is(p) ? 'IMG' : DISK.binary(p) ? 'BIN' : p.path.endsWith('.js') ? 'JS' : p.path.endsWith('.app') ? 'APP' : p.path.endsWith('.str') ? 'STR' : p.path.endsWith('.json') ? 'CFG' : 'TXT';
class Files {
  constructor(a) { this.title = 'FILES'; this.w = 420; this.h = 260; this.minW = 170; this.minH = 90; this.dir = a.path && VFS.isDir(a.path) ? a.path : '/home'; this.sel = null; this.top = 0; this.hits = []; this.chk = 0; this.sig = ''; }
  init(win) { this.win = win; }
  sub() { return this.dir; }
  saveArgs() { return { path: this.dir }; }
  get rowH() { return Input.coarse ? CH + 6 : CH + 2; }
  items() { return VFS.list(this.dir); }
  cd(p) { if (!VFS.isDir(p)) return; this.dir = p; this.sel = null; this.top = 0; this.win.invalidate(); WM.saveSession(); }
  open(f) {
    if (!f) return;
    if (f.dir) return this.cd(f.path);
    try { openPath(f.path); } catch (e) { K.notify('files', e.message, 'warn'); }
  }
  tick() {
    if (++this.chk % 15) return;
    let sig = this.dir; for (const f of this.items()) sig += f.path + f.mtime;
    if (sig !== this.sig) { this.sig = sig; if (!VFS.isDir(this.dir)) this.dir = '/home'; this.win.invalidate(); }
  }
  geo(w, h) { const top = CH + 6, preview = w >= 380 ? Math.floor(w * 0.38) : 0; return { top, listW: w - preview, preview, rows: Math.max(1, Math.floor((h - top - CH - 3) / this.rowH)), foot: h - CH - 1 }; }
  draw(g, w, h, t) {
    this.hits = [];
    const G = this.geo(w, h), list = this.items(), rh = this.rowH;
    let x = 2;
    x += btn(this, g, 'UP', x, 2, () => this.cd(VFS.parent(this.dir)), { disabled: this.dir === '/' }) + 3;
    x += btn(this, g, 'HOME', x, 2, () => this.cd('/home')) + 4;
    let rx = w - 2;
    if (w >= 300) { rx -= 'IMPORT'.length * CW + 6; btn(this, g, 'IMPORT', rx, 2, () => DISK.pick()); rx -= 'EXPORT'.length * CW + 6 + 3; btn(this, g, 'EXPORT', rx, 2, () => DISK.export()); rx -= 4; }
    else { rx -= 'DISK'.length * CW + 6; const bx = rx; btn(this, g, 'DISK', rx, 2, () => WM.openMenu(this.win.x + bx, this.win.y + 30, [{ label: 'EXPORT DISK', fn: () => DISK.export() }, { label: 'COPY DISK', fn: () => DISK.copy() }, { label: 'IMPORT DISK', fn: () => DISK.pick() }], 'DISK')); rx -= 4; }
    g.text(this.dir, x, 3, PAL.fg, rx - x - 4);
    g.hline(0, G.top - 2, w, PAL.deep);
    this.top = clamp(this.top, 0, Math.max(0, list.length - G.rows));
    const wide = G.listW > 260;
    for (let r = 0; r < G.rows; r++) {
      const f = list[this.top + r]; if (!f) break;
      const y = G.top + r * rh, ty = y + Math.floor((rh - CH) / 2) + 1, on = this.sel === f.path;
      if (on) g.frame(1, y, G.listW - 3, rh, PAL.amber);
      const k = KIND(f);
      g.block(pad(k, 3), 4, ty, f.dir ? PAL.data : k === 'APP' ? PAL.fg : PAL.dim, PAL.bg);
      const nameW = G.listW - 30 - (wide ? 110 : 48);
      g.text(VFS.base(f.path) + (f.dir ? '/' : ''), 26, ty, on ? PAL.amber : f.dir ? PAL.data : PAL.fg, nameW);
      const size = f.dir ? VFS.list(f.path).length + ' IT' : fmtBytes(DISK.rawBytes(f));
      g.text(lpad(size, 7), G.listW - (wide ? 110 : 48), ty, PAL.mid);
      if (wide) g.text(fmtDate(f.mtime), G.listW - 64, ty, PAL.dim);
    }
    if (!list.length) g.text('(empty)', 26, G.top + 2, PAL.dim);
    if (list.length > G.rows) { const th = Math.max(6, (G.rows * rh) * G.rows / list.length), ty = G.top + (G.rows * rh - th) * this.top / Math.max(1, list.length - G.rows); g.vline(G.listW - 2, G.top, G.rows * rh, PAL.deep); g.rect(G.listW - 3, ty, 2, th, PAL.dim); }
    // preview
    if (G.preview) {
      const px = G.listW + 2, pw = G.preview - 4;
      g.vline(G.listW, G.top - 2, h - G.top, PAL.deep);
      const f = this.sel && VFS.stat(this.sel);
      if (f && !f.dir) {
        g.text(VFS.base(f.path).toUpperCase(), px, G.top, PAL.fg, pw);
        g.text(`${fmtBytes(DISK.rawBytes(f))} / ${fmtDate(f.mtime)}`, px, G.top + CH, PAL.dim, pw);
        if (DISK.binary(f)) {
          g.text(DISK.mime(f).toUpperCase(), px, G.top + CH * 3, PAL.mid, pw);
          if (DISK.audio(f)) {
            const inDir = f.path.startsWith(SAMPLE_DIR + '/');
            g.text(inDir ? 'IN STRUDEL:' : 'MOVE TO ' + SAMPLE_DIR, px, G.top + CH * 5, PAL.dim, pw);
            if (inDir) g.text(`s("${SAMPLES.nameOf(f.path)}")`, px, G.top + CH * 6, PAL.data, pw);
            g.text('DOUBLE CLICK TO HEAR', px, G.top + CH * 8, PAL.dim, pw);
          } else if (PICS.is(f)) g.text('DOUBLE CLICK TO VIEW', px, G.top + CH * 5, PAL.dim, pw);
        } else {
        const lines = f.data.split('\n'), max = Math.floor((G.foot - G.top - CH * 3) / CH);
        for (let i = 0; i < Math.min(max, lines.length); i++) g.text(lines[i], px, G.top + CH * 3 + i * CH, f.path.endsWith('.js') ? PAL.data : PAL.mid, pw);
        }
      } else if (f && f.dir) g.text(VFS.list(f.path).length + ' ITEMS', px, G.top, PAL.dim);
      else g.text('SELECT A FILE', px, G.top, PAL.dim);
    }
    g.hline(0, G.foot - 2, w, PAL.deep);
    g.text(`${list.length} ITEMS  DISK ${fmtBytes(VFS.bytes())} ${VFS.backend === 'idb' ? 'INDEXEDDB' : VFS.backend === 'ls' ? 'LOCAL' : 'VOLATILE'}`, 3, G.foot, VFS.backend === 'mem' ? PAL.amber : PAL.dim, w - 6);
  }
  rowAt(x, y) { const G = this.geo(this.win.cw, this.win.ch); if (y < G.top || x > G.listW) return null; const i = this.top + Math.floor((y - G.top) / this.rowH); return this.items()[i] || null; }
  event(e) {
    if (hitBtn(this, e)) return true;
    const G = this.geo(this.win.cw, this.win.ch);
    if (e.type === 'wheel') { this.top += e.dy * 2; this.win.invalidate(); return true; }
    if (e.type === 'down') {
      const f = this.rowAt(e.x, e.y); this.drag = { y: e.y, top: this.top, moved: false };
      this.sel = f ? f.path : null; this.win.invalidate();
      if (f && e.dbl) { this.drag = null; this.open(f); }
      return true;
    }
    if (e.type === 'drag' && this.drag) { const d = Math.round((this.drag.y - e.y) / this.rowH); if (Math.abs(e.y - this.drag.y) > 6) this.drag.moved = true; if (this.drag.moved) { this.top = this.drag.top + d; this.win.invalidate(); } return true; }
    if (e.type === 'up' || e.type === 'cancel') { this.drag = null; return true; }
    if (e.type === 'key') {
      const list = this.items(); let i = list.findIndex(f => f.path === this.sel);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { i = clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, list.length - 1); this.sel = list[i] && list[i].path; if (i < this.top) this.top = i; if (i >= this.top + G.rows) this.top = i - G.rows + 1; this.win.invalidate(); return true; }
      if (e.key === 'Enter') { this.open(list[i]); return true; }
      if (e.key === 'Backspace') { this.cd(VFS.parent(this.dir)); return true; }
      if (e.key === 'Delete' && list[i]) { this.del(list[i]); return true; }
    }
    return false;
  }
  del(f) { confirmMenu(this.win, VFS.base(f.path), () => { try { VFS.rm(f.path, true); if (f.path.startsWith('/apps/')) SHELL.loadIcons(); K.log('files', 'removed ' + f.path); } catch (e) { K.notify('files', e.message, 'warn'); } this.sel = null; this.win.invalidate(); }); }
  menu(lx, ly) {
    const f = this.rowAt(lx, ly);
    const here = [
      { label: 'NEW NOTE HERE', fn: () => { const p = VFS.uniq(this.dir, 'note', '.txt'); VFS.write(p, ''); WM.open('notes', { path: p }); } },
      { label: 'NEW SKETCH HERE', fn: () => { const p = VFS.uniq(this.dir, 'sketch', '.js'); VFS.write(p, VFS.read(SHELL.newSketchPath())); WM.open('waveform', { path: p }); } },
      { label: 'NEW FOLDER', fn: () => { const p = VFS.uniq(this.dir, 'folder', ''); VFS.mkdir(p); this.sel = p; this.win.invalidate(); } },
      { sep: true },
      { label: 'EXPORT DISK', fn: () => DISK.export() },
      { label: 'COPY DISK', fn: () => DISK.copy() },
      { label: 'IMPORT DISK', fn: () => DISK.pick() },
    ];
    if (!f) return here;
    this.sel = f.path; this.win.invalidate();
    const items = [{ label: 'OPEN', fn: () => this.open(f) }];
    if (!f.dir && f.path.endsWith('.js')) items.push({ label: 'INSTALL TO DESKTOP', fn: () => SKETCH.install(f.path) });
    if (!f.dir && !f.path.endsWith('.txt') && !DISK.binary(f)) items.push({ label: 'OPEN AS TEXT', fn: () => WM.open('notes', { path: f.path }) });
    if (!f.dir) items.push({ label: 'DUPLICATE', fn: () => { const b = VFS.base(f.path), dot = b.lastIndexOf('.'); const p = VFS.uniq(this.dir, (dot > 0 ? b.slice(0, dot) : b) + '-copy', dot > 0 ? b.slice(dot) : ''); VFS.write(p, f.data); this.sel = p; } });
    items.push({ label: 'DELETE', warn: true, fn: () => this.del(f) });
    return items.concat([{ sep: true }], here);
  }
}
APPS.files = { create: a => new Files(a), budget: 3 };

// ---- MEMORY: what the machine is doing, from the scheduler's own numbers ----
class Memory {
  constructor() { this.title = 'MEMORY'; this.w = 440; this.h = 320; this.minW = 180; this.minH = 120; this.animated = true; this.hits = []; }
  init(win) { this.win = win; }
  sub() { return K.tasks.size + ' TASKS'; }
  draw(g, w, h, t) {
    this.hits = [];
    const narrow = w < 300;
    // header
    const fr = K.frameHist[(K.histI + K.frameHist.length - 1) % K.frameHist.length];
    let x = 3;
    x += g.field('FRAME', fr.toFixed(1) + 'MS', x, 2) + 6;
    x += g.field('FPS', String(Math.round(K.fps)), x, 2) + 6;
    if (!narrow) x += g.field('LOAD', Math.round(K.load() * 100) + '%', x, 2) + 6;
    const hp = K.heap();
    if (w > 380) g.field(hp ? 'HEAP' : 'DISK', fmtBytes(hp || VFS.bytes()), x, 2);
    // frame time trace, cyan, with the 60 Hz budget in amber
    const gy = CH + 6, gh = Math.max(24, Math.floor(h * 0.26)), gw = w - 6, n = K.frameHist.length, scale = gh / 40;
    g.frame(3, gy, gw, gh, PAL.deep);
    const by = gy + gh - Math.round(K.FRAME_BUDGET * scale);
    g.dash(4, by, gw - 2, PAL.amber);
    g.text('16.7', gw - 24, by - CH + 1, PAL.amber);
    const ctx = g.ctx; ctx.strokeStyle = PAL.data; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const v = K.frameHist[(K.histI + i) % n], px = 4 + i * (gw - 2) / (n - 1), py = gy + gh - 1 - Math.min(gh - 2, v * scale);
      if (i === 0) ctx.moveTo(px, py + 0.5); else ctx.lineTo(px, py + 0.5);
    }
    ctx.stroke();
    // task table
    let y = gy + gh + 4;
    g.text(narrow ? 'PID NAME      AVG' : 'PID NAME       STATE  BUDGET          AVG   LAST', 3, y, PAL.mid); y += CH;
    const rh = Input.coarse ? CH + 4 : CH;
    for (const tk of K.tasks.values()) {
      if (y + rh > h - (narrow ? 2 : CH * 3)) break;
      const c = tk.state === 'THROT' ? PAL.amber : tk === (WM.focus && WM.focus.task) ? PAL.fg : PAL.mid;
      const ty = y + Math.floor((rh - CH) / 2);
      g.text(lpad(tk.pid, 3) + ' ' + pad(tk.name, narrow ? 9 : 10), 3, ty, c);
      let cx = 3 + (narrow ? 14 : 15) * CW;
      if (!narrow) {
        g.text(pad(tk.state, 5), cx, ty, tk.state === 'RUN' ? PAL.dim : PAL.amber); cx += 6 * CW + 2;
        const bw = 60, f = clamp(tk.avg / tk.budget, 0, 2);
        g.frame(cx, ty, bw, CH - 2, PAL.deep);
        g.rect(cx + 1, ty + 1, Math.round(Math.min(1, f) * (bw - 2)), CH - 4, f > 1 ? PAL.amber : PAL.dim);
        g.vline(cx + bw - 1, ty - 1, CH, PAL.mid);
        g.text(tk.budget.toFixed(0), cx + bw + 2, ty, PAL.dim); cx += bw + 16;
      }
      g.text(lpad(tk.avg.toFixed(2), 6), cx, ty, c); cx += 7 * CW;
      if (!narrow) { g.text(lpad(tk.last.toFixed(2), 6), cx, ty, PAL.dim); cx += 7 * CW; }
      if (tk.critical) g.text('CRIT', w - 30, ty, PAL.dim);
      else btn(this, g, 'KILL', w - 32, y, () => { const r = K.kill(tk.pid, 'killed'); K.cmd = 'KILL ' + tk.pid; if (!r.ok) K.notify('memory', r.msg, 'warn'); }, { warn: true });
      y += rh;
    }
    // klog tail
    if (!narrow) {
      g.hline(3, h - CH * 3 - 3, w - 6, PAL.deep);
      const tail = K.klog.slice(-3);
      tail.forEach((l, i) => g.text(`${fmtTime(new Date(l.t))} ${l.src}: ${l.msg}`, 3, h - CH * 3 + i * CH, l.level === 'warn' ? PAL.amber : PAL.dim, w - 6));
    }
  }
  event(e) { return hitBtn(this, e); }
  menu() { return [{ label: 'OPEN WIRED', fn: () => WM.open('wired') }, { label: 'KERNEL LOG', fn: () => { const p = '/var/log/klog'; VFS.write(p, K.klog.map(l => `${fmtTime(new Date(l.t))} ${l.src}: ${l.msg}`).join('\n')); WM.open('notes', { path: p }); } }]; }
}
APPS.memory = { create: () => new Memory(), budget: 3, single: true };

// ---- DISPLAY: the CRT toggles, all real ----
const DISPLAY_ROWS = [
  ['eye', 'the live eye on the desktop'], ['scanlines', 'horizontal scan lines'], ['bloom', 'glow around bright phosphor'], ['persistence', 'trails when things move'],
  ['vignette', 'darker corners'], ['roll', 'a slow refresh roll, now and then'], ['curvature', 'curved glass, costs more'],
  ['flicker', 'brightness flicker'], ['sound', 'hum, clicks and blips'],
];
class Display {
  constructor() { this.title = 'DISPLAY'; this.w = 300; this.h = 300; this.minW = 170; this.minH = 120; this.hits = []; }
  init(win) { this.win = win; }
  sub() { return CRT.W + 'X' + CRT.H; }
  draw(g, w, h) {
    this.hits = [];
    const rh = Input.coarse ? CH + 8 : CH + 4;
    let y = 3;
    for (const [k, d] of DISPLAY_ROWS) {
      const on = K.settings[k];
      btn(this, g, on ? 'ON ' : 'OFF', 3, y, () => { K.settings[k] = !K.settings[k]; K.saveSettings(); if (k === 'sound') { SND.start(); SND.apply(); } if (k === 'eye') SHELL.setEye(K.settings.eye); K.cmd = k.toUpperCase() + ' ' + (K.settings[k] ? 'ON' : 'OFF'); }, { on });
      g.text(k.toUpperCase(), 30, y + 1, on ? PAL.fg : PAL.dim);
      if (w > 230) g.text(d, 30 + 12 * CW, y + 1, PAL.dim, w - 34 - 12 * CW);
      y += rh;
    }
    // phosphor color
    let tx = 3;
    for (const n of Object.keys(THEMES)) {
      const lab = n.toUpperCase(); if (tx + lab.length * CW + 6 > w - 3) break;
      tx += btn(this, g, lab, tx, y, () => SHELL.setTheme(n), { on: K.settings.theme === n }) + 3;
    }
    y += rh;
    // screensaver: off, or after this many idle minutes
    const sv = K.settings.saver | 0;
    btn(this, g, sv ? pad(sv + 'M', 3) : 'OFF', 3, y, () => { const o = [0, 1, 5, 10, 30]; K.settings.saver = o[(o.indexOf(sv) + 1) % o.length]; K.saveSettings(); K.cmd = 'SAVER ' + (K.settings.saver ? K.settings.saver + ' MIN' : 'OFF'); }, { on: sv > 0 });
    g.text('SAVER', 30, y + 1, sv ? PAL.fg : PAL.dim);
    if (w > 230) g.text(sv ? 'eye fills the screen after ' + sv + ' idle min' : 'never', 30 + 12 * CW, y + 1, PAL.dim, w - 34 - 12 * CW);
    y += rh;
    // the touch key row above the phone keyboard
    const kr = K.settings.keyrow || 'bottom';
    btn(this, g, kr === 'off' ? 'OFF' : kr === 'top' ? 'TOP' : 'BOT', 3, y, () => { const o = ['bottom', 'top', 'off']; K.settings.keyrow = o[(o.indexOf(kr) + 1) % o.length]; K.saveSettings(); K.cmd = 'KEY ROW ' + K.settings.keyrow.toUpperCase(); }, { on: kr !== 'off' });
    g.text('KEY ROW', 30, y + 1, kr !== 'off' ? PAL.fg : PAL.dim);
    if (w > 230) g.text(kr === 'off' ? 'never' : 'extra keys over the phone keyboard, ' + (kr === 'top' ? 'at the top' : 'at the bottom'), 30 + 12 * CW, y + 1, PAL.dim, w - 34 - 12 * CW);
    y += rh + 4;
    let x = 3;
    x += btn(this, g, 'DEGAUSS', x, y, () => CRT.degauss()) + 4;
    x += btn(this, g, 'DEFAULTS', x, y, () => { K.settings = { ...DEFAULT_SETTINGS }; K.saveSettings(); SND.apply(); SHELL.setTheme(K.settings.theme, true); }) + 4;
    if (w > 220) x += btn(this, g, 'SAVER NOW', x, y, () => SAVER.start()) + 4;
    if (y + CH * 2 + 4 < h) g.text(`${CRT.cssW}X${CRT.cssH} CSS  ${CRT.W}X${CRT.H} LOGICAL  DPR ${CRT.dpr}`, 3, y + CH + 6, PAL.dim, w - 6);
  }
  event(e) { return hitBtn(this, e); }
}
APPS.display = { create: () => new Display(), budget: 2, single: true };
