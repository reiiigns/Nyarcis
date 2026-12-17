// ---- keys.conf: names, dispatchers and the default file ----
const KEY_NAMES = {
  return: 'Enter', enter: 'Enter', tab: 'Tab', space: 'Space', escape: 'Escape', esc: 'Escape', backspace: 'Backspace', delete: 'Delete',
  left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown',
  slash: 'Slash', grave: 'Backquote', backquote: 'Backquote', bracketleft: 'BracketLeft', bracketright: 'BracketRight', minus: 'Minus', equal: 'Equal',
  comma: 'Comma', period: 'Period', semicolon: 'Semicolon', apostrophe: 'Quote', backslash: 'Backslash',
  '/': 'Slash', '`': 'Backquote', '[': 'BracketLeft', ']': 'BracketRight', '-': 'Minus', '=': 'Equal', '.': 'Period', ';': 'Semicolon', '\\': 'Backslash',
};
const KEY_CODES = n => {
  n = String(n || '').trim(); const l = n.toLowerCase();
  if (/^[a-z]$/i.test(n)) return 'Key' + n.toUpperCase();
  if (/^[0-9]$/.test(n)) return 'Digit' + n;
  if (/^f([1-9]|1[0-2])$/i.test(n)) return n.toUpperCase();
  return KEY_NAMES[l] || null;
};
const KEY_LABEL = c => {
  if (/^Key.$/.test(c)) return c.slice(3); if (/^Digit.$/.test(c)) return c.slice(5); if (/^Arrow/.test(c)) return c.slice(5).toUpperCase();
  return { Slash: '/', Backquote: '`', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Period: '.', Comma: ',', Semicolon: ';', Quote: "'", Backslash: '\\', Escape: 'ESC' }[c] || c.toUpperCase();
};
// a set of keys as the sheet shows it: ARROWS, HJKL, 1-4
const KEY_GROUP = keys => {
  let k = [...keys]; const out = [];
  const take = (set, name) => { if (set.every(x => k.includes(x))) { k = k.filter(x => !set.includes(x)); out.push(name); } };
  take(['LEFT', 'RIGHT', 'UP', 'DOWN'], 'ARROWS'); take(['H', 'J', 'K', 'L'], 'HJKL');
  const dg = k.filter(x => /^[0-9]$/.test(x)).sort();
  if (dg.length > 2 && +dg[dg.length - 1] - +dg[0] === dg.length - 1) { k = k.filter(x => !dg.includes(x)); out.push(dg[0] + '-' + dg[dg.length - 1]); }
  return out.concat(k).join(' / ');
};
const DIRS = { l: [-1, 0, 'left'], r: [1, 0, 'right'], u: [0, -1, 'up'], d: [0, 1, 'down'] };
const dirArg = a => DIRS[String(a).toLowerCase()[0]];
const dirCheck = a => dirArg(a) ? null : 'needs a direction: l, r, u or d';
const appName = a => String(a || '').toLowerCase();
const DISPATCH = {
  exec: { group: 'APPS', desc: a => 'open ' + (APPS[appName(a)] ? appName(a).toUpperCase() : a), check: a => a ? null : 'exec needs an app or a path', run: a => { const n = appName(a); if (n === 'waveform' || n === 'notes' || n === 'strudel') SHELL.openBuiltin(n); else if (APPS[n] && n !== 'sketch') WM.open(n); else openPath(VFS.norm(a)); } },
  run: { group: 'APPS', desc: () => 'run menu', run: () => KEYS.launcher() },
  keys: { group: 'APPS', desc: () => 'this key sheet', run: () => WM.open('keys') },
  togglespecial: { group: 'APPS', desc: () => 'drop-down WIRED', run: () => DROP.toggle() },
  newnote: { group: 'APPS', desc: () => 'new note', run: () => WM.open('notes', { path: SHELL.newNotePath() }) },
  newsketch: { group: 'APPS', desc: () => 'new sketch', run: () => WM.open('waveform', { path: SHELL.newSketchPath() }) },
  killactive: { group: 'WINDOWS', desc: () => 'close window', run: () => { if (WM.focus) WM.close(WM.focus); } },
  kill: { group: 'WINDOWS', desc: () => 'kill its task', run: () => { const f = WM.focus; if (f) { K.kill(f.task.pid, 'killed'); K.cmd = 'KILL ' + f.task.pid; } } },
  fullscreen: { group: 'WINDOWS', desc: () => 'maximise or restore', run: () => { if (WM.focus) WM.toggleMax(WM.focus); } },
  tile: { group: 'WINDOWS', desc: () => 'tile this workspace', run: () => KEYS.tile() },
  autotile: { group: 'WINDOWS', desc: () => 'auto-tile on or off', run: () => KEYS.autoTile() },
  movefocus: { group: 'WINDOWS', desc: a => 'move focus ' + dirArg(a)[2], check: dirCheck, run: a => KEYS.focusDir(dirArg(a)[0], dirArg(a)[1]) },
  movewindow: { group: 'WINDOWS', desc: a => 'move window ' + dirArg(a)[2], check: dirCheck, run: a => KEYS.nudge(dirArg(a)[0], dirArg(a)[1], false) },
  resizewindow: { group: 'WINDOWS', desc: a => 'resize window ' + dirArg(a)[2], check: dirCheck, run: a => KEYS.nudge(dirArg(a)[0], dirArg(a)[1], true) },
  cyclenext: { group: 'WINDOWS', desc: () => 'next window', run: () => KEYS.cycle(1) },
  cycleprev: { group: 'WINDOWS', desc: () => 'previous window', run: () => KEYS.cycle(-1) },
  workspace: { group: 'WORKSPACES', desc: a => /^[+-]/.test(a) ? 'previous or next workspace' : 'go to workspace', check: a => /^([1-9]|[+-]1)$/.test(String(a).replace(/^e/, '')) ? null : 'workspace needs 1-' + WM_WS_N + ', +1 or -1', run: a => { a = String(a).replace(/^e/, ''); if (/^[+-]/.test(a)) KEYS.wsStep(+a); else WM.goWs(clamp(+a, 1, WM.WS_N)); } },
  movetoworkspace: { group: 'WORKSPACES', desc: () => 'send window there', check: a => /^[1-9]$/.test(a) ? null : 'movetoworkspace needs a number', run: a => WM.sendWs(WM.focus, clamp(+a, 1, WM.WS_N)) },
  reboot: { group: 'SYSTEM', desc: () => 'reboot', run: () => KEYS.confirmReboot() },
  sound: { group: 'SYSTEM', desc: () => 'sound on or off', run: () => SHELL.fkey(7) },
  eye: { group: 'SYSTEM', desc: () => 'desktop eye on or off', run: () => SHELL.setEye(!K.settings.eye) },
  saver: { group: 'SYSTEM', desc: () => 'screensaver now', run: () => SAVER.start('key') },
  degauss: { group: 'SYSTEM', desc: () => 'degauss', run: () => CRT.degauss() },
  theme: { group: 'SYSTEM', desc: a => a && THEMES[a] ? a + ' phosphor' : 'next phosphor color', check: a => !a || THEMES[a] ? null : 'themes: ' + Object.keys(THEMES).join(' '), run: a => { const n = Object.keys(THEMES); SHELL.setTheme(a || n[(n.indexOf(K.settings.theme) + 1) % n.length]); } },
};
const WM_WS_N = 4;
const KEYS_CONF = `# ${OS_NAME} keys, in Hyprland's bind style. Save the file and they apply at once.
#
#   bind = MODS, KEY, dispatcher, argument
#
# MODS is SUPER, with SHIFT or CTRL added if you like. SUPER is ALT or META,
# chosen in the KEYS sheet (SUPER+/). Keys are letters, digits, F1-F12, or
# return tab space escape left right up down slash grave bracketleft bracketright
# minus equal comma period semicolon.
#
# Dispatchers:
#   exec <app|path>   open an app (wired files notes waveform strudel memory display keys) or a file
#   run  keys  togglespecial  newnote  newsketch
#   killactive  kill  fullscreen  tile  autotile  cyclenext  cycleprev
#   movefocus <l|r|u|d>  movewindow <l|r|u|d>  resizewindow <l|r|u|d>
#   workspace <1-4|+1|-1>  movetoworkspace <1-4>
#   reboot  sound  eye  saver  degauss  theme [green|amber|white|cyan]
#
# Delete this file, or press RESET in the KEYS sheet, to get these defaults back.

# apps
bind = SUPER, Return, exec, wired
bind = SUPER, Q, exec, wired
bind = SUPER, E, exec, files
bind = SUPER, N, exec, notes
bind = SUPER SHIFT, N, newnote
bind = SUPER, W, exec, waveform
bind = SUPER SHIFT, W, newsketch
bind = SUPER, S, exec, strudel
bind = SUPER, M, exec, memory
bind = SUPER, R, run
bind = SUPER, D, run
bind = SUPER, Space, run
bind = SUPER, slash, keys
bind = SUPER, grave, togglespecial

# windows
bind = SUPER, C, killactive
bind = SUPER SHIFT, C, kill
bind = SUPER, F, fullscreen
bind = SUPER, T, tile
bind = SUPER SHIFT, T, autotile
bind = SUPER, Tab, cyclenext
bind = SUPER SHIFT, Tab, cycleprev
${[['left', 'h', 'l'], ['right', 'l', 'r'], ['up', 'k', 'u'], ['down', 'j', 'd']].map(([a, b, d]) => `bind = SUPER, ${a}, movefocus, ${d}\nbind = SUPER, ${b.toUpperCase()}, movefocus, ${d}`).join('\n')}
${[['left', 'h', 'l'], ['right', 'l', 'r'], ['up', 'k', 'u'], ['down', 'j', 'd']].map(([a, b, d]) => `bind = SUPER SHIFT, ${a}, movewindow, ${d}\nbind = SUPER SHIFT, ${b.toUpperCase()}, movewindow, ${d}`).join('\n')}
${[['left', 'h', 'l'], ['right', 'l', 'r'], ['up', 'k', 'u'], ['down', 'j', 'd']].map(([a, b, d]) => `bind = SUPER CTRL, ${a}, resizewindow, ${d}\nbind = SUPER CTRL, ${b.toUpperCase()}, resizewindow, ${d}`).join('\n')}

# workspaces
${[1, 2, 3, 4].map(n => `bind = SUPER, ${n}, workspace, ${n}`).join('\n')}
${[1, 2, 3, 4].map(n => `bind = SUPER SHIFT, ${n}, movetoworkspace, ${n}`).join('\n')}
bind = SUPER, bracketleft, workspace, -1
bind = SUPER, bracketright, workspace, +1

# system
bind = SUPER SHIFT, R, reboot
bind = SUPER, X, sound
bind = SUPER, B, eye
bind = SUPER, Z, saver
bind = SUPER, P, theme
bind = SUPER, G, degauss
`;
VFS.extra['/sys/keys.conf'] = KEYS_CONF;

// ---- SUPER key layer, modelled on Hyprland: SUPER + key runs a window manager action ----
const KEYS = {
  held: 0, used: false, lastCombo: '', lastT: -1e9,
  mod() { return K.settings.superKey === 'meta' ? 'meta' : 'alt'; },
  name() { return this.mod() === 'meta' ? 'META' : 'ALT'; },
  isSuper(e) { return this.mod() === 'meta' ? !!e.metaKey : !!e.altKey && !e.metaKey; },
  isModKey(e) { return this.mod() === 'meta' ? (e.key === 'Meta' || e.key === 'OS') : e.key === 'Alt'; },
  code(e) {
    if (e.code) return e.code;
    const k = e.key || '';
    if (/^[a-z]$/i.test(k)) return 'Key' + k.toUpperCase();
    if (/^[0-9]$/.test(k)) return 'Digit' + k;
    return { ' ': 'Space', '/': 'Slash', '[': 'BracketLeft', ']': 'BracketRight' }[k] || k;
  },
  step() { return UI.narrow ? 8 : 16; },

  // binds come from /sys/keys.conf, written like Hyprland's: bind = SUPER [SHIFT] [CTRL], KEY, dispatcher[, arg]
  binds: null, confM: -1, confErr: null,
  build() {
    let text = KEYS_CONF, st = VFS.stat('/sys/keys.conf');
    if (st && !st.dir) text = st.data;
    const r = this.parse(text);
    this.confM = st ? st.mtime : 0;
    const errs = r.errors;
    if (!r.binds.length) { r.binds = this.parse(KEYS_CONF).binds; if (st) errs.unshift('no binds left, using the defaults'); }
    const sig = errs.join('|');
    if (sig && sig !== this.confErr && BOOT.phase === 'up') K.notify('keys', 'keys.conf: ' + errs[0] + (errs.length > 1 ? ` (+${errs.length - 1} more)` : ''), 'warn');
    for (const e of errs) K.log('keys', 'keys.conf: ' + e, 'warn');
    this.confErr = sig; this.errors = errs;
    this.binds = r.binds;
    for (const w of WM.wins) if (w.name === 'keys') w.invalidate();
    return r.binds;
  },
  // rebuild when the file changes
  current() { const st = VFS.stat('/sys/keys.conf'), m = st ? st.mtime : 0; if (!this.binds || m !== this.confM) this.build(); return this.binds; },
  parse(text) {
    const binds = [], errors = [];
    String(text).split('\n').forEach((raw, i) => {
      const line = raw.replace(/#.*$/, '').trim(); if (!line) return;
      const where = 'line ' + (i + 1) + ': ';
      const m = /^bind\s*=\s*(.*)$/i.exec(line);
      if (!m) { errors.push(where + 'expected "bind = SUPER, KEY, dispatcher"'); return; }
      const parts = m[1].split(',').map(x => x.trim());
      if (parts.length < 3) { errors.push(where + 'needs mods, key and dispatcher'); return; }
      const modw = parts[0].toUpperCase().split(/[\s_+]+/).filter(Boolean);
      if (!modw.includes('SUPER') && !modw.includes('$MAINMOD')) { errors.push(where + 'every bind needs SUPER'); return; }
      const bad = modw.find(x => !['SUPER', '$MAINMOD', 'SHIFT', 'CTRL', 'CONTROL'].includes(x));
      if (bad) { errors.push(where + 'unknown modifier ' + bad); return; }
      const mods = (modw.includes('SHIFT') ? 's' : '') + (modw.includes('CTRL') || modw.includes('CONTROL') ? 'c' : '');
      const code = KEY_CODES(parts[1]);
      if (!code) { errors.push(where + 'unknown key ' + parts[1]); return; }
      const name = parts[2].toLowerCase(), arg = parts.slice(3).join(',').trim();
      const d = DISPATCH[name];
      if (!d) { errors.push(where + 'unknown dispatcher ' + parts[2]); return; }
      const chk = d.check ? d.check(arg) : null;
      if (chk) { errors.push(where + chk); return; }
      binds.push({ codes: [code], mods, key: KEY_LABEL(code), name, arg, desc: d.desc(arg), group: d.group, fn: () => d.run(arg), line: i + 1 });
    });
    return { binds, errors };
  },
  // one row per action and modifier set, keys merged, for the key sheet and the hold hint
  sheet() {
    const rows = [], by = new Map(), order = ['APPS', 'WINDOWS', 'WORKSPACES', 'SYSTEM'];
    for (const b of this.current()) {
      const k = b.mods + '|' + b.desc; let r = by.get(k);
      if (!r) { r = { mods: b.mods, desc: b.desc, group: b.group, keys: [] }; by.set(k, r); rows.push(r); }
      if (!r.keys.includes(b.key)) r.keys.push(b.key);
    }
    for (const r of rows) r.label = (r.mods.includes('c') ? 'CTRL+' : '') + (r.mods.includes('s') ? 'SHIFT+' : '') + KEY_GROUP(r.keys);
    // a direction's four rows read as one: ARROWS / HJKL, move focus
    const out = [];
    for (const r of rows) { const d = r.desc.replace(/ (left|right|up|down)$/, ''); if (d !== r.desc) { const prev = out.find(o => o.dirOf === d + '|' + r.mods); if (prev) { for (const k of r.keys) if (!prev.keys.includes(k)) prev.keys.push(k); prev.label = (r.mods.includes('c') ? 'CTRL+' : '') + (r.mods.includes('s') ? 'SHIFT+' : '') + KEY_GROUP(prev.keys); continue; } r.dirOf = d + '|' + r.mods; r.desc = d; } out.push(r); }
    out.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
    out.push({ label: 'DRAG', desc: 'move a window from anywhere', group: 'MOUSE' });
    out.push({ label: 'RIGHT DRAG', desc: 'resize a window', group: 'MOUSE' });
    out.push({ label: 'WHEEL', desc: 'switch workspace', group: 'MOUSE' });
    return out;
  },

  key(e) {
    if (this.isModKey(e)) { if (!e.repeat) { this.held = performance.now(); this.used = false; } return this.mod() === 'alt'; }
    if (!this.isSuper(e)) return false;
    const code = this.code(e), mods = (e.shiftKey ? 's' : '') + (e.ctrlKey ? 'c' : '');
    const b = this.current().find(x => x.mods === mods && x.codes.includes(code));
    if (!b) return false;
    this.used = true; this.held = 0;
    if (e.repeat && !/^(movefocus|movewindow|resizewindow|workspace|cyclenext|cycleprev)$/.test(b.name)) return true;
    WM.closeMenu();
    const combo = 'SUPER+' + (mods.includes('c') ? 'CTRL+' : '') + (mods.includes('s') ? 'SHIFT+' : '') + code.replace(/^Key|^Digit|^Arrow/, '').toUpperCase();
    try { b.fn(); } catch (err) { K.notify('keys', err.message, 'warn'); }
    this.lastCombo = combo; this.lastT = performance.now();
    if (!/^WORKSPACE|^SEND|^KILL|^OPEN|^CLOSE/.test(K.cmd)) K.cmd = combo;
    return true;
  },
  keyup(e) { if (!this.isModKey(e)) return false; this.held = 0; return this.mod() === 'alt'; },
  release() { this.held = 0; },
  wheel(dy) { const now = performance.now(); if (now - (this.wheelT || 0) < 180) return; this.wheelT = now; this.used = true; this.wsStep(dy > 0 ? 1 : -1); },
  wsStep(d) { WM.goWs(((WM.ws - 1 + d + WM.WS_N) % WM.WS_N) + 1); },

  // ---- window actions ----
  focusDir(dx, dy) {
    const v = WM.vis(), f = WM.focus;
    if (!f || f.ws !== WM.ws) { if (v.length) WM.focusWin(v[v.length - 1]); return; }
    const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
    let best = null, bs = Infinity;
    for (const w of v) {
      if (w === f) continue;
      const wx = w.x + w.w / 2 - cx, wy = w.y + w.h / 2 - cy;
      const along = wx * dx + wy * dy; if (along <= 2) continue;
      const score = along + Math.abs(wx * dy - wy * dx) * 2;
      if (score < bs) { bs = score; best = w; }
    }
    if (best) { WM.focusWin(best); SND.click(); }
  },
  cycle(d) {
    const v = WM.vis(); if (!v.length) return;
    // stack order changes on focus, so cycle through windows by index
    const byIdx = v.slice().sort((a, b) => a.index - b.index);
    const i = byIdx.indexOf(WM.focus);
    WM.focusWin(byIdx[(i + d + byIdx.length) % byIdx.length]); SND.click();
  },
  nudge(dx, dy, size) {
    const w = WM.focus; if (!w) return;
    const s = this.step(), a = WM.work();
    if (w.maxed) WM.toggleMax(w);
    const r = w.anim ? { ...w.anim.to } : { x: w.x, y: w.y, w: w.w, h: w.h };
    if (size) { r.w = clamp(r.w + dx * s, Math.min(w.app.minW || 120, a.w), a.x + a.w - r.x); r.h = clamp(r.h + dy * s, Math.min(w.app.minH || 60, a.h), a.y + a.h - r.y); }
    else { r.x = clamp(r.x + dx * s, a.x - r.w + 40, a.x + a.w - 40); r.y = clamp(r.y + dy * s, a.y, a.y + a.h - UI.TH - 2); }
    WM.tween(w, r);
  },
  // dwindle: each window takes half of what is left, split along the longer side
  // dwindle tiling. auto-tiled workspaces keep a fixed order; a one-off tile puts the top window first
  tile(n = WM.ws, quiet = false) {
    const v = WM.wins.filter(w => w.ws === n); if (!v.length) return;
    const a = WM.work(), gap = UI.narrow ? 2 : 4;
    const order = WM.isAuto(n) ? v.slice().sort((p, q) => p.seq - q.seq) : v.slice().reverse();
    let r = { x: a.x + gap, y: a.y + gap, w: a.w - gap * 2, h: a.h - gap * 2 };
    const MW = UI.narrow ? 120 : 170, MH = UI.narrow ? 70 : 100;
    const put = (w, c) => WM.tween(w, { x: c.x, y: c.y, w: Math.max(c.w, 40), h: Math.max(c.h, UI.TH + 12) });
    for (let i = 0; i < order.length; i++) {
      const w = order[i], left = order.length - i;
      if (left === 1) { put(w, r); break; }
      const side = r.w >= r.h * 1.1, half = Math.round(((side ? r.w : r.h) - gap) / 2);
      if (half < (side ? MW : MH)) {
        // no room to split again: share what's left as a grid, or stack it when even that is too small
        const rest = order.slice(i), cols = Math.max(1, Math.min(rest.length, Math.floor((r.w + gap) / (MW + gap)))), rows = Math.ceil(rest.length / cols);
        const cw = Math.floor((r.w - gap * (cols - 1)) / cols), chh = Math.floor((r.h - gap * (rows - 1)) / rows);
        if (chh >= MH) rest.forEach((v, k) => put(v, { x: r.x + (k % cols) * (cw + gap), y: r.y + Math.floor(k / cols) * (chh + gap), w: cw, h: chh }));
        else { const n = rest.length, step = Math.max(2, Math.min(UI.TH + 2, (r.h - MH) / Math.max(1, n - 1))), hh = Math.max(MH, r.h - step * (n - 1)); rest.forEach((v, k) => put(v, { x: r.x, y: Math.round(r.y + k * step), w: r.w, h: Math.round(Math.min(hh, r.y + r.h - (r.y + k * step))) })); }
        break;
      }
      let cell;
      if (side) { cell = { x: r.x, y: r.y, w: half, h: r.h }; r = { x: r.x + half + gap, y: r.y, w: r.w - half - gap, h: r.h }; }
      else { cell = { x: r.x, y: r.y, w: r.w, h: half }; r = { x: r.x, y: r.y + half + gap, w: r.w, h: r.h - half - gap }; }
      put(w, cell);
    }
    if (!quiet) { K.cmd = 'TILE ' + v.length; SND.blip(700); }
  },
  autoTile(n = WM.ws) {
    WM.auto[n] = !WM.auto[n];
    if (WM.auto[n]) { WM.wins.filter(w => w.ws === n).reverse().forEach((w, i) => { w.seq = i - 1e6; }); this.tile(n, true); }
    K.cmd = 'AUTOTILE ' + (WM.auto[n] ? 'ON' : 'OFF'); K.notify('shell', `workspace ${n} ${WM.auto[n] ? 'tiles itself now' : 'is free again'}`); WM.saveSession();
  },
  launcher() {
    const it = (name, key, fn) => ({ label: pad(name, 13) + key, fn });
    const items = [
      it('WIRED', 'Q'), it('FILES', 'E'), it('NOTES', 'N'), it('WAVEFORM', 'W'), it('STRUDEL', 'S'), it('MEMORY', 'M'), it('DISPLAY', ''), it('KEYS', '/'),
    ];
    const open = { WIRED: () => WM.open('wired'), FILES: () => WM.open('files'), NOTES: () => SHELL.openBuiltin('notes'), WAVEFORM: () => SHELL.openBuiltin('waveform'), STRUDEL: () => SHELL.openBuiltin('strudel'), MEMORY: () => WM.open('memory'), DISPLAY: () => WM.open('display'), KEYS: () => WM.open('keys') };
    for (const x of items) x.fn = open[x.label.trim().split(' ')[0]];
    const extra = SHELL.icons.filter(ic => ic.app).map(ic => ({ label: pad(ic.label, 13), fn: () => ic.open() }));
    const all = items.concat(extra.length ? [{ sep: true }].concat(extra) : [], [{ sep: true }, { label: 'NEW NOTE', fn: () => WM.open('notes', { path: SHELL.newNotePath() }) }, { label: 'NEW SKETCH', fn: () => WM.open('waveform', { path: SHELL.newSketchPath() }) }]);
    WM.openMenu(0, 0, all, 'RUN');
    const m = WM.menu; if (!m) return;
    m.x = Math.round((WM.W - m.w) / 2); m.y = Math.max(UI.TOP + 4, Math.round((WM.H - m.h) / 3)); m.sel = 0; m.pressed = -1;
  },
  confirmReboot() {
    WM.openMenu(0, 0, [{ label: 'REBOOT NOW', warn: true, fn: () => BOOT.reboot() }, { label: 'CANCEL', fn: () => {} }], 'REBOOT?');
    const m = WM.menu; m.x = Math.round((WM.W - m.w) / 2); m.y = Math.round((WM.H - m.h) / 3); m.sel = 1;
  },

  // ---- overlays: workspace number after a switch, key hint while SUPER is held ----
  drawOverlay(g, t) {
    const now = performance.now();
    const k = (now - WM.wsT) / 700;
    if (k >= 0 && k < 1) {
      const n = String(WM.ws), sc = UI.narrow ? 6 : 9, gw = CW * sc, gh = CH * sc;
      const x = Math.round((WM.W - gw) / 2), y = Math.round((WM.H - gh) / 2) - 10;
      g.ctx.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      const a = fontAtlas(PAL.fg), gi = GLYPH_INDEX.get(n);
      if (gi !== undefined) g.ctx.drawImage(a, gi * CW, 0, CW, CH, x, y, gw, gh);
      const lab = 'WORKSPACE ' + n; g.text(lab, Math.round((WM.W - lab.length * CW) / 2), y + gh + 4, PAL.mid);
      g.ctx.globalAlpha = 1;
    }
    if (this.held && !this.used && now - this.held > 650 && !WM.menu) this.drawHint(g);
  },
  drawHint(g) {
    const rows = this.sheet().filter(r => r.group !== 'MOUSE').slice(0, UI.narrow ? 12 : 30);
    const cols = UI.narrow ? 1 : 2, per = Math.ceil(rows.length / cols), lw = 14, dw = 24;
    const cwid = (lw + dw) * CW + 8, w = cols * cwid + 8, h = per * CH + CH + 12;
    const x = Math.round((WM.W - w) / 2), y = Math.max(UI.TOP + 4, WM.H - UI.BOT - h - 8);
    g.rect(x, y, w, h, PAL.bg); g.frame(x, y, w, h, PAL.fg); g.ticks(x, y, w, h, PAL.fg);
    g.text('SUPER = ' + this.name() + '. LET GO TO CLOSE.', x + 5, y + 4, PAL.mid, w - 10);
    rows.forEach((r, i) => {
      const cx = x + 5 + Math.floor(i / per) * cwid, cy = y + CH + 8 + (i % per) * CH;
      g.text(r.label, cx, cy, PAL.fg, lw * CW); g.text(r.desc, cx + lw * CW, cy, PAL.mid, dw * CW);
    });
  },
};

// ---- KEYS: the key sheet, and which key acts as SUPER ----
class KeySheet {
  constructor() { this.title = 'KEYS'; this.w = 380; this.h = 330; this.minW = 170; this.minH = 100; this.hits = []; this.scroll = 0; this.drag = null; }
  init(win) { this.win = win; }
  sub() { return 'SUPER = ' + KEYS.name(); }
  draw(g, w, h) {
    this.hits = [];
    let y = 3 - this.scroll;
    g.text('SUPER', 3, y + 1, PAL.mid);
    let x = 3 + 6 * CW;
    for (const [v, lab] of [['alt', /Mac/.test(navigator.platform || '') ? 'OPTION' : 'ALT'], ['meta', 'META']]) {
      x += btn(this, g, lab, x, y, () => { K.settings.superKey = v; K.saveSettings(); K.cmd = 'SUPER ' + lab; }, { on: KEYS.mod() === v }) + 4;
    }
    if (x + 18 * CW < w) {
      x += 6;
      x += btn(this, g, 'EDIT', x, y, () => { if (!VFS.exists('/sys/keys.conf')) VFS.write('/sys/keys.conf', KEYS_CONF); WM.open('notes', { path: '/sys/keys.conf' }); }) + 4;
      x += btn(this, g, 'RESET', x, y, () => WM.openMenu(this.win.x + 20, this.win.y + 30, [{ label: 'RESET KEYS', warn: true, fn: () => { VFS.write('/sys/keys.conf', KEYS_CONF); KEYS.build(); K.notify('keys', 'keys.conf is back to the defaults'); } }, { label: 'CANCEL', fn: () => {} }], 'RESET KEYS?')) + 4;
    }
    y += CH + 6;
    KEYS.current();
    if (KEYS.errors && KEYS.errors.length) { for (const line of this.wrap('keys.conf: ' + KEYS.errors[0], Math.floor((w - 6) / CW))) { g.text(line, 3, y, PAL.amber); y += CH; } y += 2; }
    const note = Input.coarse ? 'on a touch screen the MORE button in the bottom strip has most of these. long press anything for its menu. with a keyboard plugged in, the keys below work too.' : KEYS.mod() === 'meta'
      ? 'meta is the windows or command key. the system often keeps it, so some combos may not reach this page.'
      : 'hold alt (option on a mac) and press a key. the f keys and the strips always work too.';
    for (const line of this.wrap(note, Math.floor((w - 6) / CW))) { g.text(line, 3, y, PAL.dim); y += CH; }
    y += 4;
    let group = '';
    const lw = Math.min(16, Math.floor((w - 6) / CW / 2));
    for (const r of KEYS.sheet()) {
      if (r.group !== group) { group = r.group; y += 3; g.text(group, 3, y, PAL.mid); g.dash(3 + (group.length + 1) * CW, y + 4, w - 8 - (group.length + 1) * CW, PAL.deep); y += CH + 1; }
      g.text((r.group === 'MOUSE' ? 'SUPER+' : '') + r.label, 3, y, PAL.fg, lw * CW); g.text(r.desc, 3 + lw * CW + 4, y, PAL.mid, w - lw * CW - 10); y += CH;
    }
    this.contentH = y + this.scroll + 4;
    if (this.contentH > h) { const th = Math.max(10, h * h / this.contentH), ty = (h - th) * this.scroll / (this.contentH - h); g.rect(w - 3, ty, 2, th, PAL.dim); }
  }
  wrap(s, cols) { const out = []; let line = ''; for (const wd of s.split(' ')) { if ((line + ' ' + wd).trim().length > cols) { out.push(line); line = wd; } else line = (line + ' ' + wd).trim(); } if (line) out.push(line); return out; }
  maxScroll() { return Math.max(0, (this.contentH || 0) - (this.win ? this.win.ch : 0)); }
  event(e) {
    if (hitBtn(this, e)) return true;
    if (e.type === 'wheel') { this.scroll = clamp(this.scroll + e.dy * CH * 2, 0, this.maxScroll()); this.win.invalidate(); return true; }
    if (e.type === 'down') { this.drag = { y: e.y, s: this.scroll }; return true; }
    if (e.type === 'drag' && this.drag) { this.scroll = clamp(this.drag.s - (e.y - this.drag.y), 0, this.maxScroll()); this.win.invalidate(); return true; }
    if (e.type === 'up' || e.type === 'cancel') { this.drag = null; return true; }
    if (e.type === 'key') {
      if (e.key === 'ArrowDown' || e.key === 'PageDown') { this.scroll = clamp(this.scroll + (e.key === 'PageDown' ? this.win.ch - CH : CH * 2), 0, this.maxScroll()); this.win.invalidate(); return true; }
      if (e.key === 'ArrowUp' || e.key === 'PageUp') { this.scroll = clamp(this.scroll - (e.key === 'PageUp' ? this.win.ch - CH : CH * 2), 0, this.maxScroll()); this.win.invalidate(); return true; }
    }
    return false;
  }
}
APPS.keys = { create: () => new KeySheet(), budget: 2, single: true };
