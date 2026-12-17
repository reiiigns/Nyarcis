// ---- sound: synthesized, silent until the first interaction ----
const SND = {
  ac: null, master: null, hum: null, started: false,
  on() { return K.settings.sound && this.started && this.ac; },
  start() {
    if (this.started) return;
    try {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
      this.ac = new AC(); this.master = this.ac.createGain(); this.master.gain.value = K.settings.sound ? 1 : 0; this.master.connect(this.ac.destination);
      // CRT hum: 60 Hz with a faint whine
      const g = this.ac.createGain(); g.gain.value = 0.012; g.connect(this.master);
      [[60, 1], [120, 0.5], [15734, 0.04]].forEach(([f, a]) => { const o = this.ac.createOscillator(); o.frequency.value = f; const og = this.ac.createGain(); og.gain.value = a; o.connect(og); og.connect(g); o.start(); });
      this.hum = g; this.started = true;
      if (this.ac.state === 'suspended') this.ac.resume();
    } catch (e) { this.ac = null; }
  },
  apply() { if (this.master) this.master.gain.setTargetAtTime(K.settings.sound ? 1 : 0, this.ac.currentTime, 0.05); },
  env(node, t, a, d) { const g = this.ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + d); node.connect(g); g.connect(this.master); return g; },
  noise(d) { const b = this.ac.createBuffer(1, Math.ceil(this.ac.sampleRate * d), this.ac.sampleRate); const ch = b.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; const s = this.ac.createBufferSource(); s.buffer = b; return s; },
  click() { if (!this.on()) return; const t = this.ac.currentTime; const s = this.noise(0.02); const f = this.ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; s.connect(f); this.env(f, t, 0.05, 0.018); s.start(t); },
  blip(freq = 880) { if (!this.on()) return; const t = this.ac.currentTime; const o = this.ac.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq / 2, t + 0.05); this.env(o, t, 0.025, 0.06); o.start(t); o.stop(t + 0.08); },
  degauss() { if (!this.on()) return; const t = this.ac.currentTime; const o = this.ac.createOscillator(); o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.7); this.env(o, t, 0.18, 0.8); o.start(t); o.stop(t + 0.85); const s = this.noise(0.4); const f = this.ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; s.connect(f); this.env(f, t, 0.04, 0.35); s.start(t); },
  modem() {
    if (!this.on()) return; let t = this.ac.currentTime;
    [[2100, 0.18], [1300, 0.08], [2400, 0.06], [980, 0.06], [1650, 0.1]].forEach(([f, d]) => { const o = this.ac.createOscillator(); o.frequency.value = f; this.env(o, t, 0.02, d); o.start(t); o.stop(t + d + 0.02); t += d * 0.9; });
    const s = this.noise(0.25); const fl = this.ac.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 1800; s.connect(fl); this.env(fl, t, 0.03, 0.25); s.start(t);
  },
};
