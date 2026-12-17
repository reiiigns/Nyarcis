// ---- touch key row: the keys a phone keyboard hides, drawn while an editor has the keyboard ----
// It sits in place of the bottom strip, or just above the phone keyboard when the page can see
// where that is. DISPLAY can move it to the top of the screen or switch it off.
const TOUCHKEYS = {
  page: 0, boxes: [], rep: null, y0: -1,
  PAGES: [
    ['TAB', '(', ')', '[', ']', '{', '}', '"', '.', '\u2190', '\u2192', '#ACT', '\u00b7\u00b7'],
    ['=', "'", '+', '-', '*', '/', '<', '>', ';', ',', '\u2191', '\u2193', '\u00b7\u00b7'],
  ],
  H() { return UI.BOT + 6; },
  on() {
    const a = Input.active;
    return BOOT.phase === 'up' && Input.coarse && K.settings.keyrow !== 'off' && a instanceof TextEdit && !SAVER.on;
  },
  // the editor's app may name its own action key (RUN, SEND); otherwise the key hides the keyboard
  action() { const a = Input.active; return (a && a.touchAction) || { label: 'HIDE', fn: () => Input.blurEditor() }; },
  top() {
    if (K.settings.keyrow === 'top') return UI.TOP + 1;
    let y = WM.H - this.H();
    const vv = globalThis.visualViewport;
    if (vv && vv.height < innerHeight - 60) { const p = CRT.toLogical(0, vv.offsetTop + vv.height); y = Math.min(y, Math.floor(p.y) - this.H()); }
    return Math.max(UI.TOP + 1, y);
  },
  draw(g) {
    this.boxes = []; if (!this.on()) { this.y0 = -1; return; }
    const keys = this.PAGES[this.page], h = this.H(), y = this.top(), W = WM.W, n = keys.length;
    this.y0 = y;
    g.rect(0, y, W, h, PAL.bg); g.hline(0, y, W, PAL.mid); if (y + h < WM.H) g.hline(0, y + h - 1, W, PAL.mid);
    const ty = y + Math.floor((h - CH) / 2) + 1;
    // the action key and TAB get more room so their labels fit on a phone
    const wt = k => k === '#ACT' ? 2.2 : k === 'TAB' ? 1.5 : 1, total = keys.reduce((s, k) => s + wt(k), 0);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const k = keys[i], x0 = Math.round(acc * W / total); acc += wt(k); const x1 = Math.round(acc * W / total);
      const lab = k === '#ACT' ? this.action().label : k;
      const act = k === '#ACT';
      if (i) g.vline(x0, y + 3, h - 6, PAL.deep);
      if (act) g.rect(x0 + 1, y + 2, x1 - x0 - 2, h - 4, PAL.fg);
      const tw = Math.min(lab.length * CW, x1 - x0 - 2);
      g.text(lab, x0 + Math.round((x1 - x0 - tw) / 2), ty, act ? PAL.bg : k === '\u00b7\u00b7' ? PAL.mid : PAL.fg, x1 - x0 - 2);
      this.boxes.push({ x: x0, w: x1 - x0, y, h, k });
    }
  },
  at(x, y) { return this.boxes.find(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) || null; },
  // pointer from WM: true when the row took it
  pointer(type, x, y) {
    if (type === 'up' || type === 'cancel') { this.release(); return false; }
    if (type !== 'down' && type !== 'menu') return false;
    const b = this.at(x, y); if (!b) return false;
    if (type === 'down') {
      SND.click(); this.press(b.k);
      if (/^[\u2190-\u2193]$/.test(b.k)) this.rep = setTimeout(function again() { TOUCHKEYS.press(b.k); TOUCHKEYS.rep = setTimeout(again, 60); }, 380);
    }
    return true;
  },
  release() { clearTimeout(this.rep); this.rep = null; },
  press(k) {
    const ed = Input.active;
    if (k === '\u00b7\u00b7') { this.page = (this.page + 1) % this.PAGES.length; return; }
    if (k === '#ACT') { const a = this.action(); a.fn(); return; }
    if (!(ed instanceof TextEdit)) return;
    if (k === 'TAB') { Input.insertText('  '); return; }
    if (/^[\u2190\u2192]$/.test(k)) { const i = clamp((ed.s === ed.e ? ed.e : k === '\u2190' ? Math.min(ed.s, ed.e) + 1 : Math.max(ed.s, ed.e) - 1) + (k === '\u2190' ? -1 : 1), 0, ed.value.length); this.caret(ed, i); return; }
    if (/^[\u2191\u2193]$/.test(k)) { ed.layout(); const p = ed.posOf(ed.e); this.caret(ed, ed.indexAt(p.row + (k === '\u2191' ? -1 : 1), p.col)); return; }
    Input.insertText(k);
  },
  caret(ed, i) { ed.s = ed.e = i; Input.setSel(ed, i, i); ed.ensureVisible(); ed.inval(); },
};
