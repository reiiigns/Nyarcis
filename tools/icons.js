// draws the app icons (a dithered phosphor eye) into docs/; run once with @napi-rs/canvas on NODE_PATH
const fs = require('fs'), path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
for (const S of [192, 512, 180]) {
  const c = createCanvas(S, S), g = c.getContext('2d'), px = Math.max(2, Math.round(S / 96));
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  const cx = S / 2, cy = S / 2, R = S * 0.42;
  for (let y = 0; y < S; y += px) for (let x = 0; x < S; x += px) {
    const dx = (x - cx) / R, dy = (y - cy) / (R * 0.62), d = Math.hypot(dx, dy);
    const ir = Math.hypot(x - cx, y - cy) / (S * 0.17);
    let v = 0;
    if (d < 1) v = 0.18 + 0.25 * (1 - d);
    if (d < 1 && Math.abs(d - 0.97) < 0.04) v = 1;
    if (ir < 1) v = 0.55 + 0.45 * (1 - ir);
    if (ir < 0.42) v = 0;
    if (Math.hypot(x - cx + S * 0.05, y - cy + S * 0.05) < S * 0.035) v = 1;
    const t = (B[((y / px) % 4) * 4 + ((x / px) % 4)] + 0.5) / 16;
    if (v > t) { g.fillStyle = v > 0.8 ? '#b4ffd2' : '#39ff88'; g.fillRect(x, y, px, px); }
  }
  for (let y = 0; y < S; y += px * 2) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, S, Math.max(1, px / 2)); }
  fs.writeFileSync(path.join(__dirname, '..', 'docs', S === 180 ? 'apple-touch-icon.png' : `icon-${S}.png`), c.toBuffer('image/png'));
}
console.log('icons written');
