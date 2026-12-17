// v0.3: sound-reactive sketches, disk backup, drop-down WIRED, auto-tiling, themes, keys.conf, screensaver, samples
const H = require('./harness.js');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const OUT = path.join(__dirname, 'shots'); fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); };
const shot = (p, n) => H.shot(p, path.join(OUT, n + '.png'));

// the Strudel engine is fetched from npm into /tmp, never committed here
const ENGINE = '/tmp/strudel-pkg/package/dist/index.js';
if (!fs.existsSync(ENGINE)) execSync('mkdir -p /tmp/strudel-pkg && cd /tmp/strudel-pkg && npm pack @strudel/web@1.3.0 && tar xzf strudel-web-1.3.0.tgz', { stdio: 'ignore' });

async function boot(opts) {
  const p = await H.load(opts);
  await H.until(() => p.N() && p.N().BOOT.phase !== 'off', 4000);
  p.N().BOOT.skip();
  await H.until(() => p.N().BOOT.phase === 'up', 10000);
  await H.sleep(300);
  return p;
}
// press a key the way a browser would: on the hidden field when an editor has it, else on the window
function key(p, k, o = {}) {
  const w = p.w, N = p.N(), code = o.code || (/^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : /^[0-9]$/.test(k) ? 'Digit' + k : { '/': 'Slash', ' ': 'Space', '[': 'BracketLeft', ']': 'BracketRight' }[k] || k);
  const init = { key: k, code, altKey: !!o.alt, metaKey: !!o.meta, shiftKey: !!o.shift, ctrlKey: !!o.ctrl, bubbles: true, cancelable: true };
  const target = N.Input.active ? w.document.getElementById('navi-input') : w.document.body;
  const ev = new w.KeyboardEvent('keydown', init); target.dispatchEvent(ev);
  return ev.defaultPrevented;
}
const sup = (p, k, o = {}) => key(p, k, { alt: true, ...o });
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function pointer(p, type, x, y, o = {}) {
  const w = p.w, cv = w.document.getElementById('screen'), N = p.N();
  const s = N.CRT.toClient(x, y);
  const ev = new w.MouseEvent(type, { clientX: s.x, clientY: s.y, button: o.button || 0, altKey: !!o.alt, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: 1 }); Object.defineProperty(ev, 'pointerType', { value: 'mouse' });
  cv.dispatchEvent(ev);
}

(async () => {
  let p, N;
  // ---------- sound-reactive sketches ----------
  p = await boot({ idb: new H.FDB(), audio: true, serve: { 'https://cdn.jsdelivr.net/npm/@strudel/web@1.3.0/dist/index.js': ENGINE } }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  check('the react.js example is on a new disk', N.VFS.exists('/home/sketches/react.js'));
  const sk = N.WM.open('waveform', { path: '/home/sketches/react.js' }); await H.sleep(400);
  check('react.js runs with nothing playing', sk && !(sk.app.runner && sk.app.runner.error), sk && sk.app.runner && JSON.stringify(sk.app.runner.error));
  const st = N.WM.open('strudel', { path: '/home/patterns/pulse.str' });
  await H.until(() => N.SOUND.state === 'ready' || N.SOUND.state === 'failed', 20000);
  await st.app.play(); await H.sleep(800);
  const A = N.AUDIO.A;
  check('A.playing follows STRUDEL', A.playing === true);
  check('A.level and A.bass move while a pattern plays', A.level > 0.1 && A.bass > 0.5, `level ${A.level.toFixed(2)} bass ${A.bass.toFixed(2)} high ${A.high.toFixed(2)}`);
  check('A.fft and A.wave hold data', A.fft[2] > 0 && A.wave.some(v => v !== 128));
  shot(p, '30-react');
  st.app.stopPlay(); await H.sleep(900);
  check('A falls silent after STOP', !A.playing && A.level < 0.1 && A.fft[2] === 0, A.level.toFixed(2));
  // ---------- your own samples ----------
  const wav = new Uint8Array(64); 'RIFF'.split('').forEach((c, i) => wav[i] = c.charCodeAt(0));
  const got = await N.DISK.drop([new p.w.File([wav], 'Kick.wav', { type: 'audio/wav' })], 900, 600);
  check('a dropped wav lands in /home/samples', got[0] === '/home/samples/Kick.wav' && N.VFS.read(got[0]).startsWith('data:audio/wav;base64,'), got.join());
  const b64 = N.VFS.read(got[0]);
  N.VFS.write('/home/samples/hats/a.wav', b64); N.VFS.write('/home/samples/hats/b.wav', b64);
  const fetched = [], decodes = [];
  const ac = N.SOUND.S.getAudioContext(), dec = ac.decodeAudioData.bind(ac);
  ac.decodeAudioData = buf => { decodes.push(buf.byteLength); return dec(buf); };
  N.SAMPLES.patchFetch(); N.SAMPLES.sig = '';
  const of = p.w.fetch; p.w.fetch = (u, ...r) => { fetched.push(String(u)); return of(u, ...r); };
  st.app.ed.setValue('s("kick hats:1 ~ hats")'); await st.app.play(); await H.sleep(2500);
  check('STRUDEL registers the sample names', N.SAMPLES.names.join() === 'hats,kick', N.SAMPLES.names.join());
  check('the engine reads them from the disk, not the network', fetched.some(u => u.startsWith('navi:') && u.endsWith('/home/samples/Kick.wav')) && fetched.some(u => u.endsWith('/home/samples/hats/b.wav')), fetched.slice(0, 4).join(' '));
  check('and decodes the real bytes', decodes.includes(64), decodes.join());
  check('playing them raises no STRUDEL error', !st.app.error(), String(st.app.error()));
  st.app.stopPlay();
  const before = N.SAMPLES.sig; N.VFS.write('/home/samples/snare.wav', b64); await st.app.play(); await H.sleep(300); st.app.stopPlay();
  check('a new file is picked up on the next play', N.SAMPLES.names.includes('snare') && N.SAMPLES.sig !== before);
  const fw = N.WM.open('files', { path: '/home/samples' }); await H.sleep(150); fw.app.sel = '/home/samples/Kick.wav'; fw.invalidate(); await H.sleep(100);
  check('FILES marks it as sound', N.DISK.audio(N.VFS.stat('/home/samples/Kick.wav')));
  shot(p, '38-samples');
  const nw = N.WM.wins.length; N.openPath('/home/samples/Kick.wav'); await H.sleep(100);
  check('opening a sound plays it and does not open it as text', N.WM.wins.length === nw);
  const ww = N.WM.open('wired'); ww.app.exec('samples');
  check('samples in WIRED lists them', ww.app.lines.some(l => /hats\s+2 files/.test(l.t)) && ww.app.lines.some(l => /kick\s+s\("kick"\)/.test(l.t)));
  check('a README sits in /home/samples', N.VFS.exists('/home/samples/README.txt'));

  const real0 = p.errors.filter(e => !/console\.(warn|error)/.test(e));
  check('no script errors with sound-reactive sketches', !real0.length, real0.slice(0, 2).join(' | '));
  p.w.close();

  // ---------- themes ----------
  const idb = new H.FDB();
  p = await boot({ idb }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  const avg = () => { const d = N.CRT.scene.getContext('2d').getImageData(0, 0, N.WM.W, 14).data; const c = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { c[0] += d[i]; c[1] += d[i + 1]; c[2] += d[i + 2]; } return c.map(v => v / (d.length / 4)); };
  const green = avg();
  let wr = N.WM.open('wired'); wr.app.exec('theme amber'); await H.sleep(300);
  const amber = avg();
  check('theme amber turns the screen amber', N.K.settings.theme === 'amber' && amber[0] > amber[1] && green[1] > green[0], `green ${green.map(Math.round)} amber ${amber.map(Math.round)}`);
  check('sketches see the new palette', N.SKETCH.P.fg === N.THEMES.amber.fg);
  check('old WIRED lines change color too', wr.app.lines.every(l => !Object.values(N.THEMES.green).includes(l.c) || Object.values(N.THEMES.amber).includes(l.c)));
  shot(p, '31-amber');
  const disp = N.WM.open('display'); await H.sleep(100); disp.app.draw(disp.g, disp.cw, disp.ch, 0);
  const cy = disp.app.hits.find(h => h.label === 'CYAN');
  if (cy) { cy.fn(); } await H.sleep(200);
  check('the DISPLAY buttons switch to cyan', N.K.settings.theme === 'cyan');
  key(p, 'p', { alt: true }); await H.sleep(150);
  check('SUPER+P steps to the next color', N.K.settings.theme === 'green', N.K.settings.theme);
  wr.app.exec('theme white'); await N.BOOT.reboot(); await H.until(() => N.BOOT.phase === 'up', 10000); N.BOOT.skip(); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(300);
  check('the theme survives reboot', N.K.settings.theme === 'white' && N.PAL.fg === N.THEMES.white.fg);
  shot(p, '32-white');
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  wr = N.WM.open('wired'); wr.app.exec('theme green');

  // ---------- screensaver ----------
  N.K.settings.saver = 1; const now = () => p.w.performance.now();
  N.K.lastInput = now() - 61000; N.K.bootAt = now() - 61000; await H.sleep(100);
  check('the screensaver starts after the idle minutes', N.SAVER.on);
  await H.sleep(300); shot(p, '33-saver');
  const wsBefore = N.WM.wins.length;
  await H.sleep(500); key(p, 'q'); await H.sleep(50);
  check('a key wakes it and does nothing else', !N.SAVER.on && N.WM.wins.length === wsBefore);
  N.K.lastInput = now(); key(p, 'z', { alt: true }); await H.sleep(50);
  check('SUPER+Z starts it now', N.SAVER.on);
  await H.sleep(450); pointer(p, 'pointermove', 100, 100); pointer(p, 'pointermove', 102, 101); await H.sleep(30);
  check('a tiny mouse jiggle does not wake it', N.SAVER.on);
  pointer(p, 'pointermove', 160, 140); await H.sleep(30);
  check('moving the mouse wakes it', !N.SAVER.on);
  N.K.settings.eye = false; N.SAVER.start('test'); await H.sleep(300);
  const pres = N.SAVER.on && N.DAEMONS.presence.box;
  check('the saver eye runs even with the desktop eye off', !!pres);
  N.SAVER.stop(); N.K.settings.eye = true; N.K.settings.saver = 0;
  N.K.lastInput = now() - 600000; await H.sleep(100);
  check('saver 0 means never', !N.SAVER.on);

  // ---------- keys.conf ----------
  check('keys.conf is on the disk', N.VFS.exists('/sys/keys.conf') && /bind = SUPER, Return, exec, wired/.test(N.VFS.read('/sys/keys.conf')));
  const conf0 = N.VFS.read('/sys/keys.conf');
  N.VFS.write('/sys/keys.conf', conf0 + '\nbind = SUPER, U, exec, display\nbind = SUPER, V, nosuchthing\nbind = CTRL, Y, tile\n');
  key(p, 'u', { alt: true }); await H.sleep(100);
  check('a new bind in keys.conf works without a reboot', N.WM.focus && N.WM.focus.name === 'display');
  check('bad lines are reported with their line numbers', N.KEYS.errors.length === 2 && /line \d+: unknown dispatcher/.test(N.KEYS.errors[0]) && /needs SUPER/.test(N.KEYS.errors[1]), N.KEYS.errors.join(' | '));
  check('and the good binds still work', (key(p, 'e', { alt: true }), N.WM.focus.name === 'files'));
  N.VFS.write('/sys/keys.conf', conf0.replace('bind = SUPER, E, exec, files', 'bind = SUPER, E, exec, memory'));
  key(p, 'e', { alt: true }); await H.sleep(50);
  check('rebinding a key takes effect', N.WM.focus.name === 'memory');
  const ks = N.WM.open('keys'); await H.sleep(100); ks.app.draw(ks.g, ks.cw, ks.ch, 0);
  const rows = N.KEYS.sheet();
  check('the sheet shows the file, merged', rows.some(r => r.label === 'ARROWS / HJKL' && r.desc === 'move focus') && rows.some(r => r.label === '1-4' && r.desc === 'go to workspace') && rows.some(r => /\bE\b/.test(r.label) && r.desc === 'open MEMORY'), rows.slice(0, 6).map(r => r.label + '=' + r.desc).join(', '));
  N.VFS.write('/sys/keys.conf', 'garbage\n');
  key(p, 'Enter', { alt: true }); await H.sleep(50);
  check('a broken file falls back to the defaults', N.WM.focus.name === 'wired' && N.KEYS.errors.length >= 1);
  const rs = (ks.app.draw(ks.g, ks.cw, ks.ch, 0), ks.app.hits.find(h => h.label === 'RESET'));
  if (rs) { rs.fn(); const it = N.WM.menu && N.WM.menu.items.find(i => i.label === 'RESET KEYS'); it && it.fn(); N.WM.closeMenu(); }
  check('RESET writes the defaults back', N.VFS.read('/sys/keys.conf') === conf0 && N.KEYS.current().length > 20 && N.KEYS.errors.length === 0, N.KEYS.errors.join('|'));
  const eb = (ks.app.draw(ks.g, ks.cw, ks.ch, 0), ks.app.hits.find(h => h.label === 'EDIT')); eb && eb.fn(); await H.sleep(100);
  check('EDIT opens keys.conf in NOTES', N.WM.focus.name === 'notes' && N.WM.focus.app.path === '/sys/keys.conf');
  shot(p, '34-keys-conf');
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);

  // ---------- drop-down WIRED ----------
  N.WM.open('files'); N.WM.open('notes', { path: '/home/notes/first.txt' }); await H.sleep(100);
  const nBefore = N.WM.wins.length;
  const pd = key(p, '`', { alt: true, code: 'Backquote' }); await H.sleep(250);
  const dw = N.DROP.win();
  check('SUPER+` drops WIRED down', N.DROP.on && dw && dw.ws === 0 && N.WM.focus === dw && dw.y === N.WM.work().y && dw.w === N.WM.W, dw && `${dw.x},${dw.y} ${dw.w}x${dw.h}`);
  shot(p, '35-drop');
  dw.app.exec('echo dropped');
  N.WM.goWs(2); await H.sleep(100);
  check('it stays down on another workspace', N.DROP.on && N.WM.winAt(N.WM.W / 2, N.WM.work().y + 30)[0] === dw);
  key(p, '`', { alt: true, code: 'Backquote' }); await H.sleep(300);
  check('SUPER+` again slides it away', !N.DROP.on && N.WM.wins.includes(dw) && N.WM.winAt(N.WM.W / 2, N.WM.work().y + 30)[0] !== dw);
  N.WM.goWs(1);
  check('it is not counted as a window on the workspace', N.WM.vis().length === nBefore);
  key(p, '`', { alt: true, code: 'Backquote' }); await H.sleep(250);
  check('it keeps its scrollback', N.DROP.win() === dw && dw.app.lines.some(l => l.t === 'dropped'));
  await N.BOOT.reboot(); N.BOOT.skip(); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(300);
  check('after reboot it is there but hidden', N.DROP.win() && !N.DROP.on && N.WM.vis().every(w => w.ws !== 0));
  key(p, '`', { alt: true, code: 'Backquote' }); await H.sleep(250);
  check('and comes back down', N.DROP.on);
  key(p, 'c', { alt: true }); await H.sleep(100);
  check('SUPER+C closes it', !N.DROP.win() && !N.DROP.on);

  // ---------- auto-tiling and snapping ----------
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  key(p, 't', { alt: true, shift: true }); await H.sleep(50);
  check('SUPER+SHIFT+T turns auto-tiling on', N.WM.isAuto(1));
  const a1 = N.WM.open('files'); await H.sleep(200);
  const wk = N.WM.work();
  check('one window fills the workspace', a1.w > wk.w - 20 && a1.h > wk.h - 20, `${a1.w}x${a1.h}`);
  const a2 = N.WM.open('notes', { path: '/home/notes/first.txt' }); await H.sleep(200);
  check('a second window splits it', a1.w < wk.w / 2 + 10 && a2.w < wk.w / 2 + 10 && !overlap(a1, a2), `${a1.x},${a1.w} ${a2.x},${a2.w}`);
  const a3 = N.WM.open('memory'); await H.sleep(200);
  const all3 = [a1, a2, a3];
  check('a third one takes a share without overlap', !overlap(a1, a2) && !overlap(a1, a3) && !overlap(a2, a3));
  shot(p, '36-autotile');
  // drag the first window onto the third: they swap
  const ax = a1.x + 40, ay = a1.y + 5, bx = a3.x + a3.w / 2, by = a3.y + a3.h / 2;
  const r1 = { x: a1.x, y: a1.y }, r3 = { x: a3.x, y: a3.y };
  pointer(p, 'pointerdown', ax, ay); pointer(p, 'pointermove', bx, by); await H.sleep(30);
  check('dragging over another window previews a swap', N.WM.snap && N.WM.snap.kind === 'swap');
  pointer(p, 'pointerup', bx, by); await H.sleep(250);
  check('letting go swaps them', a1.x === r3.x && a1.y === r3.y && a3.x === r1.x && a3.y === r1.y, `a1 ${a1.x},${a1.y} a3 ${a3.x},${a3.y}`);
  N.WM.close(a2); await H.sleep(250);
  check('closing one retiles the rest', !overlap(a1, a3) && a1.w + a3.w > wk.w - 30, `${a1.w}+${a3.w}`);
  N.WM.sendWs(a3, 2); await H.sleep(250);
  check('sending one away retiles too', a1.w > wk.w - 20);
  wr = N.WM.open('wired'); wr.app.exec('tile auto'); await H.sleep(100);
  check('tile auto in WIRED turns it off', !N.WM.isAuto(1));
  await N.BOOT.reboot(); N.BOOT.skip(); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(200);
  N.WM.auto[3] = true; N.WM.saveSession(); N.WM.writeSession();
  await N.BOOT.reboot(); N.BOOT.skip(); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(200);
  check('auto-tiling is remembered per workspace', N.WM.isAuto(3) && !N.WM.isAuto(1));
  // snapping on a free workspace
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  const sw = N.WM.open('notes', { path: '/home/notes/first.txt' }); await H.sleep(200);
  const tx = sw.x + 30, ty = sw.y + 5;
  pointer(p, 'pointerdown', tx, ty); pointer(p, 'pointermove', 2, N.WM.work().y + 100); await H.sleep(30);
  check('dragging to the left edge previews the left half', N.WM.snap && N.WM.snap.kind === 'rect' && N.WM.snap.r.x < 10 && Math.abs(N.WM.snap.r.w - N.WM.W / 2) < 12);
  shot(p, '37-snap-preview');
  pointer(p, 'pointerup', 2, N.WM.work().y + 100); await H.sleep(250);
  check('letting go snaps it to the left half', sw.x < 10 && Math.abs(sw.w - N.WM.W / 2) < 12 && sw.h > N.WM.work().h - 20, `${sw.x},${sw.y} ${sw.w}x${sw.h}`);
  pointer(p, 'pointerdown', sw.x + 30, sw.y + 5); pointer(p, 'pointermove', N.WM.W - 2, N.WM.H - 20); pointer(p, 'pointerup', N.WM.W - 2, N.WM.H - 20); await H.sleep(250);
  check('the bottom right corner gives a quarter', sw.x > N.WM.W / 2 - 10 && sw.y > N.WM.work().y + N.WM.work().h / 2 - 10 && sw.w < N.WM.W / 2 + 4, `${sw.x},${sw.y} ${sw.w}x${sw.h}`);
  pointer(p, 'pointerdown', sw.x + 30, sw.y + 5); pointer(p, 'pointermove', N.WM.W / 2, N.WM.work().y + 2); pointer(p, 'pointerup', N.WM.W / 2, N.WM.work().y + 2); await H.sleep(100);
  check('the top edge maximises', sw.maxed);
  pointer(p, 'pointerdown', N.WM.W / 2, N.WM.work().y + 5); pointer(p, 'pointermove', N.WM.W / 2 + 40, N.WM.work().y + 80); pointer(p, 'pointerup', N.WM.W / 2 + 40, N.WM.work().y + 80); await H.sleep(100);
  check('a drag in the middle just moves it', !N.WM.snap);
  const real1 = p.errors.filter(e => !/console\.(warn|error)/.test(e));
  check('no script errors in the window manager run', !real1.length, real1.slice(0, 2).join(' | '));
  p.w.close();

  // ---------- disk backup and drag-in ----------
  p = await boot({ idb: new H.FDB() }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  let dl = null; p.w.HTMLAnchorElement.prototype.click = function () { dl = { name: this.download, href: this.href }; };
  let picked = 0; p.w.HTMLInputElement.prototype.click = function () { if (this.type === 'file') picked++; };
  N.VFS.write('/home/notes/keep.txt', 'keep me'); N.WM.wired = N.WM.open('notes', { path: '/home/notes/keep.txt' });
  N.SHELL.setTheme('amber'); N.VFS.write('/home/samples/k.wav', 'data:audio/wav;base64,UklGRg=='); N.WM.writeSession(); await N.VFS.sync();
  const snap = JSON.stringify(N.DISK.snapshot());
  const ex = await N.DISK.export();
  check('EXPORT downloads the whole disk as one .json', dl && /^nyarcis-disk-\d{8}-\d{4}\.json$/.test(dl.name) && ex.size > 1000, dl && dl.name);
  check('the backup holds every file, sounds included', JSON.parse(snap).files.length === N.VFS.count() && snap.includes('UklGRg=='));
  let saved = null; N.DISK.dlP = Promise.resolve({ save: async r => { saved = r; return { status: 'saved' }; } });
  const ex2 = await N.DISK.export();
  check('inside claude.ai it saves through the page\'s downloads permission', ex2 && ex2.via === 'claude' && saved && /\.json$/.test(saved.filename) && saved.data === JSON.stringify(JSON.parse(saved.data)));
  N.DISK.dlP = Promise.resolve({ save: async () => { throw { code: 'declined' }; } });
  check('a declined save says so and saves nothing', (await N.DISK.export()) === null);
  N.DISK.dlP = null;
  N.VFS.rm('/home/notes/keep.txt'); N.VFS.write('/home/notes/extra.txt', 'new'); N.SHELL.setTheme('green');
  await N.DISK.load(snap, 'merge');
  check('MERGE brings deleted files back and keeps new ones', N.VFS.read('/home/notes/keep.txt') === 'keep me' && N.VFS.exists('/home/notes/extra.txt'));
  N.VFS.rm('/home/notes/keep.txt');
  await N.DISK.load(snap, 'replace'); await H.sleep(800); await H.until(() => N.BOOT.phase === 'up', 10000); N.BOOT.skip(); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(400);
  check('REPLACE restores the disk exactly and reboots into it', N.VFS.exists('/home/notes/keep.txt') && !N.VFS.exists('/home/notes/extra.txt') && N.VFS.count() === JSON.parse(snap).files.length, N.VFS.count() + ' vs ' + JSON.parse(snap).files.length);
  check('settings and open windows come back with it', N.K.settings.theme === 'amber' && N.WM.wins.some(w => w.name === 'notes' && w.app.path === '/home/notes/keep.txt'));
  let bad = 0; for (const t of ['{nope', '{"format":"other","files":[]}', '[]']) { try { N.DISK.parse(t); } catch (e) { bad++; } }
  const sly = N.DISK.parse(JSON.stringify({ format: 'cybex-navi-disk', version: 1, files: [{ path: '/home/../etc', data: 'x' }, { path: 'rel', data: 'x' }, { path: '/ok.txt', data: 'x' }] }));
  check('broken or foreign files are refused, odd paths dropped', bad === 3 && sly.files.length === 1 && sly.files[0].path === '/ok.txt');
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  const F = (b, n, t) => new p.w.File([b], n, { type: t });
  let o = await N.DISK.drop([F('an idea', 'idea.txt', 'text/plain')], 600, 400); await H.sleep(150);
  check('a dropped text file goes to /home/notes and opens', o[0] === '/home/notes/idea.txt' && N.VFS.read(o[0]) === 'an idea' && N.WM.focus && N.WM.focus.name === 'notes');
  o = await N.DISK.drop([F('P.background(0)', 'mine.js', 'text/javascript'), F('s("bd")', 'beat.str', '')], 600, 400);
  check('sketches and patterns go to their own folders', o.join() === '/home/sketches/mine.js,/home/patterns/beat.str', o.join());
  o = await N.DISK.drop([F('an idea again', 'idea.txt', 'text/plain')], 600, 400);
  check('a name that exists gets a new one', o[0] === '/home/notes/idea2.txt' && N.VFS.read('/home/notes/idea.txt') === 'an idea', o[0]);
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(150);
  const fwin = N.WM.open('files', { path: '/home/notes' }); await H.sleep(150);
  o = await N.DISK.drop([F(new Uint8Array([137, 80, 78, 71]), 'pic.png', 'image/png')], fwin.x + 60, fwin.y + 60);
  check('dropped on FILES, it goes into that folder', o[0] === '/home/notes/pic.png' && N.VFS.read(o[0]).startsWith('data:image/png;base64,'), o[0]);
  const nwin = N.WM.wins.length; N.openPath('/home/notes/pic.png'); await H.sleep(50);
  check('a picture opens in the viewer, not as text', N.WM.wins.length === nwin + 1 && N.WM.focus && N.WM.focus.name === 'view');
  fwin.app.sel = '/home/notes/pic.png'; fwin.invalidate(); await H.sleep(50); fwin.app.draw(fwin.g, fwin.cw, fwin.ch, 0);
  check('FILES has EXPORT and IMPORT', ['EXPORT', 'IMPORT'].every(l => fwin.app.hits.some(h => h.label === l)));
  fwin.app.hits.find(h => h.label === 'IMPORT').fn();
  check('IMPORT asks the browser for a file', picked === 1);
  const big = F(new Uint8Array(21 * 1024 * 1024), 'huge.wav', 'audio/wav');
  o = await N.DISK.drop([big], 600, 400);
  check('a file over 20 MB is turned away with a note', !o.length && !N.VFS.exists('/home/samples/huge.wav'));
  // a real drop event on the screen
  const cv = p.w.document.getElementById('screen'), pt = N.CRT.toClient(640, 500);
  const de = new p.w.Event('drop', { bubbles: true, cancelable: true });
  Object.assign(de, { clientX: pt.x, clientY: pt.y }); Object.defineProperty(de, 'dataTransfer', { value: { files: [F('dropped for real', 'real.txt', 'text/plain')], types: ['Files'] } });
  cv.dispatchEvent(de); await H.sleep(300);
  check('dragging a file onto the screen saves it', de.defaultPrevented && N.VFS.exists('/home/notes/real.txt'));
  N.WM.closeMenu();
  o = await N.DISK.drop([F(snap, 'backup.json', 'application/json')], 600, 400);
  check('dropping a disk backup asks MERGE or REPLACE', !o.length && N.WM.menu && N.WM.menu.items.some(i => /^MERGE \d+ FILES IN$/.test(i.label)) && N.WM.menu.items.some(i => i.label === 'REPLACE THE DISK'));
  shot(p, '39-import-ask');
  N.WM.closeMenu();
  wr = N.WM.open('wired'); wr.app.exec('import /home/notes/idea.txt');
  check('import in WIRED checks the file first', !N.WM.menu);
  wr.app.exec('saver 10'); check('saver 10 in WIRED sets it', N.K.settings.saver === 10);
  wr.app.exec('saver now'); check('saver now starts it', N.SAVER.on); N.SAVER.stop();
  wr.app.exec('saver off'); check('saver off turns it off', N.K.settings.saver === 0);
  const real2 = p.errors.filter(e => !/console\.(warn|error)/.test(e));
  check('no script errors in the disk run', !real2.length, real2.slice(0, 2).join(' | '));
  p.w.close();

  const passed = results.filter(r => r.pass).length;
  console.log(`\n${passed}/${results.length} passed`);
  fs.writeFileSync(path.join(__dirname, 'results-v3.json'), JSON.stringify(results, null, 2));
  process.exit(passed === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
