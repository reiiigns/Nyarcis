// ---- VIEW: pictures on the disk, dithered into the phosphor colors (or shown as they are) ----
const IMG_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico)$/i;
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const PICS = {
  is(f) { return !!f && !f.dir && DISK.binary(f) && (f.data.startsWith('data:image') || IMG_EXT.test(f.path)); },
  // every picture in a folder, for next and previous
  list(dir) { return VFS.list(dir).filter(f => this.is(f)).map(f => f.path).sort(); },
  // decode a data URL; resolves the image element or rejects
  load(data) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im); im.onerror = () => rej(new Error('this picture could not be read'));
      im.src = data;
    });
  },
  // save the screen as a picture, scaled down to at most 1280 wide
  snap() {
    const src = document.getElementById('screen'); if (!src) throw new Error('no screen to save');
    const k = Math.min(1, 1280 / src.width), c = makeCanvas(Math.round(src.width * k), Math.round(src.height * k));
    const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(src, 0, 0, c.width, c.height);
    const d = new Date(), z = n => String(n).padStart(2, '0');
    if (!VFS.exists('/home/pictures')) VFS.mkdir('/home/pictures');
    const p = VFS.uniq('/home/pictures', `snap-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`, '.png');
    VFS.write(p, c.toDataURL('image/png'));
    K.log('view', 'saved the screen to ' + p); K.notify('view', 'screen saved to ' + p);
    return p;
  },
};
class Viewer {
  constructor(a) { this.title = 'VIEW'; this.w = 380; this.h = 300; this.minW = 150; this.minH = 110; this.path = a.path || null; this.dither = a.dither !== false; this.hits = []; this.im = null; this.err = ''; this.cache = null; this.swipe = null; }
  init(win) { this.win = win; this.show(this.path); }
  sub() { return this.path ? VFS.base(this.path) : ''; }
  saveArgs() { return { path: this.path, dither: this.dither }; }
  status() { return this.err ? 'ERROR' : this.im ? (this.dither ? 'DITHER' : 'COLOR') : 'LOADING'; }
  show(p) {
    this.path = p; this.im = null; this.cache = null; this.err = '';
    const f = p && VFS.stat(p);
    if (!f) { this.err = p ? 'no such picture: ' + p : 'no picture open'; this.win && this.win.invalidate(); return; }
    if (!PICS.is(f)) { this.err = VFS.base(p) + ' is not a picture'; return; }
    const want = p;
    PICS.load(f.data).then(im => { if (this.path !== want) return; this.im = im; this.win.invalidate(); WM.saveSession(); })
      .catch(e => { if (this.path !== want) return; this.err = e.message; this.win.invalidate(); });
    this.win && this.win.invalidate();
  }
  step(d) {
    if (!this.path) return;
    const all = PICS.list(VFS.parent(this.path)); if (all.length < 2) return;
    const i = all.indexOf(this.path); this.show(all[(i + d + all.length) % all.length]);
  }
  // the picture fitted into w x h, dithered or not; redrawn only when something changes
  render(w, h) {
    const im = this.im, iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    const k = Math.min(w / iw, h / ih, this.dither ? 4 : 8), dw = Math.max(1, Math.round(iw * k)), dh = Math.max(1, Math.round(ih * k));
    const key = [dw, dh, this.dither, PAL.fg, this.path].join();
    if (this.cache && this.cache.key === key) return this.cache;
    const c = makeCanvas(dw, dh), x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.drawImage(im, 0, 0, dw, dh);
    if (this.dither) {
      const d = x.getImageData(0, 0, dw, dh), px = d.data;
      const lv = [PAL.bg, PAL.deep, PAL.dim, PAL.mid, PAL.fg].map(hexRGB), n = lv.length - 1;
      for (let yy = 0; yy < dh; yy++) for (let xx = 0; xx < dw; xx++) {
        const i = (yy * dw + xx) * 4, a = px[i + 3] / 255;
        const l = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255 * a;
        const t = (BAYER4[(yy & 3) * 4 + (xx & 3)] + 0.5) / 16;
        const q = Math.min(n, Math.floor(l * n + t)), c3 = lv[q];
        px[i] = c3[0]; px[i + 1] = c3[1]; px[i + 2] = c3[2]; px[i + 3] = 255;
      }
      x.putImageData(d, 0, 0);
    }
    return (this.cache = { key, c, dw, dh, iw, ih });
  }
  draw(g, w, h) {
    this.hits = [];
    const tb = CH + 5;
    let x = 2;
    x += btn(this, g, '<', x, 2, () => this.step(-1)) + 3;
    x += btn(this, g, '>', x, 2, () => this.step(1)) + 3;
    x += btn(this, g, this.dither ? 'DITHER' : 'COLOR', x, 2, () => { this.dither = !this.dither; this.cache = null; WM.saveSession(); }, { on: this.dither }) + 3;
    if (w > 260) x += btn(this, g, 'FOLDER', x, 2, () => WM.open('files', { path: this.path ? VFS.parent(this.path) : '/home/pictures' })) + 3;
    const area = { x: 2, y: tb, w: w - 4, h: h - tb - CH - 3 };
    g.rect(area.x, area.y, area.w, area.h, PAL.bg); g.frame(area.x - 1, area.y - 1, area.w + 2, area.h + 2, PAL.deep);
    let info = '';
    if (this.err) g.text(this.err, area.x + 4, area.y + 4, PAL.amber, area.w - 8);
    else if (!this.im) g.text('LOADING', area.x + 4, area.y + 4, PAL.dim);
    else {
      const r = this.render(area.w, area.h);
      g.ctx.drawImage(r.c, area.x + Math.floor((area.w - r.dw) / 2), area.y + Math.floor((area.h - r.dh) / 2));
      const f = VFS.stat(this.path), all = PICS.list(VFS.parent(this.path));
      info = `${r.iw}X${r.ih}  ${fmtBytes(DISK.rawBytes(f))}` + (all.length > 1 ? `  ${all.indexOf(this.path) + 1}/${all.length}` : '');
    }
    g.text(this.path ? VFS.base(this.path) + (info ? '  ' + info : '') : '', 3, h - CH - 1, PAL.dim, w - 6);
  }
  event(e) {
    if (hitBtn(this, e)) return true;
    if (e.type === 'key') {
      if (e.key === 'ArrowLeft') { this.step(-1); return true; }
      if (e.key === 'ArrowRight' || e.key === ' ') { this.step(1); return true; }
      if (e.key === 'd' || e.key === 'D') { this.dither = !this.dither; this.cache = null; this.win.invalidate(); return true; }
      return false;
    }
    // swipe sideways for the next or previous picture
    if (e.type === 'down') { this.swipe = { x: e.x, y: e.y }; return true; }
    if (e.type === 'up' && this.swipe) { const dx = e.x - this.swipe.x, dy = e.y - this.swipe.y; this.swipe = null; if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy) * 1.5) this.step(dx < 0 ? 1 : -1); return true; }
    if (e.type === 'cancel') { this.swipe = null; return true; }
    return false;
  }
  menu() {
    const items = [
      { label: this.dither ? 'SHOW IN COLOR' : 'DITHER IT', fn: () => { this.dither = !this.dither; this.cache = null; this.win.invalidate(); } },
      { label: 'NEXT PICTURE', fn: () => this.step(1) }, { label: 'PREVIOUS PICTURE', fn: () => this.step(-1) },
      { label: 'SAVE SCREENSHOT', fn: () => PICS.snap() },
    ];
    if (this.path) items.push({ label: 'SHOW IN FILES', fn: () => WM.open('files', { path: VFS.parent(this.path) }) });
    return items;
  }
}
APPS.view = { create: a => new Viewer(a), budget: 3 };
VFS.extra['/home/pictures/README.txt'] = `pictures go here.
drop images on the screen and they land in this folder.
"snap" in WIRED, or SAVE SCREENSHOT in a menu, saves the screen here.
double click a picture to open it in VIEW. swipe or use the arrow keys for the next one.
`;
