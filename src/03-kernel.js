// ---- kernel: tasks, scheduler accounting, log, notifications ----
const DEFAULT_SETTINGS = { scanlines: true, bloom: true, persistence: true, vignette: true, curvature: false, flicker: false, roll: true, sound: true, eye: true, superKey: 'alt', theme: 'green', saver: 5, keyrow: 'bottom', agent: 'claude', shareBase: '' };
const K = {
  tasks: new Map(), nextPid: 0, klog: [], klogSeq: 0, toasts: [],
  frame: 0, now: 0, dt: 16.7, fps: 60, frameHist: new Float32Array(240), heapHist: new Float32Array(240), histI: 0,
  settings: { ...DEFAULT_SETTINGS }, cmd: 'BOOT', bootAt: 0, lastInput: 0, idleNoted: false,
  FRAME_BUDGET: 1000 / 60,

  log(src, msg, level = 'info') {
    const line = { t: Date.now(), src, msg: String(msg), level, seq: ++this.klogSeq };
    this.klog.push(line); if (this.klog.length > 400) this.klog.shift();
    return line;
  },
  notify(from, text, level = 'info') {
    this.toasts.push({ from, text: String(text), level, t0: performance.now() });
    if (this.toasts.length > 4) this.toasts.shift();
    this.log(from, 'notify: ' + text, level);
    SND.blip(level === 'warn' ? 220 : 660);
  },
  spawn(spec) {
    const pid = this.nextPid++;
    const t = {
      pid, name: spec.name, kind: spec.kind || 'app', budget: spec.budget || 4, critical: !!spec.critical,
      last: 0, avg: 0, peak: 0, over: 0, overStreak: 0, calmStreak: 0, frames: 0, acc: 0,
      state: 'RUN', started: performance.now(), spec, win: null,
    };
    this.tasks.set(pid, t);
    this.log('kernel', `spawn pid ${pid} ${t.name} (budget ${t.budget.toFixed(1)} ms)`);
    try { spec.start && spec.start(t); } catch (e) { this.crash(t, e); }
    return t;
  },
  find(nameOrPid) {
    const n = String(nameOrPid).toLowerCase();
    if (/^\d+$/.test(n)) return this.tasks.get(+n) || null;
    for (const t of this.tasks.values()) if (t.name.toLowerCase() === n) return t;
    return null;
  },
  kill(pid, why = 'killed') {
    const t = this.tasks.get(pid);
    if (!t) return { ok: false, msg: `kill: no such pid ${pid}` };
    if (t.critical) return { ok: false, msg: `kill: pid ${pid} ${t.name} is critical, refusing` };
    this.tasks.delete(pid);
    t.state = 'DEAD';
    try { t.spec.stop && t.spec.stop(t, why); } catch (e) { /* stopping anyway */ }
    if (t.win) WM.dropWindow(t.win, why === 'crash' ? 'crash' : why === 'closed' ? 'close' : 'kill');
    this.log('kernel', `pid ${pid} ${t.name} ${why === 'closed' ? 'exited' : why}`, why === 'crash' ? 'warn' : 'info');
    return { ok: true, msg: `pid ${pid} ${t.name} ${why === 'closed' ? 'exited' : 'terminated'}` };
  },
  crash(t, err) {
    const msg = (err && err.message) || String(err);
    this.log('kernel', `pid ${t.pid} ${t.name} crashed: ${msg}`, 'warn');
    if (t.critical) return; // critical tasks log and continue
    t.state = 'CRASH';
    setTimeout(() => this.kill(t.pid, 'crash'), 0);
    this.notify('kernel', `pid ${t.pid} ${t.name} lost signal`, 'warn');
  },
  // run fn and charge its time to task t
  _stack: [],
  run(t, fn) {
    if (!t || t.state === 'DEAD' || t.state === 'CRASH') return;
    const fr = { t0: performance.now(), child: 0 }; this._stack.push(fr);
    try { return fn(); } catch (e) { this.crash(t, e); }
    finally {
      this._stack.pop(); const dur = performance.now() - fr.t0; t.acc += Math.max(0, dur - fr.child);
      const up = this._stack[this._stack.length - 1]; if (up) up.child += dur;
    }
  },
  shouldRun(t) { return t.state !== 'THROT' || (this.frame & 1) === 0; },
  tickAll(dt) {
    for (const t of [...this.tasks.values()]) {
      if (!t.spec.tick || !this.shouldRun(t)) continue;
      this.run(t, () => t.spec.tick(t, dt));
    }
  },
  endFrame() {
    for (const t of this.tasks.values()) {
      const ms = t.acc; t.acc = 0; t.frames++;
      t.last = ms; t.avg = t.avg * 0.92 + ms * 0.08; t.peak = Math.max(ms, t.peak * 0.995);
      if (ms > t.budget) t.over++;
      if (t.state === 'CRASH' || t.critical) continue;
      if (t.avg > t.budget * 2) { t.overStreak++; t.calmStreak = 0; } else { t.overStreak = 0; t.calmStreak++; }
      if (t.state === 'RUN' && t.overStreak > 90) {
        t.state = 'THROT';
        this.log('sched', `pid ${t.pid} ${t.name} throttled to 30 Hz (avg ${t.avg.toFixed(1)} ms > budget ${t.budget.toFixed(1)} ms)`, 'warn');
      } else if (t.state === 'THROT' && t.avg < t.budget && t.calmStreak > 240) {
        t.state = 'RUN'; this.log('sched', `pid ${t.pid} ${t.name} back to 60 Hz`);
      }
    }
  },
  heap() { const m = performance.memory; return m && m.usedJSHeapSize ? m.usedJSHeapSize : 0; },
  sampleFrame(ms) {
    this.frameHist[this.histI] = ms; this.heapHist[this.histI] = this.heap() || VFS.bytes();
    this.histI = (this.histI + 1) % this.frameHist.length;
  },
  load() { let s = 0; for (const t of this.tasks.values()) s += t.avg; return s / this.FRAME_BUDGET; },
  saveSettings() { try { VFS.write('/sys/settings.json', JSON.stringify(this.settings, null, 2)); } catch (e) { this.log('kernel', 'settings: ' + e.message, 'warn'); } },
  loadSettings() {
    this.settings = { ...DEFAULT_SETTINGS };
    try { if (VFS.exists('/sys/settings.json')) Object.assign(this.settings, JSON.parse(VFS.read('/sys/settings.json'))); }
    catch (e) { this.log('kernel', 'settings unreadable, using defaults', 'warn'); }
    if (!THEMES[this.settings.theme]) this.settings.theme = 'green';
    SHELL.setTheme(this.settings.theme, true);
  },
};
