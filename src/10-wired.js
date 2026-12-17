// ---- app helpers ----
const APPS = {};
function btn(app, g, label, x, y, fn, o = {}) {
  const w = label.length * CW + 6, h = CH + 1;
  const c = o.disabled ? PAL.dim : o.warn ? PAL.amber : o.on ? PAL.bg : PAL.fg;
  if (o.on) g.rect(x, y, w, h, PAL.fg); g.frame(x, y, w, h, o.disabled ? PAL.dim : o.warn ? PAL.amber : PAL.fg);
  g.text(label, x + 3, y + 1, c);
  if (!o.disabled) (app.hits || (app.hits = [])).push({ x, y, w, h, fn, label });
  return w;
}
function hitBtn(app, e) {
  if (e.type !== 'down' || !app.hits) return false;
  const pad = Input.coarse ? 4 : 1;
  for (const h of app.hits) if (e.x >= h.x - pad && e.y >= h.y - pad && e.x < h.x + h.w + pad && e.y < h.y + h.h + pad) { SND.click(); h.fn(); app.win && app.win.invalidate(); return true; }
  return false;
}
function openPath(p) {
  const s = VFS.stat(p); if (!s) throw new Error('no such file: ' + p);
  if (s.dir) return WM.open('files', { path: p });
  if (DISK.audio(s)) { SAMPLES.preview(p); return null; }
  if (PICS.is(s)) return WM.open('view', { path: p });
  if (DISK.binary(s)) { K.notify("files", `${VFS.base(p)} (${DISK.mime(s)}, ${fmtBytes(DISK.rawBytes(s))}) stays on the disk and goes along in backups`); return null; }
  if (p.endsWith('.js')) return WM.open('waveform', { path: p });
  if (p.endsWith('.app')) return WM.open('sketch', { app: p });
  if (p.endsWith('.str')) return WM.open(SEQ.parse(s.data) ? 'steps' : 'strudel', { path: p });
  return WM.open('notes', { path: p });
}
function words(line) {
  const out = []; let cur = null, q = null;
  for (const ch of line) {
    if (q) { if (ch === q) q = null; else cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; if (cur === null) cur = ''; continue; }
    if (/\s/.test(ch)) { if (cur !== null) out.push(cur); cur = null; continue; }
    if (ch === '>' ) { if (cur !== null) out.push(cur); cur = null; if (out[out.length - 1] === '>') out[out.length - 1] = '>>'; else out.push('>'); continue; }
    cur = (cur || '') + ch;
  }
  if (cur !== null) out.push(cur);
  return out;
}

// ---- WIRED: a terminal that operates on the running system ----
class Wired {
  constructor(a) { this.title = 'WIRED'; this.w = 440; this.h = 270; this.minW = 170; this.minH = 80; this.lines = []; this.cwd = a.cwd && VFS.isDir(a.cwd) ? a.cwd : '/home'; this.input = ''; this.s = 0; this.e = 0; this.hist = []; this.hi = -1; this.scroll = 0; this.focused = false; this.wrapKey = ''; }
  init(win) {
    this.win = win;
    try { this.hist = VFS.exists('/home/.wired_history') ? VFS.read('/home/.wired_history').split('\n').filter(Boolean) : []; } catch (e) {}
    this.print(`${OS_NAME} ${OS_VERSION} / WIRED`, PAL.fg);
    this.print(`${K.tasks.size} tasks present. type help.`, PAL.mid);
    SND.modem();
  }
  sub() { return this.cwd; }
  status() { return this.focused ? 'PROMPT' : 'IDLE'; }
  saveArgs() { return { cwd: this.cwd }; }
  prompt() { return 'navi:' + (this.cwd === '/home' ? '~' : this.cwd.replace(/^\/home\//, '~/')) + '> '; }
  get value() { return this.input; }
  print(text, c = PAL.fg) { for (const l of String(text).split('\n')) this.lines.push({ t: l, c }); if (this.lines.length > 800) this.lines.splice(0, this.lines.length - 800); this.scroll = 0; this.win && this.win.invalidate(); }
  err(text) { this.print(text, PAL.amber); }
  onInput(v, s, e) { const nv = v.replace(/\n/g, ''); if (nv !== v) { Input.setValue(this, nv); } this.input = nv; this.s = Math.min(s, nv.length); this.e = Math.min(e, nv.length); this.win.invalidate(); }
  onSel(s, e) { this.s = s; this.e = e; this.win.invalidate(); }
  onBlur() { this.focused = false; this.win.invalidate(); }
  setInput(v) { this.input = v; this.s = this.e = v.length; Input.setValue(this, v); Input.setSel(this, v.length, v.length); this.win.invalidate(); }
  onKey(ev) {
    if (ev.key === 'Enter') { const line = this.input; this.setInput(''); this.exec(line); return true; }
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      if (!this.hist.length) return true;
      this.hi = ev.key === 'ArrowUp' ? (this.hi < 0 ? this.hist.length - 1 : Math.max(0, this.hi - 1)) : (this.hi < 0 ? -1 : this.hi + 1);
      if (this.hi >= this.hist.length) this.hi = -1;
      this.setInput(this.hi < 0 ? '' : this.hist[this.hi]); return true;
    }
    if (ev.key === 'Tab') { this.complete(); return true; }
    if (ev.key === 'l' && ev.ctrlKey) { this.lines = []; this.win.invalidate(); return true; }
    if (ev.key === 'c' && ev.ctrlKey && this.s === this.e) { this.print(this.prompt() + this.input + '^C', PAL.dim); this.setInput(''); return true; }
    if (ev.key === 'PageUp') { this.scroll += 8; this.win.invalidate(); return true; }
    if (ev.key === 'PageDown') { this.scroll = Math.max(0, this.scroll - 8); this.win.invalidate(); return true; }
    return false;
  }
  complete() {
    const v = this.input.slice(0, this.e); const m = /(\S*)$/.exec(v); const frag = m[1];
    const first = !/\s/.test(v.trim()) && !v.endsWith(' ');
    let cands;
    if (first) cands = Object.keys(CMDS).filter(c => c.startsWith(frag)).map(c => c + ' ');
    else {
      const dirPart = frag.includes('/') ? frag.slice(0, frag.lastIndexOf('/') + 1) : '';
      const base = frag.slice(dirPart.length); const dir = VFS.norm(dirPart || '.', this.cwd);
      cands = VFS.isDir(dir) ? VFS.list(dir).map(f => VFS.base(f.path) + (f.dir ? '/' : ' ')).filter(n => n.startsWith(base)).map(n => dirPart + n) : [];
      if (/^(open|spawn)\s/.test(v)) cands = cands.concat(Object.keys(APPS).concat(['presence', 'klogd', 'vfsd']).filter(a => a.startsWith(frag)).map(a => a + ' '));
    }
    if (cands.length === 1) this.setInput(v.slice(0, v.length - frag.length) + cands[0] + this.input.slice(this.e));
    else if (cands.length > 1) {
      let pre = cands[0]; for (const c of cands) while (!c.startsWith(pre)) pre = pre.slice(0, -1);
      if (pre.length > frag.length) this.setInput(v.slice(0, v.length - frag.length) + pre + this.input.slice(this.e));
      else { this.print(this.prompt() + this.input, PAL.dim); this.print(cands.join('  '), PAL.mid); }
    }
  }
  exec(line) {
    this.print(this.prompt() + line, PAL.mid);
    line = line.trim(); if (!line) return;
    if (this.hist[this.hist.length - 1] !== line) { this.hist.push(line); if (this.hist.length > 200) this.hist.shift(); VFS.write('/home/.wired_history', this.hist.join('\n')); }
    this.hi = -1;
    let argv = words(line); let redir = null;
    const ri = argv.findIndex(a => a === '>' || a === '>>');
    if (ri >= 0) { redir = { mode: argv[ri], path: VFS.norm(argv[ri + 1] || '', this.cwd) }; if (!argv[ri + 1]) return this.err('syntax: missing file after ' + argv[ri]); argv = argv.slice(0, ri); }
    const cmd = argv[0], f = CMDS[cmd];
    if (!f) return this.err(`${cmd}: not found. type help.`);
    K.cmd = cmd.toUpperCase() + (argv[1] ? ' ' + argv[1] : '');
    const out = [];
    const io = { out: (s, c) => out.push([String(s), c]), err: s => out.push([String(s), PAL.amber]) };
    let ret = null;
    try { ret = f.call(this, argv.slice(1), io); } catch (e) { io.err(`${cmd}: ${e.message}`); }
    // a command that waits (export, share, installapp) prints straight to the screen once it is done
    if (ret && typeof ret.then === 'function') {
      ret.catch(e => io.err(`${cmd}: ${e && e.message || e}`)).finally(() => { io.out = (s, c) => this.print(String(s), c || PAL.fg); io.err = s => this.print(String(s), PAL.amber); out.splice(0).forEach(o => this.print(o[0], o[1] || PAL.fg)); this.win && this.win.invalidate(); });
      if (!redir) return;
    }
    if (redir) {
      const text = out.filter(o => o[1] !== PAL.amber).map(o => o[0]).join('\n');
      try { const prev = redir.mode === '>>' && VFS.exists(redir.path) ? VFS.read(redir.path) + '\n' : ''; VFS.write(redir.path, prev + text); } catch (e) { this.err(e.message); }
      out.filter(o => o[1] === PAL.amber).forEach(o => this.print(o[0], o[1]));
    } else out.forEach(o => this.print(o[0], o[1] || PAL.fg));
  }
  event(e) {
    if (e.type === 'down') { this.focused = true; Input.focusEditor(this); this.win.invalidate(); return true; }
    if (e.type === 'wheel') { this.scroll = Math.max(0, this.scroll - e.dy * 3); this.win.invalidate(); return true; }
    if (e.type === 'drag' && this.dragY !== undefined) { return true; }
    if (e.type === 'key') { this.focused = true; Input.focusEditor(this); if (e.key.length === 1 && !e.ctrl) Input.insertText(e.key); return true; }
    return false;
  }
  menu() { return [{ label: 'CLEAR', fn: () => { this.lines = []; this.win.invalidate(); } }, { label: 'COPY LAST OUTPUT', fn: () => { const t = this.lines.slice(-20).map(l => l.t).join('\n'); try { navigator.clipboard.writeText(t); K.notify('wired', 'copied 20 lines'); } catch (e) { K.notify('wired', 'clipboard refused', 'warn'); } } }]; }
  caretScreen() { if (!this.focused || !this.cpos) return null; const o = this.win.contentOrigin(); return { x: o.x + this.cpos.x, y: o.y + this.cpos.y }; }
  draw(g, w, h, t) {
    const cols = Math.max(10, Math.floor((w - 6) / CW)), rows = Math.floor((h - 4) / CH);
    const vis = [];
    for (const l of this.lines) { if (!l.t.length) { vis.push(l); continue; } for (let i = 0; i < l.t.length; i += cols) vis.push({ t: l.t.slice(i, i + cols), c: l.c }); }
    const pr = this.prompt(), full = pr + this.input;
    const inRows = []; for (let i = 0; i < Math.max(1, full.length + 1); i += cols) inRows.push(i);
    const total = vis.length + inRows.length;
    this.scroll = clamp(this.scroll, 0, Math.max(0, total - rows));
    const start = Math.max(0, total - rows - this.scroll);
    for (let r = 0; r < rows; r++) {
      const i = start + r, y = 3 + r * CH;
      if (i < vis.length) g.text(vis[i].t, 3, y, vis[i].c);
      else if (i - vis.length < inRows.length) {
        const k = i - vis.length, off = inRows[k], seg = full.slice(off, off + cols);
        g.text(seg.slice(0, Math.max(0, pr.length - off)), 3, y, PAL.mid);
        if (pr.length - off < seg.length) g.text(seg.slice(Math.max(0, pr.length - off)), 3 + Math.max(0, pr.length - off) * CW, y, PAL.fg);
        const s = Math.min(this.s, this.e) + pr.length, e = Math.max(this.s, this.e) + pr.length;
        if (e > s && e > off && s < off + cols) { const a = Math.max(s, off) - off, b = Math.min(e, off + cols) - off; g.rect(3 + a * CW, y - 1, (b - a) * CW, CH, PAL.amber); g.text(full.slice(off + a, off + b), 3 + a * CW, y, PAL.bg); }
        const c = this.e + pr.length;
        if (c >= off && c < off + cols + (k === inRows.length - 1 ? 1 : 0)) {
          this.cpos = { x: 3 + (c - off) * CW, y };
          if (this.focused && Math.floor(t / 530) % 2 === 0) g.rect(3 + (c - off) * CW, y - 1, CW - 1, CH - 1, PAL.amber);
          else if (!this.focused) g.frame(3 + (c - off) * CW, y - 1, CW - 1, CH - 1, PAL.dim);
          if (this.focused && Math.floor(t / 530) % 2 === 0 && full[c]) g.text(full[c], 3 + (c - off) * CW, y, PAL.bg);
        }
      }
    }
    if (this.scroll) g.block(`SCROLL -${this.scroll}`, w - 70, 3, PAL.dim, PAL.bg);
  }
}
APPS.wired = { create: a => new Wired(a), budget: 3 };

const HELP = [
  ['help', 'this list'], ['ls [-l] [path]', 'list files'], ['cd <path>', 'change directory'], ['pwd', 'print directory'],
  ['cat <file>', 'print a file'], ['echo <text> [> file]', 'print, or write a file'], ['touch <file>', 'create an empty file'],
  ['mkdir <dir>', 'make a directory'], ['rm [-r] <path>', 'remove'], ['mv <a> <b>', 'move or rename'], ['cp <a> <b>', 'copy a file'],
  ['open <app|path>', 'open an app or file'], ['edit <file>', 'open a file in its editor'], ['ps', 'list tasks and frame budgets'],
  ['kill <pid|name>', 'end a task'], ['spawn <daemon>', 'start presence, klogd or vfsd'], ['notify <text>', 'post a notification'],
  ['dmesg [n]', 'kernel log'], ['install <sketch.js> [title]', 'put a sketch on the desktop'], ['uninstall <name>', 'remove it'],
  ['apps', 'list installed apps'], ['crt [setting on|off]', 'display settings'], ['df', 'disk usage'], ['sync', 'write the disk now'],
  ['theme [green|amber|white|cyan]', 'phosphor color'], ['saver [minutes|now|off]', 'the screensaver'],
  ['export', 'download the whole disk'], ['copydisk', 'the whole disk to the clipboard'], ['import [file]', 'load a disk backup'], ['samples', 'your sounds for STRUDEL'],
  ['snap', 'save the screen as a picture'], ['share <file>', 'a sketch or pattern as a link'], ['share open <code>', 'open a shared link or code'],
  ['installapp', 'install ' + OS_NAME + ' as an app'], ['agent [name]', 'list or pick the chat agent'],
  ['ws [n]', 'show or switch workspace'], ['tile [auto]', 'tile now, or keep it tiled'], ['drop', 'the drop-down WIRED'], ['keys', 'the SUPER key sheet'],
  ['uptime', 'time since boot'], ['date', 'date and time'], ['history', 'past commands'], ['clear', 'clear the screen'], ['reboot', 'restart the system'],
];
const CMDS = {
  help(a, io) { const w = Math.max(...HELP.map(h => h[0].length)) + 2; for (const [c, d] of HELP) io.out(pad(c, w) + d, PAL.fg); io.out('tab completes. up and down walk history.', PAL.mid); },
  pwd(a, io) { io.out(this.cwd); },
  cd(a, io) { const p = VFS.norm(a[0] || '/home', this.cwd); if (!VFS.isDir(p)) throw new Error('not a directory: ' + p); this.cwd = p; },
  ls(a, io) {
    const long = a[0] === '-l'; if (long) a = a.slice(1);
    const p = VFS.norm(a[0] || '.', this.cwd); const s = VFS.stat(p); if (!s) throw new Error('no such file: ' + p);
    const list = s.dir ? VFS.list(p) : [s];
    if (!list.length) return io.out('(empty)', PAL.dim);
    if (long) for (const f of list) io.out(`${f.dir ? 'd' : '-'} ${lpad(f.dir ? '-' : f.data.length, 7)} ${fmtDate(f.mtime)} ${VFS.base(f.path)}${f.dir ? '/' : ''}`, f.dir ? PAL.data : PAL.fg);
    else io.out(list.map(f => VFS.base(f.path) + (f.dir ? '/' : '')).join('  '));
  },
  cat(a, io) { if (!a.length) throw new Error('usage: cat <file>'); for (const x of a) io.out(VFS.read(VFS.norm(x, this.cwd))); },
  echo(a, io) { io.out(a.join(' ')); },
  touch(a, io) { for (const x of a) { const p = VFS.norm(x, this.cwd); if (!VFS.exists(p)) VFS.write(p, ''); } },
  mkdir(a, io) { if (!a.length) throw new Error('usage: mkdir <dir>'); for (const x of a) VFS.mkdir(VFS.norm(x, this.cwd)); },
  rm(a, io) { const r = a[0] === '-r'; if (r) a = a.slice(1); if (!a.length) throw new Error('usage: rm [-r] <path>'); for (const x of a) { const p = VFS.norm(x, this.cwd); if (p === '/' || p === '/home' || p === '/sys') throw new Error('refusing to remove ' + p); VFS.rm(p, r); } if (a.some(x => VFS.norm(x, this.cwd).startsWith('/apps'))) SHELL.loadIcons(); },
  mv(a, io) { if (a.length < 2) throw new Error('usage: mv <a> <b>'); const to = VFS.move(VFS.norm(a[0], this.cwd), VFS.norm(a[1], this.cwd)); io.out('-> ' + to, PAL.mid); },
  cp(a, io) { if (a.length < 2) throw new Error('usage: cp <a> <b>'); let b = VFS.norm(a[1], this.cwd); const src = VFS.norm(a[0], this.cwd); if (VFS.isDir(b)) b += '/' + VFS.base(src); VFS.write(b, VFS.read(src)); },
  open(a, io) {
    if (!a.length) throw new Error('usage: open <app|path>. apps: ' + Object.keys(APPS).filter(k => k !== 'sketch').join(' '));
    const n = a[0].toLowerCase();
    if (APPS[n] && n !== 'sketch') { if (n === 'waveform' || n === 'notes' || n === 'strudel') SHELL.openBuiltin(n); else WM.open(n); return io.out('opened ' + n, PAL.mid); }
    openPath(VFS.norm(a[0], this.cwd)); io.out('opened ' + a[0], PAL.mid);
  },
  edit(a, io) { if (!a.length) throw new Error('usage: edit <file>'); const p = VFS.norm(a[0], this.cwd); if (!VFS.exists(p)) VFS.write(p, ''); openPath(p); },
  ps(a, io) {
    io.out('PID NAME       KIND    STATE  BUDGET   LAST    AVG   PEAK  OVER', PAL.mid);
    for (const t of K.tasks.values()) io.out(`${lpad(t.pid, 3)} ${pad(t.name, 10)} ${pad(t.kind, 7)} ${pad(t.state, 5)} ${lpad(t.budget.toFixed(1), 5)}ms ${lpad(t.last.toFixed(2), 6)} ${lpad(t.avg.toFixed(2), 6)} ${lpad(t.peak.toFixed(2), 6)} ${lpad(t.over, 5)}`, t.state === 'THROT' ? PAL.amber : PAL.fg);
    io.out(`${K.tasks.size} tasks. load ${Math.round(K.load() * 100)}% of a ${K.FRAME_BUDGET.toFixed(1)} ms frame.`, PAL.mid);
  },
  kill(a, io) {
    if (!a.length) throw new Error('usage: kill <pid|name>');
    for (const x of a) { const t = K.find(x); if (!t) { io.err('kill: no such task ' + x); continue; } const r = K.kill(t.pid, 'killed'); r.ok ? io.out(r.msg, PAL.mid) : io.err(r.msg); }
  },
  spawn(a, io) {
    const n = (a[0] || '').toLowerCase();
    if (DAEMONS[n] && n !== 'kernel' && n !== 'shell') { const r = DAEMONS[n].spawn(); return r.ok ? io.out(r.msg, PAL.mid) : io.err(r.msg); }
    if (APPS[n] && n !== 'sketch') { WM.open(n); return io.out('opened ' + n, PAL.mid); }
    throw new Error('usage: spawn <presence|klogd|vfsd|app>');
  },
  notify(a, io) { if (!a.length) throw new Error('usage: notify <text>'); K.notify('wired', a.join(' ')); },
  dmesg(a, io) { const n = Math.abs(parseInt(a[0], 10)) || 20; for (const l of K.klog.slice(-n)) io.out(`${fmtTime(new Date(l.t))} ${l.src}: ${l.msg}`, l.level === 'warn' ? PAL.amber : PAL.fg); },
  install(a, io) { if (!a.length) throw new Error('usage: install <sketch.js> [title]'); io.out(SKETCH.install(VFS.norm(a[0], this.cwd), a.slice(1).join(' ')), PAL.mid); },
  uninstall(a, io) { if (!a.length) throw new Error('usage: uninstall <name>'); const n = a[0].replace(/\.app$/, ''); const p = '/apps/' + n + '.app'; VFS.rm(p); SHELL.loadIcons(); io.out('removed ' + p, PAL.mid); },
  apps(a, io) { const l = VFS.list('/apps'); if (!l.length) return io.out('nothing installed. try: install /home/sketches/terrain.js', PAL.dim); for (const f of l) { try { const d = JSON.parse(f.data); io.out(`${pad(VFS.base(f.path), 18)} ${d.sketch}`); } catch (e) { io.err(f.path + ': unreadable'); } } },
  crt(a, io) {
    const keys = Object.keys(DEFAULT_SETTINGS).filter(k => typeof DEFAULT_SETTINGS[k] === 'boolean');
    if (!a.length) { for (const k of keys) io.out(`${pad(k, 12)} ${K.settings[k] ? 'on' : 'off'}`, K.settings[k] ? PAL.fg : PAL.dim); return; }
    const k = a[0].toLowerCase(); if (!keys.includes(k)) throw new Error('settings: ' + keys.join(' '));
    if (a[1] && !/^(on|off)$/i.test(a[1])) throw new Error('usage: crt ' + k + ' [on|off]');
    K.settings[k] = a[1] ? a[1].toLowerCase() === 'on' : !K.settings[k]; K.saveSettings(); if (k === 'sound') { SND.start(); SND.apply(); } if (k === 'eye') SHELL.setEye(K.settings.eye);
    io.out(`${k} ${K.settings[k] ? 'on' : 'off'}`, PAL.mid);
  },
  df(a, io) { io.out(`backend   ${VFS.backend === 'idb' ? 'indexeddb:' + VFS_DB : VFS.backend}`); io.out(`files     ${VFS.count()}`); io.out(`size      ${fmtBytes(VFS.bytes())}`); io.out(`unsynced  ${VFS.dirty.size}`); io.out(`last sync ${VFS.lastSync ? fmtTime(new Date(VFS.lastSync)) : 'never'}`); if (VFS.error) io.err('error     ' + VFS.error); },
  sync(a, io) { const n = VFS.dirty.size; VFS.sync().then(() => this.print(`synced ${n} paths`, PAL.mid)); },
  uptime(a, io) { const s = Math.floor((performance.now() - K.bootAt) / 1000); io.out(`up ${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m ${s % 60}s, ${K.tasks.size} tasks, frame ${K.frame}`); },
  date(a, io) { io.out(new Date().toString()); },
  history(a, io) { this.hist.slice(-30).forEach((h, i) => io.out(`${lpad(this.hist.length - Math.min(30, this.hist.length) + i + 1, 4)}  ${h}`)); },
  clear() { this.lines = []; },
  reboot(a, io) { io.out('rebooting.', PAL.amber); setTimeout(() => BOOT.reboot(), 300); },
  ws(a, io) {
    if (a.length) { const n = +a[0]; if (!(n >= 1 && n <= WM.WS_N)) throw new Error('usage: ws [1-' + WM.WS_N + ']'); WM.goWs(n); return; }
    for (let n = 1; n <= WM.WS_N; n++) { const ws = WM.wins.filter(w => w.ws === n); io.out(`${n === WM.ws ? '*' : ' '} ${n}  ${ws.length ? ws.map(w => w.app.title.toLowerCase()).join(' ') : '-'}`, n === WM.ws ? PAL.fg : PAL.mid); }
  },
  tile(a, io) {
    if ((a[0] || '').toLowerCase() === 'auto') { KEYS.autoTile(); return io.out(`workspace ${WM.ws} auto-tiling ${WM.isAuto() ? 'on' : 'off'}`, PAL.mid); }
    if (a.length) throw new Error('usage: tile [auto]');
    KEYS.tile(); io.out('tiled ' + WM.vis().length + ' windows', PAL.mid);
  },
  drop(a, io) { DROP.toggle(); },
  keys(a, io) { WM.open('keys'); io.out('SUPER is ' + KEYS.name().toLowerCase() + '. hold it a moment for a hint.', PAL.mid); },
  theme(a, io) {
    if (!a.length) { for (const n of Object.keys(THEMES)) io.out(`${n === K.settings.theme ? '*' : ' '} ${n}`, n === K.settings.theme ? PAL.fg : PAL.mid); return; }
    const n = a[0].toLowerCase(); if (!THEMES[n]) throw new Error('themes: ' + Object.keys(THEMES).join(' '));
    SHELL.setTheme(n); io.out('theme ' + n, PAL.mid);
  },
  saver(a, io) {
    const v = (a[0] || '').toLowerCase();
    if (!v) return io.out(K.settings.saver ? `the screensaver starts after ${K.settings.saver} idle minutes` : 'the screensaver is off', PAL.mid);
    if (v === 'now') { SAVER.start('wired'); return; }
    const m = v === 'off' ? 0 : parseInt(v, 10);
    if (!(m >= 0 && m <= 240)) throw new Error('usage: saver [minutes|now|off]');
    K.settings.saver = m; K.saveSettings(); io.out(m ? `screensaver after ${m} idle minutes` : 'screensaver off', PAL.mid);
  },
  async export(a, io) { const r = await DISK.export(); if (r) io.out(`saved ${r.name}, ${fmtBytes(r.size)}`, PAL.mid); else io.out('nothing saved. "copydisk" puts the disk on the clipboard', PAL.mid); },
  copydisk(a, io) { DISK.copy(); },
  import(a, io) {
    if (a.length) { const p = VFS.norm(a[0], this.cwd); DISK.ask(VFS.read(p)); return; }
    DISK.pick(); io.out('pick a disk file. you can also drop it on the screen.', PAL.mid);
  },
  samples(a, io) {
    const map = SAMPLES.scan(), ks = Object.keys(map).sort();
    if (!ks.length) return io.out('no samples yet. drop audio files on the screen and they go to /home/samples.', PAL.mid);
    for (const k of ks) io.out(`${pad(k, 14)} ${map[k].length > 1 ? map[k].length + ' files, s("' + k + ':0") to s("' + k + ':' + (map[k].length - 1) + '")' : 's("' + k + '")'}`, PAL.fg);
  },
  snap(a, io) { const p = PICS.snap(); io.out('saved ' + p + '. open it with: open ' + p, PAL.mid); },
  async share(a, io) {
    if (!a.length) throw new Error('usage: share <file>, or share open <link or code>');
    if (a[0] === 'open') { if (!a[1]) throw new Error('usage: share open <link or code>'); const p = await SHARE.open(a.slice(1).join('')); io.out('opened ' + p, PAL.mid); return; }
    const r = await SHARE.share(VFS.norm(a[0], this.cwd)); if (!r) return;
    io.out(r.link || r.code, PAL.fg); io.out((r.copied ? 'copied. ' : '') + 'also saved in ' + r.note + (r.link ? '' : '. no web address here, so this is a code for: share open <code>'), PAL.mid);
  },
  async installapp(a, io) { const r = await INSTALL.run(); io.out('install: ' + r, PAL.mid); },
  agent(a, io) {
    const list = AGENTS.list();
    if (a.length) { if (!AGENTS.pick(a[0])) throw new Error('no agent called ' + a[0] + '. see /sys/agents.conf'); io.out('agent is now ' + a[0], PAL.mid); return; }
    for (const x of list) io.out((x.name === AGENTS.current().name ? '* ' : '  ') + pad(x.name, 12) + ' ' + x.kind + (x.url ? ' ' + x.url : '') + (x.model ? ' ' + x.model : ''), PAL.fg);
    io.out('edit /sys/agents.conf to add more. agent <name> picks one.', PAL.mid);
  },
  uname(a, io) { io.out(`${OS_NAME} ${OS_VERSION} canvas ${CRT.W}x${CRT.H}`); },
  whoami(a, io) { io.out('present'); },
};
