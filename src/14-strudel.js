// ---- STRUDEL: live coded patterns for sound, using the Strudel engine (strudel.cc, AGPL-3.0) ----
// The engine loads from the jsdelivr CDN the first time the app opens. Sounds are Strudel's own
// synths (sine, sawtooth, square, triangle, supersaw, sbd, white, pink, brown), so nothing else is fetched.
const STRUDEL_SRC = 'https://cdn.jsdelivr.net/npm/@strudel/web@1.3.0/dist/index.js';
const STRUDEL_EXAMPLES = {
  '/home/patterns/pulse.str': `// ctrl+enter plays or updates, ctrl+. stops
// every sound here is a synth, no samples needed
stack(
  s("sbd*4").decay(.35),
  s("white*8").decay(.04).sustain(0).gain(.35),
  note("<c2 c2 eb2 g1>*8").s("sawtooth")
    .lpf(sine.range(300, 1800).slow(8))
    .decay(.15).sustain(0).gain(.6)
)
`,
  '/home/patterns/drift.str': `// slow chords. edit a note and press ctrl+enter
note("<[c3,e3,g3,b3] [a2,c3,e3,g3] [f2,a2,c3,e3] [g2,b2,d3,f3]>")
  .s("supersaw").attack(.4).release(1.2)
  .lpf(900).room(.5).gain(.5)
  .slow(2)
`,
};

const SOUND = {
  state: 'off', err: '', S: null, repl: null, ready: null, app: null,
  load() {
    if (this.state === 'loading' || this.state === 'ready') return this.ready;
    this.state = 'loading'; this.err = ''; K.log('strudel', 'loading engine from cdn'); AUDIO.install();
    this.ready = new Promise(res => {
      let done = false;
      const fail = m => { if (done) return; done = true; this.state = 'failed'; this.err = m; K.log('strudel', 'engine failed: ' + m, 'warn'); res(false); };
      const to = setTimeout(() => fail('timed out loading the engine'), 25000);
      const sc = document.createElement('script');
      sc.src = STRUDEL_SRC; sc.async = true;
      sc.onerror = () => { clearTimeout(to); fail('could not load the engine from the cdn'); };
      sc.onload = async () => {
        clearTimeout(to);
        try {
          const S = globalThis.strudel;
          if (!S || !S.initStrudel) throw new Error('engine loaded without initStrudel');
          this.S = S;
          document.addEventListener(S.logger && S.logger.key || 'strudel.log', e => { const d = e.detail || {}; if (d.type === 'error' || /error/i.test(d.message || '')) K.log('strudel', d.message, 'warn'); });
          this.repl = await S.initStrudel({ onEvalError: () => this.app && this.app.win && this.app.win.invalidate() });
          if (done) return;
          done = true; this.state = 'ready'; K.log('strudel', 'engine ready'); res(true);
        } catch (e) { fail(e.message); }
      };
      document.head.appendChild(sc);
    });
    return this.ready;
  },
  unlock() {
    try { const ac = this.S && this.S.getAudioContext && this.S.getAudioContext(); if (ac && ac.state !== 'running') ac.resume(); } catch (e) {}
  },
  playing() { return !!(this.repl && this.repl.state && this.repl.state.started); },
  now() { try { return this.repl.scheduler.now(); } catch (e) { return 0; } },
  stop() { try { this.repl && this.repl.stop(); } catch (e) {} },
};

// strudel code can call loops from the scheduler, so the time limit is per run of the event loop:
// a timer clears it after each run, and a loop that never yields never lets that timer fire
const STRUDEL_GUARD = () => {
  const G = STRUDEL_GUARD, now = performance.now();
  if (!G.armed) { G.armed = true; G.start = now; setTimeout(() => { G.armed = false; }, 0); }
  else if (now - G.start > 400) { G.start = now; throw new Error('a loop ran longer than 400 ms, so it was stopped'); }
  return true;
};
STRUDEL_GUARD.armed = false; STRUDEL_GUARD.start = 0;
class Strudel {
  constructor(a) {
    this.title = 'STRUDEL'; this.w = 480; this.h = 340; this.minW = 190; this.minH = 150; this.animated = true; this.hits = [];
    this.path = a.path || '/home/patterns/pulse.str'; this.task = 'strudel'; this.last = null; this.evalAt = 0;
  }
  init(win) {
    this.win = win; SOUND.app = this;
    for (const [p, src] of Object.entries(STRUDEL_EXAMPLES)) if (!VFS.exists(p) && !VFS.exists('/home/patterns/.seeded')) VFS.write(p, src);
    if (!VFS.exists('/home/patterns/.seeded')) VFS.write('/home/patterns/.seeded', '');
    if (!VFS.exists(this.path)) VFS.write(this.path, STRUDEL_EXAMPLES['/home/patterns/pulse.str']);
    this.ed = new TextEdit({ value: VFS.read(this.path), gutter: true, win, onChange: (v, save) => {
      if (save) { VFS.sync(); K.notify('strudel', 'saved ' + VFS.base(this.path)); return; }
      try { VFS.write(this.path, v); this.saveErr = null; } catch (e) { this.saveErr = e.message; }
    } });
    this.ed.touchAction = { label: 'RUN', fn: () => this.play() };
    const base = this.ed.onKey.bind(this.ed);
    this.ed.onKey = ev => {
      const c = ev.ctrlKey || ev.metaKey;
      if (c && ev.key === 'Enter') { this.play(); return true; }
      if (c && ev.key === '.') { this.stopPlay(); return true; }
      return base(ev);
    };
    SOUND.load().then(() => this.win.invalidate());
  }
  sub() { return VFS.base(this.path); }
  saveArgs() { return { path: this.path }; }
  status() {
    if (SOUND.state === 'loading') return 'LOADING ENGINE';
    if (SOUND.state === 'failed') return 'ENGINE OFFLINE';
    const err = this.error();
    if (err) return SOUND.playing() ? 'ERROR, LAST GOOD PLAYING' : 'ERROR';
    return SOUND.playing() ? 'PLAYING' : 'STOPPED';
  }
  error() { const s = SOUND.repl && SOUND.repl.state; return s && (s.evalError || s.schedulerError) || null; }
  errLine(e) {
    if (!e) return -1;
    if (e.loc && e.loc.line) return e.loc.line;
    const m = /\((\d+):(\d+)\)/.exec(e.message || ''); return m ? +m[1] : -1;
  }
  async play() {
    SOUND.unlock();
    if (SOUND.state !== 'ready') { const ok = await SOUND.load(); if (!ok) { K.notify('strudel', SOUND.err, 'warn'); return; } SOUND.unlock(); }
    await SAMPLES.sync();
    // the same loop guard sketches get; strudel runs code in the page scope, so the guard lives there
    globalThis.__navi_g = STRUDEL_GUARD;
    const code = SKETCH.guardLoops(this.ed.value);
    this.evalAt = performance.now();
    try { await SOUND.repl.evaluate(code, true); } catch (e) { /* the repl keeps its own error state */ }
    if (!this.error()) { this.last = this.ed.value; K.cmd = 'PLAY ' + VFS.base(this.path).toUpperCase(); }
    this.win.invalidate();
  }
  stopPlay() { SOUND.stop(); K.cmd = 'STOP'; this.win && this.win.invalidate(); }
  close() { if (Input.active === this.ed) Input.blurEditor(); SOUND.stop(); if (SOUND.app === this) SOUND.app = null; }
  layout(w, h) {
    const tb = CH + 4, rollH = Math.max(36, Math.floor((h - tb) * (UI.narrow ? 0.34 : 0.4)));
    const sy = tb + rollH + 1;
    return { tb, rx: 2, ry: tb, rw: w - 4, rh: rollH, sy, ey: sy + CH + 2, eh: h - (sy + CH + 2) - 2 };
  }
  draw(g, w, h, t) {
    this.hits = [];
    const L = this.layout(w, h), playing = SOUND.playing(), err = this.error();
    let x = 2;
    const dirty = playing && this.last !== null && this.ed.value !== this.last;
    x += btn(this, g, playing ? (dirty ? 'UPDATE' : 'PLAYING') : 'PLAY', x, 1, () => this.play(), { on: playing && !dirty, disabled: SOUND.state === 'loading' }) + 3;
    x += btn(this, g, 'STOP', x, 1, () => this.stopPlay(), { disabled: !playing }) + 3;
    if (w > 250) x += btn(this, g, 'NEW', x, 1, () => { const p = VFS.uniq('/home/patterns', 'pattern', '.str'); VFS.write(p, 'note("c3 e3 g3 b3").s("triangle")\n'); this.openFile(p); }) + 3;
    if (w > 300) x += btn(this, g, 'OPEN', x, 1, () => WM.open('files', { path: '/home/patterns' })) + 3;
    if (SOUND.state === 'failed') x += btn(this, g, 'RETRY', x, 1, () => { SOUND.state = 'off'; SOUND.load().then(() => this.win.invalidate()); }, { warn: true }) + 3;
    const st = this.status(), label = st.length * CW + 6 < w - x - 4 ? st : st.split(',')[0];
    if (x + label.length * CW + 6 < w) g.block(label, w - label.length * CW - 5, 2, err || SOUND.state === 'failed' ? PAL.amber : PAL.fg, PAL.bg);
    this.drawRoll(g, L, t);
    // status line
    g.rect(0, L.sy, w, CH + 1, PAL.bg);
    if (SOUND.state === 'failed') g.text('ENGINE: ' + SOUND.err, 3, L.sy + 1, PAL.amber, w - 6);
    else if (err) { const ln = this.errLine(err); g.text((ln > 0 ? 'L' + ln + ' ' : '') + String(err.message || err).split('\n')[0], 3, L.sy + 1, PAL.amber, w - 6); }
    else g.text(this.saveErr ? 'DISK: ' + this.saveErr : `${VFS.base(this.path)}  CTRL+ENTER PLAY  CTRL+. STOP`, 3, L.sy + 1, this.saveErr ? PAL.amber : PAL.dim, w - 6);
    this.ed.errLine = err ? this.errLine(err) - 1 : -1;
    this.ed.setRect(2, L.ey, w - 4, L.eh);
    g.hline(0, L.ey - 1, w, PAL.deep);
    this.ed.render(g, t);
  }
  // a phosphor piano roll of what the pattern plays, two cycles back and two ahead
  drawRoll(g, L, t) {
    const { rx, ry, rw, rh } = L;
    g.frame(rx - 1, ry - 1, rw + 2, rh + 2, PAL.dim);
    if (SOUND.state === 'loading') { const d = '.'.repeat(1 + Math.floor(t / 300) % 3); g.text('LOADING ENGINE' + d, rx + 6, ry + rh / 2 - 4, PAL.mid); return; }
    if (SOUND.state === 'failed') { g.noise(rx, ry, rw, rh, 0.05, PAL.dim); g.text('NO ENGINE', rx + rw / 2 - 27, ry + rh / 2 - 4, PAL.amber); return; }
    const st = SOUND.repl && SOUND.repl.state, pat = st && st.pattern;
    const playing = SOUND.playing();
    const c = playing ? SOUND.now() : (this.frozenAt || 0);
    if (playing) this.frozenAt = c;
    const span = 4, c0 = c - span / 2;
    for (let k = Math.ceil(c0); k <= c0 + span; k++) { const xx = rx + Math.round((k - c0) / span * rw); g.vline(xx, ry, rh, PAL.deep); }
    if (!pat) { g.text(playing ? '' : 'STOPPED. CTRL+ENTER TO PLAY', rx + 6, ry + rh / 2 - 4, PAL.dim, rw - 12); return; }
    let haps = [];
    try { haps = pat.queryArc(c0, c0 + span).filter(h => h.whole); } catch (e) { this.rollErr = e.message; }
    const pitch = h => {
      const v = h.value || {}; let n = typeof v === 'object' ? (v.note !== undefined ? v.note : v.n) : v;
      if (typeof n === 'string' && SOUND.S && SOUND.S.noteToMidi) { try { n = SOUND.S.noteToMidi(n); } catch (e) { n = undefined; } }
      if (typeof n !== 'number' && v.freq) n = 69 + 12 * Math.log2(v.freq / 440);
      return typeof n === 'number' && isFinite(n) ? n : null;
    };
    // pitched notes by pitch, unpitched sounds get their own lanes along the bottom
    const lanes = [], pitched = [];
    for (const h of haps) { const p = pitch(h); if (p === null) { const s = String((h.value && h.value.s) || '?'); if (!lanes.includes(s)) lanes.push(s); } else pitched.push(p); }
    const laneH = lanes.length ? Math.min(8, Math.floor(rh * 0.4 / lanes.length)) : 0;
    const top = ry + 3, ph = rh - 6 - lanes.length * laneH - (lanes.length ? 2 : 0);
    const lo = pitched.length ? Math.min(...pitched) - 1 : 0, hi = pitched.length ? Math.max(...pitched) + 1 : 1;
    const nh = Math.max(1, Math.min(6, Math.floor(ph / Math.max(1, hi - lo))));
    const ctx = g.ctx;
    for (const h of haps) {
      const b = +h.whole.begin, e = +h.whole.end;
      const x0 = rx + Math.round((b - c0) / span * rw), x1 = rx + Math.round((e - c0) / span * rw);
      const p = pitch(h);
      const y = p === null ? ry + rh - 3 - (lanes.indexOf(String((h.value && h.value.s) || '?')) + 1) * laneH : top + Math.round((hi - p) / (hi - lo) * (ph - nh));
      const hgt = p === null ? Math.max(1, laneH - 1) : nh;
      const on = b <= c && c < e;
      const ww = Math.max(1, x1 - x0 - 1);
      if (on) g.rect(x0, y, ww, hgt, PAL.data);
      else { ctx.globalAlpha = b > c ? 0.35 : 0.6; g.frame(x0, y, ww, hgt, PAL.data); ctx.globalAlpha = 1; }
    }
    lanes.forEach((s, i) => { if (laneH >= 7) g.text(s.toUpperCase().slice(0, 6), rx + 2, ry + rh - 3 - (i + 1) * laneH - 1, PAL.dim); });
    const px = rx + Math.round(rw / 2); g.vline(px, ry, rh, PAL.mid);
    const lab = `CYCLE ${c.toFixed(1)}  ${haps.length} EVENTS`;
    if (rw > lab.length * CW + 10) g.text(lab, rx + rw - lab.length * CW - 3, ry + 2, PAL.mid);
  }
  openFile(p) { this.path = p; this.ed.setValue(VFS.read(p)); this.ed.s = this.ed.e = 0; this.win.invalidate(); WM.saveSession(); }
  event(e) {
    if (hitBtn(this, e)) return true;
    const L = this.layout(this.win.cw, this.win.ch);
    if (e.type === 'wheel') { if (e.y >= L.ey) this.ed.scroll(e.dy * 3); return true; }
    if (e.type === 'key') {
      if (e.ctrl && e.key === 'Enter') { this.play(); return true; }
      if (e.ctrl && e.key === '.') { this.stopPlay(); return true; }
      this.ed.focus(); if (e.key.length === 1 && !e.ctrl) Input.insertText(e.key); return true;
    }
    if (this.ed.inside(e.x, e.y) || this.ed.dragging) return this.ed.pointer(e.type, e.x, e.y, e);
    return false;
  }
  menu() {
    return [
      { label: SOUND.playing() ? 'STOP' : 'PLAY', fn: () => SOUND.playing() ? this.stopPlay() : this.play() },
      { label: 'NEW PATTERN', fn: () => { const p = VFS.uniq('/home/patterns', 'pattern', '.str'); VFS.write(p, 'note("c3 e3 g3 b3").s("triangle")\n'); this.openFile(p); } },
      { label: 'OPEN PULSE', fn: () => this.openFile(this.ensure('/home/patterns/pulse.str')) },
      { label: 'OPEN DRIFT', fn: () => this.openFile(this.ensure('/home/patterns/drift.str')) },
      { label: 'SHARE AS LINK', fn: () => SHARE.share(this.path) },
      { label: 'MY SAMPLES', fn: () => { VFS.mkdir(SAMPLE_DIR); WM.open('files', { path: SAMPLE_DIR }); } },
    ];
  }
  ensure(p) { if (!VFS.exists(p)) VFS.write(p, STRUDEL_EXAMPLES[p]); return p; }
}
APPS.strudel = { create: a => new Strudel(a), budget: 4, single: true };
