// ---- palette and drawing helpers ----
// phosphor themes: every color on screen comes from PAL, which a theme rewrites in place
const THEMES = {
  green: { bg: '#021007', fg: '#39ff88', mid: '#25b863', dim: '#146b3a', deep: '#0a3a1e', data: '#7fffe0', amber: '#ffb000', red: '#ff3b3b' },
  amber: { bg: '#120a02', fg: '#ffb84a', mid: '#c98a2a', dim: '#7a5216', deep: '#3a2608', data: '#ffe2a8', amber: '#ff6a3d', red: '#ff3b3b' },
  white: { bg: '#06080a', fg: '#e8f0ff', mid: '#a9b4c6', dim: '#5d6778', deep: '#262c36', data: '#ffffff', amber: '#ffb000', red: '#ff4b4b' },
  cyan:  { bg: '#020c10', fg: '#5ef0ff', mid: '#38a8c0', dim: '#1d6070', deep: '#0b2f3a', data: '#c8fbff', amber: '#ffb000', red: '#ff3b3b' },
};
const PAL = { ...THEMES.green };
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hexU32 = h => { const [r, g, b] = hexRGB(h); return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0; };
// switch PAL to a theme; returns a map from each old color to its new one, for text kept as color strings
function applyTheme(name) {
  const t = THEMES[name] || THEMES.green, map = new Map();
  for (const k of Object.keys(t)) { if (PAL[k] !== t[k]) map.set(PAL[k], t[k]); PAL[k] = t[k]; }
  return map;
}
class G {
  constructor(ctx) { this.ctx = ctx; ctx.imageSmoothingEnabled = false; }
  get w() { return this.ctx.canvas.width; }
  get h() { return this.ctx.canvas.height; }
  clear(c = PAL.bg) { const x = this.ctx; x.fillStyle = c; x.fillRect(0, 0, this.w, this.h); }
  rect(x, y, w, h, c) { if (w <= 0 || h <= 0) return; this.ctx.fillStyle = c; this.ctx.fillRect(x | 0, y | 0, w | 0, h | 0); }
  frame(x, y, w, h, c) {
    x |= 0; y |= 0; w |= 0; h |= 0; const t = this.ctx; t.fillStyle = c;
    t.fillRect(x, y, w, 1); t.fillRect(x, y + h - 1, w, 1); t.fillRect(x, y, 1, h); t.fillRect(x + w - 1, y, 1, h);
  }
  hline(x, y, w, c) { this.rect(x, y, w, 1, c); }
  vline(x, y, h, c) { this.rect(x, y, 1, h, c); }
  dash(x, y, w, c, on = 2, off = 2) { for (let i = 0; i < w; i += on + off) this.rect(x + i, y, Math.min(on, w - i), 1, c); }
  line(x0, y0, x1, y1, c) {
    const t = this.ctx; t.strokeStyle = c; t.lineWidth = 1; t.beginPath();
    t.moveTo(x0 + 0.5, y0 + 0.5); t.lineTo(x1 + 0.5, y1 + 0.5); t.stroke();
  }
  text(str, x, y, c = PAL.fg, max = 1e9) {
    str = String(str); const a = fontAtlas(c); const t = this.ctx; x |= 0; y |= 0;
    const n = Math.min(str.length, Math.max(0, Math.floor(max / CW)));
    for (let i = 0; i < n; i++) {
      const ch = str[i]; if (ch === ' ') continue;
      let gi = GLYPH_INDEX.get(ch); if (gi === undefined) gi = GLYPH_INDEX.get('?');
      t.drawImage(a, gi * CW, 0, CW, CH, x + i * CW, y, CW, CH);
    }
    return n * CW;
  }
  // inverted block: fg block, text in bg
  block(str, x, y, fill = PAL.fg, ink = PAL.bg, padX = 1) {
    str = String(str); const w = str.length * CW + padX * 2;
    this.rect(x, y - 1, w, CH, fill); this.text(str, x + padX, y, ink); return w;
  }
  field(label, value, x, y, on = true) {
    const w1 = this.text(label, x, y, on ? PAL.mid : PAL.dim);
    const w2 = this.block(value, x + w1 + 3, y, on ? PAL.fg : PAL.dim, PAL.bg);
    return w1 + 3 + w2;
  }
  clip(x, y, w, h) { const t = this.ctx; t.save(); t.beginPath(); t.rect(x, y, w, h); t.clip(); }
  unclip() { this.ctx.restore(); }
  ticks(x, y, w, h, c, n = 3) {
    // corner ticks outside the frame
    const r = (a, b, cw, ch) => this.rect(a, b, cw, ch, c);
    r(x - 2, y - 2, n, 1); r(x - 2, y - 2, 1, n);
    r(x + w + 1 - n, y - 2, n, 1); r(x + w + 1, y - 2, 1, n);
    r(x - 2, y + h + 1, n, 1); r(x - 2, y + h + 2 - n, 1, n);
    r(x + w + 1 - n, y + h + 1, n, 1); r(x + w + 1, y + h + 2 - n, 1, n);
  }
  noise(x, y, w, h, density, c) {
    const t = this.ctx; t.fillStyle = c; const n = (w * h * density) | 0;
    for (let i = 0; i < n; i++) t.fillRect(x + ((Math.random() * w) | 0), y + ((Math.random() * h) | 0), 1 + (Math.random() < 0.3 ? 1 : 0), 1);
  }
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const pad = (s, n, ch = ' ') => { s = String(s); return s.length >= n ? s.slice(0, n) : s + ch.repeat(n - s.length); };
const lpad = (s, n, ch = ' ') => { s = String(s); return s.length >= n ? s.slice(-n) : ch.repeat(n - s.length) + s; };
const fmtBytes = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
const fmtTime = (d = new Date()) => [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => lpad(n, 2, '0')).join(':');
const fmtDate = ms => { const d = new Date(ms); return d.getFullYear() + '-' + lpad(d.getMonth() + 1, 2, '0') + '-' + lpad(d.getDate(), 2, '0') + ' ' + lpad(d.getHours(), 2, '0') + ':' + lpad(d.getMinutes(), 2, '0'); };

// tiny line glyph icons, 15x13, drawn with rects
const ICONS = {
  strudel(g, x, y, c) { g.frame(x, y, 15, 13, c); const hs = [3, 6, 2, 8, 4, 7]; hs.forEach((h, i) => g.rect(x + 2 + i * 2, y + 11 - h, 1, h, c)); },
  steps(g, x, y, c) { g.frame(x, y, 15, 13, c); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) ((i + j * 3) % 3 === 0 ? g.rect : g.frame).call(g, x + 2 + i * 3, y + 2 + j * 3, 2, 2, (i + j * 3) % 3 === 0 ? PAL.data : c); },
  agent(g, x, y, c) { g.frame(x, y + 1, 15, 9, c); g.rect(x + 3, y + 10, 2, 3, c); g.hline(x + 3, y + 4, 9, c); g.hline(x + 3, y + 7, 5, PAL.data); },
  keys(g, x, y, c) { g.frame(x, y + 2, 15, 10, c); for (let i = 0; i < 4; i++) { g.rect(x + 2 + i * 3, y + 4, 2, 2, c); g.rect(x + 2 + i * 3, y + 7, 2, 2, c); } g.hline(x + 4, y + 10, 7, c); },
  files(g, x, y, c) { g.frame(x, y + 3, 15, 10, c); g.rect(x, y + 1, 6, 2, c); g.hline(x + 2, y + 6, 11, c); g.hline(x + 2, y + 9, 8, c); },
  wave(g, x, y, c) { g.frame(x, y, 15, 13, c); let py = 6; for (let i = 0; i < 13; i++) { const yy = 6 + Math.round(Math.sin(i * 0.9) * 3 * Math.sin(i * 0.3 + 0.4)); g.rect(x + 1 + i, Math.min(py, yy) + y, 1, Math.abs(yy - py) + 1, c); py = yy; } },
  wired(g, x, y, c) { g.frame(x, y, 15, 13, c); g.rect(x + 3, y + 4, 1, 1, c); g.rect(x + 4, y + 5, 1, 1, c); g.rect(x + 5, y + 6, 1, 1, c); g.rect(x + 4, y + 7, 1, 1, c); g.rect(x + 3, y + 8, 1, 1, c); g.hline(x + 7, y + 8, 5, c); },
  notes(g, x, y, c) { g.frame(x + 1, y, 13, 13, c); g.hline(x + 3, y + 3, 9, c); g.hline(x + 3, y + 6, 9, c); g.hline(x + 3, y + 9, 5, c); g.rect(x + 10, y + 9, 3, 3, c); },
  memory(g, x, y, c) { g.frame(x, y, 15, 13, c); [3, 7, 5, 9, 4].forEach((hh, i) => g.rect(x + 2 + i * 2.4, y + 11 - hh, 2, hh, c)); },
  display(g, x, y, c) { g.frame(x, y, 15, 11, c); g.hline(x + 4, y + 12, 7, c); for (let i = 2; i < 10; i += 2) g.hline(x + 2, y + i, 11, PAL.dim); g.rect(x + 6, y + 4, 3, 3, c); },
  app(g, x, y, c) { g.frame(x, y, 15, 13, c); g.ticks(x + 3, y + 3, 9, 7, c, 2); g.rect(x + 6, y + 5, 3, 3, PAL.data); },
  dir(g, x, y, c) { g.frame(x, y + 2, 9, 6, c); g.rect(x, y + 1, 4, 1, c); },
  txt(g, x, y, c) { g.frame(x + 1, y, 7, 8, c); g.hline(x + 3, y + 2, 3, c); g.hline(x + 3, y + 4, 3, c); },
  js(g, x, y, c) { g.frame(x, y, 9, 8, c); g.rect(x + 2, y + 2, 1, 4, PAL.data); g.rect(x + 5, y + 2, 2, 1, PAL.data); g.rect(x + 5, y + 4, 2, 1, PAL.data); },
};
