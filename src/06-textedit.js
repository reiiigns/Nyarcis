// ---- text editor drawn on the canvas, typing goes through the hidden field ----
class TextEdit {
  constructor(o) {
    this.value = o.value || ''; this.s = 0; this.e = 0; this.wrap = !!o.wrap; this.gutter = !!o.gutter;
    this.onChange = o.onChange || (() => {}); this.win = o.win; this.sx = 0; this.sy = 0; this.focused = false;
    this.rect = { x: 0, y: 0, w: 10, h: 10 }; this.vl = [{ start: 0, end: 0 }]; this.layoutKey = ''; this.errLine = -1; this.anchor = 0; this.dragging = false;
    this.color = o.color || PAL.fg;
  }
  get gw() { return this.gutter ? CW * 4 : 0; }
  cols() { return Math.max(4, Math.floor((this.rect.w - this.gw - 2) / CW)); }
  rows() { return Math.max(1, Math.floor(this.rect.h / CH)); }
  layout() {
    const cols = this.cols(); const key = cols + ':' + this.wrap + ':' + this.value.length + ':' + this.value.slice(0, 64) + this.value.slice(-64) + this.hash();
    if (key === this.layoutKey) return; this.layoutKey = key;
    const v = this.value, vl = []; let i = 0, ln = 0;
    while (true) {
      let j = v.indexOf('\n', i); if (j < 0) j = v.length;
      if (!this.wrap || j - i <= cols) vl.push({ start: i, end: j, ln, first: true });
      else {
        let s = i, first = true;
        while (j - s > cols) {
          let cut = v.lastIndexOf(' ', s + cols); if (cut <= s) cut = s + cols; else cut++;
          vl.push({ start: s, end: cut, ln, first, soft: true }); s = cut; first = false;
        }
        vl.push({ start: s, end: j, ln, first });
      }
      ln++;
      if (j >= v.length) break; i = j + 1;
    }
    this.vl = vl;
  }
  hash() { let h = 0; const v = this.value; for (let i = 0; i < v.length; i += 7) h = (h * 31 + v.charCodeAt(i)) | 0; return h; }
  rowOf(i) {
    const vl = this.vl; let lo = 0, hi = vl.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (vl[m].start <= i) lo = m; else hi = m - 1; }
    // a soft-wrapped break position belongs to the next row
    return lo;
  }
  posOf(i) { const r = this.rowOf(i); return { row: r, col: i - this.vl[r].start }; }
  indexAt(row, col) { row = clamp(row, 0, this.vl.length - 1); const l = this.vl[row]; return clamp(l.start + Math.max(0, col), l.start, l.end); }
  setRect(x, y, w, h) { this.rect = { x, y, w, h }; }
  ensureVisible() {
    this.layout();
    const p = this.posOf(this.e), rows = this.rows(), cols = this.cols();
    if (p.row < this.sy) this.sy = p.row; if (p.row >= this.sy + rows) this.sy = p.row - rows + 1;
    if (!this.wrap) { if (p.col < this.sx) this.sx = Math.max(0, p.col - 4); if (p.col >= this.sx + cols) this.sx = p.col - cols + 4; } else this.sx = 0;
    this.sy = clamp(this.sy, 0, Math.max(0, this.vl.length - 1));
  }
  setValue(v) { this.value = v; this.s = Math.min(this.s, v.length); this.e = Math.min(this.e, v.length); Input.setValue(this, v); this.layoutKey = ''; }
  // hidden field callbacks
  onInput(v, s, e) { this.value = v; this.s = s; this.e = e; this.layoutKey = ''; this.ensureVisible(); this.onChange(v); this.inval(); }
  onSel(s, e) { this.s = s; this.e = e; this.ensureVisible(); this.inval(); }
  onBlur() { this.focused = false; this.inval(); }
  onKey(ev) {
    if (ev.key === 'Tab') { Input.insertText('  '); return true; }
    if (ev.key === 's' && (ev.ctrlKey || ev.metaKey)) { this.onChange(this.value, true); return true; }
    return false;
  }
  caretScreen() { if (!this.focused || !this.win) return null; const p = this.posOf(this.e); const c = this.win.contentOrigin(); return { x: c.x + this.rect.x + this.gw + (p.col - this.sx) * CW, y: c.y + this.rect.y + (p.row - this.sy) * CH }; }
  inval() { this.win && this.win.invalidate(); }
  focus() { this.focused = true; Input.focusEditor(this); this.ensureVisible(); this.inval(); }
  hit(lx, ly) {
    this.layout();
    const row = this.sy + Math.floor((ly - this.rect.y) / CH);
    const col = this.sx + Math.round((lx - this.rect.x - this.gw) / CW);
    if (row >= this.vl.length) return this.value.length;
    return this.indexAt(row, col);
  }
  inside(lx, ly) { const r = this.rect; return lx >= r.x && ly >= r.y && lx < r.x + r.w && ly < r.y + r.h; }
  pointer(type, lx, ly, o = {}) {
    if (type === 'down') {
      const i = this.hit(lx, ly);
      if (o.dbl) { const v = this.value; let a = i, b = i; while (a > 0 && /\w/.test(v[a - 1])) a--; while (b < v.length && /\w/.test(v[b])) b++; this.s = a; this.e = b; }
      else { this.s = this.e = i; this.anchor = i; this.dragging = true; }
      this.focused = true; Input.focusEditor(this); Input.setSel(this, this.s, this.e); this.inval(); return true;
    }
    if (type === 'drag' && this.dragging) { const i = this.hit(lx, ly); this.s = Math.min(this.anchor, i); this.e = Math.max(this.anchor, i); Input.setSel(this, this.s, this.e); this.ensureVisible(); this.inval(); return true; }
    if (type === 'up' || type === 'cancel') { this.dragging = false; return true; }
    return false;
  }
  scroll(d) { this.layout(); this.sy = clamp(this.sy + d, 0, Math.max(0, this.vl.length - this.rows())); this.inval(); }
  render(g, t) {
    this.layout();
    const { x, y, w, h } = this.rect, rows = this.rows(), cols = this.cols(), gw = this.gw;
    g.rect(x, y, w, h, PAL.bg);
    const s = Math.min(this.s, this.e), e = Math.max(this.s, this.e);
    for (let r = 0; r < rows; r++) {
      const li = this.sy + r; if (li >= this.vl.length) break;
      const l = this.vl[li], yy = y + r * CH + 1;
      if (gw && l.first) g.text(lpad(l.ln + 1, 3), x, yy, l.ln === this.errLine ? PAL.red : PAL.dim);
      if (gw && l.ln === this.errLine) g.rect(x + gw - 3, yy - 1, 2, CH, PAL.red);
      const txt = this.value.slice(l.start + this.sx, l.end);
      g.text(txt, x + gw, yy, this.color, cols * CW);
      if (e > s && e > l.start && s < l.end + (l.soft ? 0 : 1)) {
        const a = Math.max(s, l.start) - l.start - this.sx, b = Math.min(e, l.end) - l.start - this.sx;
        const aa = clamp(a, 0, cols), bb = clamp(b, 0, cols);
        g.rect(x + gw + aa * CW, yy - 1, Math.max(2, (bb - aa) * CW), CH, PAL.amber);
        g.text(this.value.slice(l.start + this.sx + aa, l.start + this.sx + bb), x + gw + aa * CW, yy, PAL.bg);
      }
    }
    if (this.focused && Math.floor(t / 530) % 2 === 0) {
      const p = this.posOf(this.e), r = p.row - this.sy, c = p.col - this.sx;
      if (r >= 0 && r < rows && c >= 0 && c <= cols) g.rect(x + gw + c * CW - 1, y + r * CH, 2, CH - 1, PAL.amber);
    }
    if (this.vl.length > rows) { // scrollbar
      const th = Math.max(6, h * rows / this.vl.length), ty = y + (h - th) * (this.sy / Math.max(1, this.vl.length - rows));
      g.vline(x + w - 1, y, h, PAL.deep); g.rect(x + w - 2, ty, 2, th, PAL.dim);
    }
  }
}
