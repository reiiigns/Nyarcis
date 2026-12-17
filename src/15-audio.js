// ---- AUDIO: what Strudel is playing, as numbers sketches can read through A ----
// Every node the engine connects to its speakers is also connected to one analyser.
// The system's own clicks and hum use another audio context and are left out.
const AUDIO = {
  an: null, ctx: null, installed: false, frame: -1, sum: 0,
  A: { level: 0, bass: 0, mid: 0, high: 0, beat: 0, fft: new Uint8Array(512), wave: new Uint8Array(1024).fill(128), cycle: 0, playing: false },
  install() {
    const AN = globalThis.AudioNode;
    if (this.installed || !AN || !AN.prototype || typeof AN.prototype.connect !== 'function') return;
    const orig = AN.prototype.connect;
    AN.prototype.connect = function (dest, ...rest) {
      const out = orig.call(this, dest, ...rest);
      try { const c = this.context; if (c && dest && dest === c.destination && c !== SND.ac) AUDIO.attach(this, c, orig); } catch (e) {}
      return out;
    };
    this.installed = true;
  },
  attach(node, c, orig) {
    if (this.ctx !== c) {
      this.ctx = c; this.an = c.createAnalyser();
      this.an.fftSize = 1024; this.an.smoothingTimeConstant = 0.55;
    }
    orig.call(node, this.an);
  },
  // once per frame, however many sketches read it
  update() {
    if (this.frame === K.frame) return; this.frame = K.frame;
    const A = this.A; A.playing = SOUND.playing(); A.cycle = A.playing ? SOUND.now() : A.cycle;
    if (!this.an || !A.playing) {
      A.level *= 0.85; A.bass *= 0.85; A.mid *= 0.85; A.high *= 0.85; A.beat *= 0.8;
      if (!A.playing) { A.fft.fill(0); A.wave.fill(128); }
      return;
    }
    try { this.an.getByteFrequencyData(A.fft); this.an.getByteTimeDomainData(A.wave); } catch (e) { return; }
    let s = 0; for (let i = 0; i < A.wave.length; i++) { const v = (A.wave[i] - 128) / 128; s += v * v; }
    A.level = Math.min(1, Math.sqrt(s / A.wave.length) * 2.5);
    // bins are about 43 Hz wide at 44.1 kHz: bass to 250 Hz, mid to 2 kHz, high above
    const band = (a, b) => { let t = 0; for (let i = a; i < b; i++) t += A.fft[i]; return t / ((b - a) * 255); };
    const bass = band(1, 6);
    A.beat = bass > this.sum * 1.35 && bass > 0.25 ? 1 : A.beat * 0.85;
    this.sum = this.sum * 0.9 + bass * 0.1;
    A.bass = bass; A.mid = band(6, 47); A.high = band(47, 400);
  },
};

VFS.extra['/home/sketches/react.js'] =
`// SOUND REACTIVE / VOICE 3
// play a pattern in STRUDEL (F8), then watch this.
// A.level, A.bass, A.mid, A.high are 0 to 1. A.beat jumps to 1 on a kick.
// A.fft is 512 frequency bins, A.wave is 1024 samples, both 0 to 255.
// A.cycle is the Strudel cycle, A.playing is true while it plays.

function draw(ctx, t) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = P.bg;
  ctx.fillRect(0, 0, w, h);

  // spectrum, low notes on the left
  const n = 96, bw = w / n;
  for (let i = 0; i < n; i++) {
    const v = A.fft[Math.floor(Math.pow(i / n, 2) * 400) + 1] / 255;
    ctx.fillStyle = v > 0.7 ? P.data : v > 0.35 ? P.fg : P.dim;
    ctx.fillRect(i * bw, h - v * h * 0.8, Math.max(1, bw - 1), v * h * 0.8);
  }

  // the waveform as a line across the middle
  ctx.strokeStyle = P.fg;
  ctx.beginPath();
  for (let x = 0; x < w; x++) {
    const v = (A.wave[Math.floor(x / w * 1024)] - 128) / 128;
    const y = h * 0.35 + v * h * 0.3;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // a ring that kicks with the bass
  const r = 12 + A.bass * h * 0.25 + A.beat * 10;
  ctx.strokeStyle = A.beat > 0.5 ? P.data : P.mid;
  ctx.beginPath();
  ctx.arc(w - r - 10, r + 10, r, 0, Math.PI * 2);
  ctx.stroke();

  if (!A.playing) {
    ctx.fillStyle = P.dim;
    ctx.fillText('silent. press F8 and play a pattern', 8, 14);
  }
}
`;
