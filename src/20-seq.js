// ---- STEPS: a 16 step grid you tap, played by the Strudel engine and written out as a pattern ----
// A grid is saved as a .str file whose first line holds the grid; the rest of the file is the
// pattern it makes, so STRUDEL can play it too. CODE copies the pattern, without the grid line,
// to a new file and opens it in STRUDEL to keep editing by hand.
const SEQ_N = 16;
const SEQ_SOUNDS = [
  { id: 'kick', s: 'sbd', fx: '.decay(.35)' },
  { id: 'snare', s: 'white', fx: '.hpf(1200).decay(.12).sustain(0).gain(.5)' },
  { id: 'hat', s: 'white', fx: '.hpf(7000).decay(.03).sustain(0).gain(.35)' },
  { id: 'noise', s: 'pink', fx: '.decay(.2).sustain(0).gain(.4)' },
  { id: 'bass', s: 'sawtooth', note: 'c2', fx: '.lpf(900).decay(.15).sustain(0).gain(.6)' },
  { id: 'blip', s: 'square', note: 'g4', fx: '.decay(.06).sustain(0).gain(.3)' },
  { id: 'pad', s: 'supersaw', note: 'c3', fx: '.attack(.05).release(.4).lpf(1400).gain(.35)' },
  { id: 'sine', s: 'sine', note: 'e5', fx: '.decay(.2).sustain(0).gain(.4)' },
];
const SEQ_DEFAULT = { bpm: 120, rows: [
  { id: 'kick', steps: 'x...x...x...x...' },
  { id: 'snare', steps: '....x.......x...' },
  { id: 'hat', steps: '..x...x...x...xx' },
  { id: 'bass', steps: 'x..x..x...x..x..' },
  { id: 'blip', steps: '................' },
] };
const SEQ = {
  head: '// steps ',
  // every sound a row can use: the synths above, then your own samples from /home/samples
  sounds() { const own = Object.keys(SAMPLES.scan ? SAMPLES.scan() : {}).sort().map(k => ({ id: k, s: k, fx: '', own: true })); return SEQ_SOUNDS.concat(own); },
  sound(id) { return this.sounds().find(x => x.id === id) || { id, s: id, fx: '' }; },
  parse(text) {
    const first = (text || '').split('\n')[0];
    if (!first.startsWith(this.head)) return null;
    try {
      const d = JSON.parse(first.slice(this.head.length));
      const rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, 8).map(r => ({ id: String(r.id || 'kick'), steps: String(r.steps || '').replace(/[^x.]/g, '.').padEnd(SEQ_N, '.').slice(0, SEQ_N) }));
      return { bpm: clamp(Math.round(+d.bpm || 120), 40, 240), rows: rows.length ? rows : JSON.parse(JSON.stringify(SEQ_DEFAULT.rows)) };
    } catch (e) { return null; }
  },
  // the Strudel code for a grid; one cycle is one bar of 16 steps
  code(d) {
    const lines = [];
    for (const r of d.rows) {
      if (!r.steps.includes('x')) continue;
      const snd = this.sound(r.id);
      const seq = [...r.steps].map(c => c === 'x' ? (snd.note || snd.s) : '~').join(' ');
      lines.push(snd.note ? `  note("${seq}").s("${snd.s}")${snd.fx}` : `  s("${seq}")${snd.fx}`);
    }
    return `setcps(${d.bpm}/60/4)\n` + (lines.length ? `stack(\n${lines.join(',\n')}\n)\n` : 'silence\n');
  },
  file(d) { return this.head + JSON.stringify({ bpm: d.bpm, rows: d.rows }) + '\n// made in STEPS. edits below this line are replaced when STEPS saves; CODE makes a copy to edit\n' + this.code(d); },
};
class Steps {
  constructor(a) { this.title = 'STEPS'; this.w = 420; this.h = 250; this.minW = 200; this.minH = 140; this.animated = true; this.hits = []; this.path = a.path || '/home/patterns/steps.str'; this.cells = []; this.task = 'steps'; this.mine = false; }
  init(win) {
    this.win = win;
    if (!VFS.exists(this.path)) { if (!VFS.exists('/home/patterns')) VFS.mkdir('/home/patterns'); VFS.write(this.path, SEQ.file(SEQ_DEFAULT)); }
    this.d = SEQ.parse(VFS.read(this.path)) || JSON.parse(JSON.stringify(SEQ_DEFAULT));
    SOUND.load().then(() => this.win.invalidate());
  }
  sub() { return VFS.base(this.path); }
  saveArgs() { return { path: this.path }; }
  status() { return SOUND.state === 'loading' ? 'LOADING ENGINE' : SOUND.state === 'failed' ? 'ENGINE OFFLINE' : this.isPlaying() ? 'PLAYING' : 'STOPPED'; }
  isPlaying() { return this.mine && SOUND.playing() && SOUND.app === this; }
  save() { try { VFS.write(this.path, SEQ.file(this.d)); } catch (e) { K.notify('steps', e.message, 'warn'); } if (this.isPlaying()) this.play(); }
  async play() {
    SOUND.unlock();
    if (SOUND.state !== 'ready') { const ok = await SOUND.load(); if (!ok) { K.notify('steps', SOUND.err, 'warn'); return; } SOUND.unlock(); }
    await SAMPLES.sync();
    SOUND.app = this; this.mine = true;
    try { await SOUND.repl.evaluate(SEQ.code(this.d), true); } catch (e) { K.notify('steps', e.message, 'warn'); }
    K.cmd = 'STEPS ' + this.d.bpm + ' BPM'; this.win.invalidate();
  }
  stopPlay() { if (SOUND.app === this) SOUND.stop(); this.mine = false; K.cmd = 'STOP'; this.win.invalidate(); }
  close() { if (this.isPlaying()) SOUND.stop(); if (SOUND.app === this) SOUND.app = null; }
  toCode() {
    const p = VFS.uniq('/home/patterns', VFS.base(this.path).replace(/\.str$/, '') + '-code', '.str');
    VFS.write(p, '// from STEPS, ' + this.d.bpm + ' bpm. yours to edit\n' + SEQ.code(this.d));
    if (this.isPlaying()) this.stopPlay();
    WM.open('strudel', { path: p }); K.notify('steps', 'pattern written to ' + p);
  }
  step() { return this.isPlaying() ? Math.floor(((SOUND.now() % 1) + 1) % 1 * SEQ_N) : -1; }
  toggle(r, i) { const row = this.d.rows[r]; row.steps = row.steps.slice(0, i) + (row.steps[i] === 'x' ? '.' : 'x') + row.steps.slice(i + 1); this.save(); }
  cycleSound(r, dir = 1) { const all = this.sounds = SEQ.sounds(), row = this.d.rows[r]; const i = all.findIndex(x => x.id === row.id); row.id = all[(i + dir + all.length) % all.length].id; this.save(); }
  layout(w, h) {
    const tb = CH + 5, labW = Math.min(7, Math.max(4, Math.floor(w / CW / 8))) * CW + 4, n = this.d.rows.length;
    const gx = labW + 2, gw = w - gx - 2, cw = gw / SEQ_N, foot = CH + 3;
    const rh = Math.max(8, Math.min(Input.coarse ? 34 : 18, Math.floor((h - tb - foot - 4) / Math.max(1, n + (n < 8 ? 0.6 : 0)))));
    return { tb, labW, gx, gw, cw, rh, top: tb + 2 };
  }
  draw(g, w, h) {
    this.hits = []; this.cells = [];
    const L = this.layout(w, h), playing = this.isPlaying(), cur = this.step();
    let x = 2;
    x += btn(this, g, playing ? 'STOP' : 'PLAY', x, 2, () => playing ? this.stopPlay() : this.play(), { on: playing, disabled: SOUND.state === 'loading' }) + 3;
    x += btn(this, g, '-', x, 2, () => { this.d.bpm = clamp(this.d.bpm - 5, 40, 240); this.save(); }) + 1;
    const bl = this.d.bpm + ' BPM'; g.text(bl, x + 2, 3, PAL.fg); x += bl.length * CW + 5;
    x += btn(this, g, '+', x, 2, () => { this.d.bpm = clamp(this.d.bpm + 5, 40, 240); this.save(); }) + 3;
    if (w > 225) x += btn(this, g, 'CODE', x, 2, () => this.toCode()) + 3;
    if (w > 300) x += btn(this, g, 'CLEAR', x, 2, () => { for (const r of this.d.rows) r.steps = '.'.repeat(SEQ_N); this.save(); }) + 3;
    for (let r = 0; r < this.d.rows.length; r++) {
      const row = this.d.rows[r], y = L.top + r * L.rh, snd = SEQ.sound(row.id);
      const lab = row.id.toUpperCase().slice(0, Math.floor((L.labW - 4) / CW));
      g.frame(1, y + 1, L.labW, L.rh - 2, PAL.deep); g.text(lab, 3, y + Math.floor((L.rh - CH) / 2) + 1, snd.own ? PAL.data : PAL.mid);
      this.hits.push({ x: 1, y: y + 1, w: L.labW, h: L.rh - 2, fn: () => this.cycleSound(r), label: 'ROW' + r });
      for (let i = 0; i < SEQ_N; i++) {
        const cx = Math.round(L.gx + i * L.cw), cx1 = Math.round(L.gx + (i + 1) * L.cw), on = row.steps[i] === 'x';
        const c = { x: cx, y: y + 1, w: cx1 - cx - 1, h: L.rh - 2, r, i }; this.cells.push(c);
        const beat = i % 4 === 0;
        if (on) g.rect(c.x, c.y, c.w, c.h, i === cur ? PAL.data : PAL.fg);
        else g.frame(c.x, c.y, c.w, c.h, i === cur ? PAL.mid : beat ? PAL.dim : PAL.deep);
      }
    }
    const ny = L.top + this.d.rows.length * L.rh;
    if (this.d.rows.length < 8 && ny + L.rh * 0.6 < h - CH - 3) btn(this, g, '+ ROW', 2, ny + 2, () => { this.d.rows.push({ id: 'blip', steps: '.'.repeat(SEQ_N) }); this.save(); });
    if (cur >= 0) { const px = Math.round(L.gx + (cur + 0.5) * L.cw); g.rect(px - 1, L.top - 2, 2, 2, PAL.data); }
    const msg = SOUND.state === 'failed' ? 'ENGINE: ' + SOUND.err : `${VFS.base(this.path)}  TAP A STEP. TAP A NAME FOR ANOTHER SOUND`;
    g.text(msg, 3, h - CH - 1, SOUND.state === 'failed' ? PAL.amber : PAL.dim, w - 6);
  }
  cellAt(x, y) { return this.cells.find(c => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) || null; }
  event(e) {
    if (hitBtn(this, e)) return true;
    if (e.type === 'down') { const c = this.cellAt(e.x, e.y); if (c) { this.paint = this.d.rows[c.r].steps[c.i] === 'x' ? '.' : 'x'; this.toggle(c.r, c.i); this.last = c.r + ':' + c.i; SND.click(); return true; } }
    // drag across steps to paint them all the same way
    if (e.type === 'drag' && this.paint) { const c = this.cellAt(e.x, e.y); if (c && this.last !== c.r + ':' + c.i) { this.last = c.r + ':' + c.i; if (this.d.rows[c.r].steps[c.i] !== this.paint) this.toggle(c.r, c.i); } return true; }
    if (e.type === 'up' || e.type === 'cancel') { this.paint = null; return true; }
    if (e.type === 'key') {
      if (e.key === ' ') { this.isPlaying() ? this.stopPlay() : this.play(); return true; }
      if (e.key === '+' || e.key === '=') { this.d.bpm = clamp(this.d.bpm + 5, 40, 240); this.save(); return true; }
      if (e.key === '-') { this.d.bpm = clamp(this.d.bpm - 5, 40, 240); this.save(); return true; }
    }
    return false;
  }
  menu(lx, ly) {
    const r = Math.floor((ly - this.layout(this.win.cw, this.win.ch).top) / this.layout(this.win.cw, this.win.ch).rh);
    const items = [
      { label: this.isPlaying() ? 'STOP' : 'PLAY', fn: () => this.isPlaying() ? this.stopPlay() : this.play() },
      { label: 'OPEN AS CODE', fn: () => this.toCode() },
      { label: 'SHARE AS LINK', fn: () => SHARE.share(this.path) },
      { label: 'NEW GRID', fn: () => { const p = VFS.uniq('/home/patterns', 'steps', '.str'); VFS.write(p, SEQ.file(SEQ_DEFAULT)); WM.open('steps', { path: p }); } },
      { label: 'CLEAR ALL', warn: true, fn: () => { for (const row of this.d.rows) row.steps = '.'.repeat(SEQ_N); this.save(); } },
    ];
    if (r >= 0 && r < this.d.rows.length) {
      items.push({ sep: true });
      items.push({ label: 'CLEAR ' + this.d.rows[r].id.toUpperCase(), fn: () => { this.d.rows[r].steps = '.'.repeat(SEQ_N); this.save(); } });
      items.push({ label: 'PREVIOUS SOUND', fn: () => this.cycleSound(r, -1) });
      if (this.d.rows.length > 1) items.push({ label: 'REMOVE ROW', warn: true, fn: () => { this.d.rows.splice(r, 1); this.save(); } });
    }
    return items;
  }
}
APPS.steps = { create: a => new Steps(a), budget: 3 };
