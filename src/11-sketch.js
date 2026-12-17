// ---- live sketches: compile, trial, hot reload, last good keeps running ----
// loop guard: sketches can't run a loop for more than LOOP.MS in one call
const LOOP = {
  MS: 250, n: 0, until: 0,
  arm() { this.n = 0; this.until = performance.now() + this.MS; },
  g: () => { if ((++LOOP.n & 4095) === 0 && performance.now() > LOOP.until) { const e = new Error('a loop ran longer than ' + LOOP.MS + ' ms, so it was stopped'); e.kind = 'Stopped'; throw e; } return true; },
};
const SKETCH = {
  seq: 0,
  P: { ...PAL }, // kept in step with the theme
  // turn source into {draw, setup}; throws an Error with .line (1-based, in the user's file)
  compile(src) {
    // A is the sound, in an outer scope so a sketch can still declare its own A
    const body = 'const A = __navi_A; return (function () {' + this.guardLoops(src) + '\n;return { draw: typeof draw === "function" ? draw : null, setup: typeof setup === "function" ? setup : null }; })();';
    let make;
    try { make = new Function('P', '__navi_g', '__navi_A', body); }
    catch (e) {
      if (e instanceof SyntaxError) { const err = new Error(e.message); err.line = this.syntaxLine(src, e.message); err.kind = 'SyntaxError'; throw err; }
      if (this.noEval !== false) { this.noEval = true; make = this.inject(src); } else throw e;
    }
    LOOP.arm(); const mod = make(this.P, LOOP.g, AUDIO.A);
    if (!mod || !mod.draw) { const err = new Error('no draw(ctx, t) function'); err.line = -1; throw err; }
    // every call gets a fresh 250 ms allowance, so a runaway loop throws instead of freezing the page
    const draw = mod.draw, setup = mod.setup;
    return { draw: (c, t) => { LOOP.arm(); AUDIO.update(); return draw(c, t); }, setup: setup ? c => { LOOP.arm(); return setup(c); } : null };
  },
  // add a guard to the condition of every for and while loop, without changing line numbers
  guardLoops(src) {
    try {
      const n = src.length; let out = '', i = 0, prev = '';
      const regexAfter = /[(,=:[!&|?{};+\-*%<>~^]|^$/;
      const skip = j => { // j at a string, comment or regex start; returns index after it, or -1 if it isn't one
        const c = src[j], d = src[j + 1];
        if (c === '/' && d === '/') { const e = src.indexOf('\n', j); return e < 0 ? n : e; }
        if (c === '/' && d === '*') { const e = src.indexOf('*/', j + 2); return e < 0 ? n : e + 2; }
        if (c === '"' || c === "'" || c === '`') { let k = j + 1; while (k < n && src[k] !== c) { if (src[k] === '\\') k++; k++; } return k + 1; }
        if (c === '/' && (regexAfter.test(prev) || /\b(return|typeof|case)$/.test(out.trimEnd()))) {
          let k = j + 1, cls = false; while (k < n && (cls || src[k] !== '/') && src[k] !== '\n') { if (src[k] === '\\') k++; else if (src[k] === '[') cls = true; else if (src[k] === ']') cls = false; k++; }
          if (src[k] !== '/') return -1; k++; while (/[a-z]/i.test(src[k] || '')) k++; return k;
        }
        return -1;
      };
      const close = j => { // j at '('; index of the matching ')', or -1
        let depth = 0;
        for (let k = j; k < n; k++) { const e = skip(k); if (e > k) { k = e - 1; continue; } if (src[k] === '(') depth++; else if (src[k] === ')' && --depth === 0) return k; }
        return -1;
      };
      while (i < n) {
        const e = skip(i);
        if (e > i) { out += src.slice(i, e); i = e; continue; }
        const m = /^(for|while)\b/.exec(src.slice(i, i + 6));
        if (m && !/[\w$.]/.test(src[i - 1] || '')) {
          let j = i + m[1].length; while (/\s/.test(src[j] || '')) j++;
          if (src[j] === '(') {
            const k = close(j); if (k < 0) return src;
            const inner = src.slice(j + 1, k);
            let guarded;
            if (m[1] === 'while') guarded = '__navi_g() && (' + inner + ')';
            else {
              const parts = []; let depth = 0, last = 0;
              for (let q = 0; q < inner.length; q++) { const ch = inner[q]; if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth--; else if (ch === ';' && !depth) { parts.push(inner.slice(last, q)); last = q + 1; } }
              parts.push(inner.slice(last));
              guarded = parts.length === 3 ? parts[0] + ';__navi_g() && (' + (parts[1].trim() || 'true') + ');' + parts[2] : inner; // for of / for in walk finite lists
            }
            out += src.slice(i, j + 1) + guarded + ')'; i = k + 1; prev = ')'; continue;
          }
        }
        const c = src[i]; out += c; if (!/\s/.test(c)) prev = /[\w$]/.test(c) ? 'a' : c; i++;
      }
      return out;
    } catch (e) { return src; }
  },
  // fallback when the page forbids eval: load the sketch as a script element
  scriptRun(text) {
    let caught = null;
    const onerr = ev => { caught = ev; ev.preventDefault && ev.preventDefault(); };
    addEventListener('error', onerr);
    const s = document.createElement('script'); s.textContent = text;
    document.head.appendChild(s); s.remove(); removeEventListener('error', onerr);
    return caught;
  },
  inject(src) {
    const id = '__navi_sk' + (++this.seq);
    const caught = this.scriptRun(`window.${id} = function (P, __navi_g, __navi_A) { const A = __navi_A; return (function () {\n${this.guardLoops(src)}\n;return { draw: typeof draw === "function" ? draw : null, setup: typeof setup === "function" ? setup : null }; })(); };\n//# sourceURL=navi-sketch.js`);
    const f = window[id]; delete window[id];
    if (caught || !f) {
      const msg = caught ? String(caught.message || '').replace(/^Uncaught /, '').replace(/^SyntaxError: /, '') : 'could not load sketch';
      const n = src.split('\n').length; let line = caught && caught.lineno ? caught.lineno - 1 : -1;
      if (!(line >= 1 && line <= n)) line = this.syntaxLine(src, caught && caught.message, t => { const c = this.scriptRun(`(function (P) {\n${t}\n`); return c ? String(c.message || 'error') : null; });
      const err = new Error(msg); err.line = line; err.kind = 'SyntaxError'; throw err;
    }
    return f;
  },
  // V8 does not report a line for Function() syntax errors: find the first prefix that fails the same way
  syntaxLine(src, msg, test) {
    test = test || (t => { try { new Function('P', t); return null; } catch (e) { return e.message; } });
    const lines = src.split('\n');
    const eof = /end of input|unexpected end|missing \} |unterminated|expected expression, got end/i;
    for (let n = 1; n <= lines.length; n++) {
      const m = test(lines.slice(0, n).join('\n'));
      if (m && !eof.test(m) && (m === msg || n === lines.length)) return n;
    }
    return -1;
  },
  lineOf(e) {
    if (e && e.line) return e.line;
    const st = String(e && e.stack || '');
    const m = /(?:<anonymous>|> Function|> eval|Function|navi-sketch\.js):(\d+):\d+/.exec(st);
    if (m) return +m[1] - (this.noEval ? 1 : 2);
    return -1;
  },
  install(path, title) {
    if (!VFS.exists(path) || VFS.isDir(path)) throw new Error('no such sketch: ' + path);
    if (!path.endsWith('.js')) throw new Error('sketches are .js files');
    title = (title || VFS.base(path).replace(/\.js$/, '')).trim().slice(0, 24);
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sketch';
    const appPath = '/apps/' + slug + '.app';
    VFS.write(appPath, JSON.stringify({ title, sketch: path, installed: Date.now() }, null, 2));
    SHELL.loadIcons(); CRT.degauss();
    K.notify('install', `${title.toUpperCase()} installed on the desktop`);
    return 'installed ' + appPath;
  },
};

class SketchRunner {
  constructor(path) {
    this.path = path; this.good = null; this.prev = null; this.goodSrc = null; this.src = null; this.error = null;
    this.t0 = performance.now(); this.front = null; this.back = null; this.lastMs = 0; this.frozen = false; this.retryAt = 0; this.pendingAt = 0;
    this.cacheKey = '/var/cache/sketch/' + path.replace(/[^a-zA-Z0-9]+/g, '_') + '.good';
  }
  load() {
    let src = '';
    try { src = VFS.read(this.path); } catch (e) { this.error = { msg: 'file missing: ' + this.path, line: -1 }; }
    // the last version that ran is kept on disk, so a broken file still shows something after reboot
    if (VFS.exists(this.cacheKey)) { try { const g = VFS.read(this.cacheKey); this.good = SKETCH.compile(g); this.goodSrc = g; } catch (e) {} }
    this.src = src; if (src) this.tryAccept(src);
  }
  edit(src) { this.src = src; this.pendingAt = performance.now() + 220; }
  size(w, h) {
    w = Math.max(8, w | 0); h = Math.max(8, h | 0);
    if (!this.front || this.front.width !== w || this.front.height !== h) {
      const old = this.front;
      this.front = makeCanvas(w, h); this.back = makeCanvas(w, h);
      this.fctx = this.front.getContext('2d'); this.bctx = this.back.getContext('2d');
      this.fctx.fillStyle = PAL.bg; this.fctx.fillRect(0, 0, w, h);
      if (old) this.fctx.drawImage(old, 0, 0, w, h);
      if (this.good && this.good.setup) try { this.good.setup(this.bctx); } catch (e) {}
    }
  }
  time() { return (performance.now() - this.t0) / 1000; }
  // compile and run one trial frame off screen; only then replace the running version
  tryAccept(src) {
    let mod;
    try { mod = SKETCH.compile(src); }
    catch (e) { this.fail(e, 'compile'); return false; }
    const c = makeCanvas(this.front ? this.front.width : 64, this.front ? this.front.height : 48), x = c.getContext('2d');
    try { if (mod.setup) mod.setup(x); x.fillStyle = PAL.bg; x.fillRect(0, 0, c.width, c.height); mod.draw(x, this.time()); }
    catch (e) { this.fail(e, 'trial'); return false; }
    const changed = this.goodSrc !== src;
    this.prev = this.good && changed ? { mod: this.good, src: this.goodSrc } : this.prev;
    this.good = mod; this.goodSrc = src; this.error = null; this.frozen = false;
    if (mod.setup && this.back) { try { mod.setup(this.bctx); } catch (e) {} }
    if (changed) { VFS.write(this.cacheKey, src); }
    return true;
  }
  fail(e, where) {
    const line = SKETCH.lineOf(e);
    const msg = (e.kind || e.name || 'Error') + ': ' + e.message;
    if (!this.error || this.error.msg !== msg || this.error.line !== line) K.log('sketch', `${VFS.base(this.path)}${line > 0 ? ':' + line : ''} ${msg}`, 'warn');
    this.error = { msg, line, where };
  }
  // called from the window's draw, inside its task
  frame(w, h) {
    this.size(w, h);
    const now = performance.now();
    if (this.pendingAt && now >= this.pendingAt) { this.pendingAt = 0; if (this.src !== this.goodSrc || this.error) this.tryAccept(this.src); }
    if (this.frozen && now >= this.retryAt) { this.frozen = false; }
    if (!this.good || this.frozen) return;
    const t0 = performance.now();
    try {
      const b = this.bctx; b.save(); this.good.draw(b, this.time()); b.restore();
      this.fctx.globalCompositeOperation = 'copy'; this.fctx.drawImage(this.back, 0, 0); this.fctx.globalCompositeOperation = 'source-over';
    } catch (e) {
      try { this.bctx.restore(); } catch (_) {}
      this.fail(e, 'run');
      // the version that broke at run time steps back to the one before it, else the last frame holds
      if (this.prev && this.prev.mod !== this.good) { this.good = this.prev.mod; this.goodSrc = this.prev.src; this.prev = null; VFS.write(this.cacheKey, this.goodSrc); }
      else { this.frozen = true; this.retryAt = now + 500; }
    }
    this.lastMs = performance.now() - t0;
  }
  state() { return this.error ? (this.good ? (this.frozen ? 'HOLD' : 'LAST GOOD') : 'ERROR') : this.good ? 'LIVE' : 'EMPTY'; }
}

// ---- WAVEFORM: a live sketch editor with the display on top ----
class Waveform {
  constructor(a) {
    this.title = 'WAVEFORM'; this.w = 460; this.h = 330; this.minW = 180; this.minH = 140; this.animated = true;
    this.path = a.path || '/home/sketches/terrain.js'; this.showCode = a.code !== false; this.hits = [];
    this.runner = new SketchRunner(this.path);
  }
  init(win) {
    this.win = win;
    if (!VFS.exists(this.path)) VFS.write(this.path, VFS.read(SHELL.newSketchPath()));
    this.runner.load();
    this.ed = new TextEdit({ value: this.runner.src, gutter: true, win, color: PAL.fg, onChange: (v, save) => {
      if (save) { VFS.sync(); K.notify('waveform', 'saved ' + VFS.base(this.path)); return; }
      try { VFS.write(this.path, v); this.saveErr = null; } catch (e) { this.saveErr = e.message; }
      this.runner.edit(v);
    } });
  }
  sub() { return VFS.base(this.path); }
  saveArgs() { return { path: this.path, code: this.showCode }; }
  status() { return this.runner.state(); }
  close() { if (Input.active === this.ed) Input.blurEditor(); }
  layout(w, h) {
    const tb = CH + 4;
    const dispH = this.showCode ? Math.max(40, Math.floor((h - tb) * (UI.narrow ? 0.42 : 0.5))) : h - tb - CH - 2;
    const sy = tb + dispH + 1;
    return { tb, dx: 2, dy: tb, dw: w - 4, dh: dispH, sy, ey: sy + CH + 2, eh: h - (sy + CH + 2) - 2 };
  }
  draw(g, w, h, t) {
    this.hits = [];
    const L = this.layout(w, h), r = this.runner;
    // toolbar
    let x = 2;
    x += btn(this, g, 'CODE', x, 1, () => { this.showCode = !this.showCode; if (!this.showCode && Input.active === this.ed) Input.blurEditor(); WM.saveSession(); }, { on: this.showCode }) + 3;
    x += btn(this, g, 'INSTALL', x, 1, () => { try { SKETCH.install(this.path); } catch (e) { K.notify('waveform', e.message, 'warn'); } }) + 3;
    if (w > 230) x += btn(this, g, 'NEW', x, 1, () => { const p = SHELL.newSketchPath(); WM.open('waveform', { path: p }); }) + 3;
    if (w > 290) x += btn(this, g, 'OPEN', x, 1, () => WM.open('files', { path: '/home/sketches' })) + 3;
    const st = r.state(), stc = r.error ? PAL.amber : PAL.fg;
    const label = st + ' ' + r.lastMs.toFixed(2) + 'MS';
    if (x + label.length * CW + 6 < w) g.block(label, w - label.length * CW - 5, 2, stc, PAL.bg);
    // display
    r.frame(L.dw, L.dh);
    if (r.front) g.ctx.drawImage(r.front, L.dx, L.dy);
    if (!r.good) { g.noise(L.dx, L.dy, L.dw, L.dh, 0.05, PAL.dim); g.text('NO SIGNAL', L.dx + L.dw / 2 - 27, L.dy + L.dh / 2 - 4, PAL.dim); }
    g.frame(L.dx - 1, L.dy - 1, L.dw + 2, L.dh + 2, PAL.dim);
    // status line: the error, or what is running
    if (r.error) {
      const where = r.error.line > 0 ? 'L' + r.error.line + ' ' : '';
      g.rect(0, L.sy, w, CH + 1, PAL.bg);
      g.text(where + r.error.msg, 3, L.sy + 1, PAL.amber, w - 6);
    } else g.text(this.saveErr ? 'DISK: ' + this.saveErr : `${VFS.base(this.path)}  ${r.goodSrc ? r.goodSrc.split('\n').length : 0} LINES  T ${r.time().toFixed(1)}S`, 3, L.sy + 1, this.saveErr ? PAL.amber : PAL.dim, w - 6);
    if (this.showCode) {
      this.ed.errLine = r.error && r.error.line > 0 ? r.error.line - 1 : -1;
      this.ed.setRect(2, L.ey, w - 4, L.eh);
      g.hline(0, L.ey - 1, w, PAL.deep);
      this.ed.render(g, t);
    }
  }
  event(e) {
    if (hitBtn(this, e)) return true;
    const L = this.layout(this.win.cw, this.win.ch);
    if (e.type === 'wheel') { if (this.showCode && e.y >= L.ey) this.ed.scroll(e.dy * 3); return true; }
    if (e.type === 'key') { if (this.showCode) { this.ed.focus(); if (e.key.length === 1 && !e.ctrl) Input.insertText(e.key); } return true; }
    if (this.showCode && (this.ed.inside(e.x, e.y) || this.ed.dragging)) return this.ed.pointer(e.type, e.x, e.y, e);
    if (e.type === 'down' && e.dbl && e.y >= L.dy && e.y < L.dy + L.dh) { this.showCode = !this.showCode; WM.saveSession(); return true; }
    return false;
  }
  menu(lx, ly) {
    return [
      { label: this.showCode ? 'HIDE CODE' : 'SHOW CODE', fn: () => { this.showCode = !this.showCode; this.win.invalidate(); } },
      { label: 'INSTALL TO DESKTOP', fn: () => SKETCH.install(this.path) },
      { label: 'SHARE AS LINK', fn: () => SHARE.share(this.path) },
      { label: 'RESTART CLOCK', fn: () => { this.runner.t0 = performance.now(); } },
      { label: 'NEW SKETCH', fn: () => WM.open('waveform', { path: SHELL.newSketchPath() }) },
      { label: 'OPEN SCOPE', fn: () => WM.open('waveform', { path: '/home/sketches/scope.js' }) },
    ];
  }
}
APPS.waveform = { create: a => new Waveform(a), budget: 5 };

// ---- an installed sketch: display only ----
class SketchApp {
  constructor(a) {
    this.app = a.app; this.title = 'SKETCH'; this.w = 300; this.h = 210; this.minW = 120; this.minH = 80; this.animated = true;
    try { const d = JSON.parse(VFS.read(this.app)); this.title = d.title || this.title; this.path = d.sketch; } catch (e) { this.path = null; this.bad = e.message; }
    this.runner = this.path ? new SketchRunner(this.path) : null;
  }
  get task() { return this.title.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 10) || 'sketch'; }
  init(win) { this.win = win; if (this.runner) this.runner.load(); }
  sub() { return this.runner ? this.runner.state() : 'BROKEN'; }
  status() { return this.sub(); }
  saveArgs() { return { app: this.app }; }
  draw(g, w, h, t) {
    if (!this.runner) { g.noise(0, 0, w, h, 0.08, PAL.dim); g.text('APP FILE UNREADABLE', 4, 4, PAL.amber); return; }
    const r = this.runner; r.frame(w, h);
    if (r.front) g.ctx.drawImage(r.front, 0, 0);
    if (!r.good) g.noise(0, 0, w, h, 0.06, PAL.dim);
    if (r.error) { g.rect(0, h - CH - 2, w, CH + 2, PAL.bg); g.text((r.error.line > 0 ? 'L' + r.error.line + ' ' : '') + r.error.msg, 3, h - CH, PAL.amber, w - 6); }
  }
  event(e) { if (e.type === 'down' && e.dbl && this.path) { WM.open('waveform', { path: this.path }); return true; } return false; }
  menu() {
    return [
      { label: 'EDIT SOURCE', fn: () => this.path && WM.open('waveform', { path: this.path }) },
      { label: 'RESTART CLOCK', fn: () => { if (this.runner) this.runner.t0 = performance.now(); } },
      { label: 'UNINSTALL', warn: true, fn: () => { VFS.rm(this.app); SHELL.loadIcons(); WM.close(this.win); K.notify('shell', this.title.toUpperCase() + ' uninstalled'); } },
    ];
  }
}
APPS.sketch = { create: a => new SketchApp(a), budget: 4 };
