// ---- CRT pass: low-res scene -> persistence -> warp -> bloom, scanlines, vignette ----
const CRT = {
  cv: null, d: null, scene: null, sg: null, phos: null, p: null, bloom: null, b: null, tmp: null, tctx: null, scan: null, vig: null,
  W: 960, H: 540, cssW: 0, cssH: 0, dpr: 1, kx: 2, ky: 2, degaussT: -1e9, rollAt: 0, rollT: -1e9, power: 1, powerTarget: 1, powerSpeed: 1,
  init(cv) { this.cv = cv; this.d = cv.getContext('2d'); this.rollAt = performance.now() + 15000; },
  resize(cssW, cssH) {
    cssW = Math.max(200, Math.round(cssW)); cssH = Math.max(200, Math.round(cssH));
    if (cssW === this.cssW && cssH === this.cssH) return false;
    this.cssW = cssW; this.cssH = cssH; this.dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const ms = Math.min(cssW, cssH);
    const k = ms < 600 ? Math.max(1, ms / 250) : Math.max(1.25, ms / 540);
    this.W = Math.floor(cssW / k); this.H = Math.floor(cssH / k);
    this.kx = cssW / this.W; this.ky = cssH / this.H;
    const cv = this.cv; cv.width = Math.round(cssW * this.dpr); cv.height = Math.round(cssH * this.dpr);
    cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
    this.scene = makeCanvas(this.W, this.H); this.sg = new G(this.scene.getContext('2d'));
    this.phos = makeCanvas(this.W, this.H); this.p = this.phos.getContext('2d'); this.p.fillStyle = PAL.bg; this.p.fillRect(0, 0, this.W, this.H);
    this.bloom = makeCanvas(Math.ceil(this.W / 4), Math.ceil(this.H / 4)); this.b = this.bloom.getContext('2d');
    this.tmp = makeCanvas(cv.width, cv.height); this.tctx = this.tmp.getContext('2d');
    // scanline overlay, one dark band per logical row
    this.scan = makeCanvas(cv.width, cv.height); const s = this.scan.getContext('2d'); const rowH = this.ky * this.dpr;
    s.fillStyle = 'rgba(0,0,0,0.38)'; for (let y = 0; y < this.H; y++) s.fillRect(0, (y + 0.58) * rowH, cv.width, rowH * 0.42);
    this.vig = makeCanvas(cv.width, cv.height); const v = this.vig.getContext('2d');
    const gr = v.createRadialGradient(cv.width / 2, cv.height / 2, Math.min(cv.width, cv.height) * 0.35, cv.width / 2, cv.height / 2, Math.hypot(cv.width, cv.height) * 0.56);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.6)'); v.fillStyle = gr; v.fillRect(0, 0, cv.width, cv.height);
    return true;
  },
  factor() { return this.kx * this.dpr; },
  warpActive(now) { return K.settings.curvature || now - this.degaussT < 900; },
  curveX(yn) { return K.settings.curvature ? 1 - 0.035 * yn * yn : 1; },
  curveY(xn) { return K.settings.curvature ? 1 - 0.045 * xn * xn : 1; },
  wobble(y, now) { const k = (now - this.degaussT) / 900; if (k >= 1 || k < 0) return 0; return Math.sin(y * 0.09 + now * 0.05) * 16 * (1 - k) * (1 - k); },
  toLogical(cx, cy) {
    const r = this.cv.getBoundingClientRect(); let X = cx - r.left, Y = cy - r.top;
    if (K.settings.curvature) {
      const xn = X / this.cssW * 2 - 1; Y = this.cssH / 2 + (Y - this.cssH / 2) / this.curveY(xn);
      const yn = Y / this.cssH * 2 - 1; X = this.cssW / 2 + (X - this.cssW / 2) / this.curveX(yn);
    }
    return { x: clamp(Math.floor(X / this.kx), 0, this.W - 1), y: clamp(Math.floor(Y / this.ky), 0, this.H - 1) };
  },
  toClient(lx, ly) { const r = this.cv.getBoundingClientRect(); return { x: r.left + lx * this.kx, y: r.top + ly * this.ky }; },
  degauss() { this.degaussT = performance.now(); SND.degauss(); },
  composite(t) {
    const now = performance.now(), S = K.settings, d = this.d, cv = this.cv, Wd = cv.width, Hd = cv.height;
    // phosphor persistence: old light decays toward the background, new light stays at its brightest
    const p = this.p;
    if (S.persistence) {
      const a = 1 - Math.pow(0.8, K.dt / 16.7);
      p.globalCompositeOperation = 'source-over'; p.fillStyle = `rgba(${hexRGB(PAL.bg).join(',')},${a.toFixed(3)})`; p.fillRect(0, 0, this.W, this.H);
      p.globalCompositeOperation = 'lighten'; p.drawImage(this.scene, 0, 0); p.globalCompositeOperation = 'source-over';
    } else p.drawImage(this.scene, 0, 0);
    // power on/off envelope
    if (this.power !== this.powerTarget) { const st = K.dt / 1000 * this.powerSpeed; this.power = this.power < this.powerTarget ? Math.min(this.powerTarget, this.power + st) : Math.max(this.powerTarget, this.power - st); }
    d.globalCompositeOperation = 'source-over'; d.globalAlpha = 1;
    d.fillStyle = '#000'; d.fillRect(0, 0, Wd, Hd);
    const f = this.factor(); const near = Math.abs(f - Math.round(f)) < 0.06;
    d.imageSmoothingEnabled = !(near || f >= 3);
    if (this.power < 1) {
      const pw = this.power, ease = pw * pw;
      const h = Math.max(2, Hd * ease), w = Wd * Math.min(1, 0.04 + pw * 2.2);
      d.drawImage(this.phos, (Wd - w) / 2, (Hd - h) / 2, w, h);
      d.globalCompositeOperation = 'lighter'; d.globalAlpha = (1 - pw) * 0.9; d.fillStyle = PAL.fg; d.fillRect((Wd - w) / 2, Hd / 2 - Math.max(1, h * 0.05), w, Math.max(2, h * 0.1));
      d.globalAlpha = 1; d.globalCompositeOperation = 'source-over';
    } else if (this.warpActive(now)) {
      // pass 1: rows bend in x; pass 2: columns bend in y
      const tc = this.tctx; tc.imageSmoothingEnabled = d.imageSmoothingEnabled; tc.fillStyle = '#000'; tc.fillRect(0, 0, Wd, Hd);
      const step = 2;
      for (let y = 0; y < this.H; y += step) {
        const yn = (y + step / 2) / this.H * 2 - 1, sx = this.curveX(yn), w = Wd * sx;
        tc.drawImage(this.phos, 0, y, this.W, step, (Wd - w) / 2 + this.wobble(y, now) * this.kx * this.dpr, y * this.ky * this.dpr, w, step * this.ky * this.dpr + 0.5);
      }
      if (K.settings.curvature) {
        const cs = 8;
        for (let x = 0; x < Wd; x += cs) { const xn = (x + cs / 2) / Wd * 2 - 1, sy = this.curveY(xn), h = Hd * sy; d.drawImage(this.tmp, x, 0, cs, Hd, x, (Hd - h) / 2, cs, h); }
      } else d.drawImage(this.tmp, 0, 0);
      if (now - this.degaussT < 900) { d.globalCompositeOperation = 'lighter'; d.globalAlpha = 0.25 * (1 - (now - this.degaussT) / 900); d.drawImage(this.tmp, 4, 0); d.globalAlpha = 1; d.globalCompositeOperation = 'source-over'; }
    } else d.drawImage(this.phos, 0, 0, Wd, Hd);
    if (S.bloom) {
      this.b.imageSmoothingEnabled = true; this.b.clearRect(0, 0, this.bloom.width, this.bloom.height);
      this.b.drawImage(this.phos, 0, 0, this.bloom.width, this.bloom.height);
      d.imageSmoothingEnabled = true; d.globalCompositeOperation = 'lighter'; d.globalAlpha = 0.32;
      d.drawImage(this.bloom, -Wd * 0.004, -Hd * 0.004, Wd * 1.008, Hd * 1.008);
      d.globalAlpha = 0.18; d.drawImage(this.bloom, -Wd * 0.02, -Hd * 0.02, Wd * 1.04, Hd * 1.04);
      d.globalAlpha = 1; d.globalCompositeOperation = 'source-over';
    }
    if (S.scanlines) d.drawImage(this.scan, 0, 0);
    if (S.roll) {
      if (now > this.rollAt) { this.rollT = now; this.rollAt = now + 25000 + ((K.frame * 7919) % 20000); }
      const k = (now - this.rollT) / 1600;
      if (k >= 0 && k < 1) { const y = k * (Hd + 120) - 60; const gr = d.createLinearGradient(0, y - 60, 0, y + 60); const fc = hexRGB(PAL.fg).join(','); gr.addColorStop(0, `rgba(${fc},0)`); gr.addColorStop(0.5, `rgba(${fc},0.05)`); gr.addColorStop(1, `rgba(${fc},0)`); d.fillStyle = gr; d.fillRect(0, y - 60, Wd, 120); }
    }
    if (S.vignette) d.drawImage(this.vig, 0, 0);
    if (S.flicker) { d.fillStyle = `rgba(0,0,0,${(0.02 + 0.03 * Math.abs(Math.sin(now * 0.037)) + Math.random() * 0.02).toFixed(3)})`; d.fillRect(0, 0, Wd, Hd); }
  },
};
