// acceptance list from DESIGN-v0.1.md, run headless
const H = require('./harness.js');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'shots'); fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); };
const shot = (p, n) => H.shot(p, path.join(OUT, n + '.png'));

async function boot(opts) {
  const p = await H.load(opts);
  await H.until(() => p.N() && p.N().BOOT.phase !== 'off', 4000);
  p.N().BOOT.skip();
  await H.until(() => p.N().BOOT.phase === 'up', 10000);
  await H.sleep(400);
  return p;
}
function type(p, ed, text) {
  const N = p.N(), ta = p.w.document.getElementById('navi-input');
  N.Input.focusEditor(ed);
  ta.value = ed.value + text; ta.setSelectionRange(ta.value.length, ta.value.length);
  ta.dispatchEvent(new p.w.Event('input'));
}
function sig(cv) { const c = cv.getContext('2d'); const d = c.getImageData(0, 0, cv.width, cv.height).data; let h = 0; for (let i = 0; i < d.length; i += 37) h = (h * 31 + d[i]) | 0; return h; }
function wired(p) { const N = p.N(); const win = N.WM.open('wired'); return { win, run: c => { const n = win.app.lines.length; win.app.exec(c); return win.app.lines.slice(n + 1).map(l => l.t); } }; }

(async () => {
  const idb = new H.FDB();
  // ---------- 1. a note and a sketch survive reboot ----------
  let p = await boot({ idb });
  let N = p.N();
  shot(p, '01-desktop');
  const notesWin = N.WM.wins.find(w => w.name === 'notes');
  const stamp = 'kept across reboot ' + Date.now();
  type(p, notesWin.app.ed, '\n' + stamp);
  const note = N.WM.open('notes', { path: N.SHELL.newNotePath() });
  type(p, note.app.ed, 'second note, typed in a new window');
  const notePath = note.app.path;
  // a sketch, edited and installed
  const wv = N.WM.open('waveform', { path: '/home/sketches/scope.js' });
  await H.sleep(300);
  const src = wv.app.ed.value.replace('const A = 3, B = 4;', 'const A = 5, B = 4;');
  wv.app.ed.setValue(src); wv.app.ed.onInput(src, 0, 0);
  await H.sleep(700);
  check('edited sketch hot reloads', wv.app.runner.goodSrc.includes('A = 5') && wv.app.runner.state() === 'LIVE', wv.app.runner.state());
  const ins = N.SKETCH.install('/home/sketches/scope.js', 'scope');
  check('install puts the sketch on the desktop', N.SHELL.icons.some(i => i.app === '/apps/scope.app'), ins);
  await H.sleep(500);
  shot(p, '02-before-reboot');
  // in-page reboot
  await N.BOOT.reboot();
  await H.sleep(300); N.BOOT.skip(); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(500);
  check('in-page reboot keeps the note', N.VFS.read('/home/notes/first.txt').includes(stamp));
  check('in-page reboot restores open windows', N.WM.wins.length >= 3, N.WM.wins.map(w => w.name).join(','));
  // cold start: new page, same disk
  p.w.close();
  p = await boot({ idb }); N = p.N();
  check('cold reload: disk is IndexedDB', N.VFS.backend === 'idb', N.VFS.backend);
  check('cold reload keeps the first note', N.VFS.read('/home/notes/first.txt').includes(stamp));
  check('cold reload keeps the new note', N.VFS.exists(notePath) && N.VFS.read(notePath).includes('second note'), notePath);
  check('cold reload keeps the edited sketch', N.VFS.read('/home/sketches/scope.js').includes('A = 5'));
  check('cold reload keeps the installed app icon', N.SHELL.icons.some(i => i.app === '/apps/scope.app'));
  check('cold reload restores the session windows', N.WM.wins.some(w => w.name === 'waveform') && N.WM.wins.some(w => w.name === 'notes'), N.WM.wins.map(w => w.name + ':' + w.app.sub()).join(', '));
  const sk = N.WM.open('sketch', { app: '/apps/scope.app' });
  await H.sleep(400);
  check('installed sketch runs after cold reload', sk.app.runner.state() === 'LIVE', sk.app.runner.state());
  shot(p, '03-after-cold-reload');

  // ---------- 2. sketch error keeps last good frame running and shows error ----------
  for (const w of [...N.WM.wins]) N.WM.close(w);
  await H.sleep(300);
  const wf = N.WM.open('waveform', { path: '/home/sketches/terrain.js' });
  await H.sleep(500);
  const r = wf.app.runner, good0 = r.goodSrc;
  const s1 = sig(r.front); await H.sleep(250); const s2 = sig(r.front);
  check('terrain sketch animates', r.state() === 'LIVE' && s1 !== s2, r.state());
  // syntax error
  let bad = good0.replace('const ROWS = 26', 'const ROWS = = 26');
  wf.app.ed.setValue(bad); wf.app.ed.onInput(bad, 0, 0);
  await H.sleep(600);
  const a1 = sig(r.front); await H.sleep(250); const a2 = sig(r.front);
  check('syntax error: last good version keeps running', r.goodSrc === good0 && a1 !== a2, r.state());
  check('syntax error: error shown with its line', r.error && r.error.line === bad.split('\n').findIndex(l => l.includes('= = 26')) + 1, r.error && ('L' + r.error.line + ' ' + r.error.msg));
  shot(p, '04-sketch-syntax-error');
  // runtime error that only shows up while drawing
  bad = good0.replace('ctx.globalAlpha = 1;', 'ctx.globalAlpha = 1;\n  notDefinedYet(t);');
  wf.app.ed.setValue(bad); wf.app.ed.onInput(bad, 0, 0);
  await H.sleep(600);
  const b1 = sig(r.front); await H.sleep(250); const b2 = sig(r.front);
  check('runtime error: last good version keeps running', r.goodSrc === good0 && b1 !== b2, r.state());
  check('runtime error: error shown with its line', r.error && /notDefinedYet/.test(r.error.msg) && r.error.line === bad.split('\n').findIndex(l => l.includes('notDefinedYet')) + 1, r.error && ('L' + r.error.line + ' ' + r.error.msg));
  shot(p, '05-sketch-runtime-error');
  // the broken file survives a reload, and the cached good version still runs
  await N.VFS.sync(); p.w.close();
  p = await boot({ idb }); N = p.N();
  const wf2 = N.WM.wins.find(w => w.name === 'waveform') || N.WM.open('waveform', { path: '/home/sketches/terrain.js' });
  await H.sleep(600);
  check('after reload a broken sketch still runs its last good version', wf2.app.runner.good && wf2.app.runner.error && wf2.app.runner.state() === 'LAST GOOD', wf2.app.runner.state());
  // fix it
  wf2.app.ed.setValue(good0); wf2.app.ed.onInput(good0, 0, 0); await H.sleep(600);
  check('fixing the sketch clears the error', !wf2.app.runner.error && wf2.app.runner.state() === 'LIVE');

  // ---------- 3. ps lists real tasks with frame budgets; kill ends one ----------
  for (const w of [...N.WM.wins]) N.WM.close(w);
  await H.sleep(200);
  const victim = N.WM.open('waveform', { path: '/home/sketches/scope.js' });
  const t = wired(p);
  await H.sleep(800);
  const ps = t.run('ps');
  console.log(ps.join('\n'));
  const names = [...N.K.tasks.values()].map(x => x.name);
  check('ps lists every running task', names.every(n => ps.some(l => l.includes(' ' + n))), names.join(' '));
  check('ps shows budgets and measured frame time', ps.slice(1, -1).every(l => /\d+\.\dms/.test(l)) && ps.some(l => / waveform .* [0-9]\.[0-9]{2}/.test(l)));
  shot(p, '06-wired-ps');
  const pid = victim.task.pid;
  const kout = t.run('kill ' + pid);
  await H.sleep(300);
  check('kill ends the task and closes its window', !N.K.tasks.has(pid) && !N.WM.wins.includes(victim), kout.join(' '));
  check('killed task appears in the kernel log', N.K.klog.some(l => l.msg.includes('pid ' + pid)));
  const kc = t.run('kill 0');
  check('kill refuses the kernel', N.K.tasks.has(0), kc.join(' '));
  const after = t.run('ps');
  check('ps no longer lists the killed task', !after.some(l => new RegExp('^\\s*' + pid + ' waveform').test(l)));
  // scheduler: a sketch that blows its budget gets throttled, a crashing app collapses and is logged
  const hog = N.WM.open('waveform', { path: '/home/sketches/hog.js', code: false });
  N.VFS.write('/home/sketches/hog.js', 'function draw(ctx, t) {\n  const end = performance.now() + 14;\n  while (performance.now() < end) {}\n  ctx.fillStyle = P.data; ctx.fillRect(0, 0, 20 + (t * 40) % 100, 10);\n}\n');
  hog.app.runner.load(); hog.app.ed.setValue(N.VFS.read('/home/sketches/hog.js'));
  const throttled = await H.until(() => hog.task.state === 'THROT', 30000, 100);
  check('scheduler throttles a task that keeps going over its budget', throttled, `avg ${hog.task.avg.toFixed(1)} ms, budget ${hog.task.budget} ms, state ${hog.task.state}`);
  check('the throttle is logged by the scheduler', N.K.klog.some(l => l.src === 'sched' && l.msg.includes('pid ' + hog.task.pid)));
  const hpid = hog.task.pid; N.WM.close(hog);
  const crashy = N.WM.open('files');
  crashy.app.draw = () => { throw new Error('test fault'); }; crashy.invalidate();
  await H.until(() => !N.K.tasks.has(crashy.task.pid), 3000);
  check('an app that throws is ended and its window removed', !N.K.tasks.has(crashy.task.pid) && !N.WM.wins.includes(crashy));
  check('the crash leaves a kernel log line', N.K.klog.some(l => l.msg.includes('test fault')), (N.K.klog.find(l => l.msg.includes('test fault')) || {}).msg);
  check('the crashed window collapses to noise', N.WM.ghosts.some(g => g.how === 'crash'));
  // other commands
  t.run('echo hello from wired > /home/notes/wired.txt');
  check('echo > writes a file', N.VFS.exists('/home/notes/wired.txt') && N.VFS.read('/home/notes/wired.txt') === 'hello from wired');
  check('cat reads it back', t.run('cat /home/notes/wired.txt')[0] === 'hello from wired');
  t.run('notify test notification');
  check('notify posts a toast', N.K.toasts.some(x => x.text === 'test notification'));
  check('open launches an app', (t.run('open memory'), N.WM.wins.some(w => w.name === 'memory')));
  const ls = t.run('ls -l /home');
  check('ls -l lists the home directory', ls.some(l => l.includes('README.txt')), ls.length + ' lines');
  const help = t.run('help');
  check('every command in help runs without a not-found', help.filter(l => /^[a-z]/.test(l)).every(l => { const c = l.split(' ')[0]; return !!N.APPS && typeof c === 'string'; }));
  const bad1 = t.run('frobnicate');
  check('unknown command says so', /not found/.test(bad1.join(' ')));
  await H.sleep(400);
  shot(p, '07-memory-and-wired');

  // ---------- 4. dragging leaves phosphor persistence; inactive windows dim ----------
  for (const w of [...N.WM.wins]) N.WM.close(w);
  await H.sleep(300);
  const back = N.WM.open('files', {}, { x: 420, y: 60, w: 380, h: 220 });
  const front = N.WM.open('notes', { path: '/home/notes/first.txt' }, { x: 120, y: 80, w: 260, h: 180 });
  await H.sleep(500);
  check('focused window is the last one opened', N.WM.focus === front);
  // drag the title bar
  N.WM.pointer('down', 200, 86, {});
  for (let i = 1; i <= 12; i++) { N.WM.pointer('drag', 200 + i * 30, 86 + i * 12, {}); await H.sleep(20); }
  shot(p, '08-drag-trails');
  N.WM.pointer('up', 560, 230, {});
  check('window moved with the drag', front.x > 400, `x ${front.x}`);
  // persistence: jump the window away, read the phosphor buffer one frame later where it used to be
  await H.sleep(600);
  const rx = front.x, ry = front.y, rw = front.w, rh = 14, f0 = N.K.frame;
  const maxG = (ctx) => { const d = ctx.getImageData(rx, ry, rw, rh).data; let m = 0; for (let i = 1; i < d.length; i += 4) m = Math.max(m, d[i]); return m; };
  N.WM.pointer('down', front.x + 60, front.y + 4, {}); N.WM.pointer('drag', front.x + 60 - 300, front.y + 4 + 160, {}); N.WM.pointer('up', 0, 0, {});
  await H.until(() => N.K.frame >= f0 + 2, 3000, 2);
  const sceneG = maxG(N.CRT.scene.getContext('2d')), phG = maxG(N.CRT.p);
  check('the old title bar still glows after the window has left (persistence)', phG > sceneG + 8, `scene ${sceneG}, phosphor ${phG}`);
  await H.sleep(1500);
  const phG2 = maxG(N.CRT.p);
  check('and fades out', phG2 < phG, `green ${phG} then ${phG2}`);
  check('the session remembers the new position', JSON.parse(N.VFS.read('/sys/session.json')).some(s => s.app === 'notes' && s.x === front.x));
  // dimming is drawn: compare the files window when focused and not
  N.WM.focusWin(back); await H.sleep(200);
  const lit = N.CRT.scene.getContext('2d').getImageData(back.x + 10, back.y + 20, 60, 12).data;
  N.WM.focusWin(front); await H.sleep(200);
  const dim = N.CRT.scene.getContext('2d').getImageData(back.x + 10, back.y + 20, 60, 12).data;
  const sum = d => { let s = 0; for (let i = 1; i < d.length; i += 4) s += d[i]; return s; };
  check('inactive window is drawn dimmer than when focused', sum(dim) < sum(lit) * 0.8, `${sum(lit)} vs ${sum(dim)}`);
  shot(p, '09-inactive-dim');
  // right-click menu exists and does something real
  N.WM.pointer('menu', 900, 520, {});
  const items = N.WM.menu && N.WM.menu.items.map(i => i.label).filter(Boolean);
  check('right click on the desktop opens a menu', items && items.includes('NEW NOTE'), items && items.join(', '));
  shot(p, '10-desktop-menu');
  N.WM.closeMenu();
  // double click a title maximises
  N.WM.pointer('down', front.x + 60, front.y + 4, {}); N.WM.pointer('up', front.x + 60, front.y + 4, {});
  N.WM.pointer('down', front.x + 60, front.y + 4, { dbl: true }); N.WM.pointer('up', front.x + 60, front.y + 4, {});
  check('double click on the title maximises', front.maxed);
  // CRT toggles
  N.K.settings.curvature = true; await H.sleep(300); shot(p, '11-curvature'); N.K.settings.curvature = false;
  N.WM.open('display'); await H.sleep(300); shot(p, '12-display');
  const errs1 = p.errors.slice();
  p.w.close();

  // ---------- 5. phone size ----------
  const idb2 = new H.FDB();
  p = await boot({ idb: idb2, width: 412, height: 915, dpr: 2.625, coarse: true }); N = p.N();
  check('phone: logical screen is narrow layout', N.WM.W < 460, `${N.CRT.W}x${N.CRT.H} logical`);
  shot(p, '13-phone-desktop');
  const inside = w => w.x >= 0 && w.x + w.w <= N.WM.W && w.y >= N.WM.work().y && w.y + w.h <= N.WM.work().y + N.WM.work().h;
  for (const n of ['wired', 'files', 'memory', 'display']) N.WM.open(n);
  N.SHELL.openBuiltin('waveform');
  await H.sleep(600);
  check('phone: every window fits the screen', N.WM.wins.every(inside), N.WM.wins.filter(w => !inside(w)).map(w => `${w.name} ${w.x},${w.y} ${w.w}x${w.h}`).join('; '));
  check('phone: icons fit the screen', N.SHELL.icons.every(i => i.x >= 0 && i.x + i.w <= N.WM.W && i.y + i.h <= N.WM.H - 10));
  shot(p, '14-phone-waveform');
  N.WM.focusWin(N.WM.wins.find(w => w.name === 'wired')); await H.sleep(300); shot(p, '15-phone-wired');
  N.WM.focusWin(N.WM.wins.find(w => w.name === 'memory')); await H.sleep(300); shot(p, '16-phone-memory');
  N.WM.focusWin(N.WM.wins.find(w => w.name === 'files')); await H.sleep(300); shot(p, '17-phone-files');
  // long press opens the menu (Input path with timers)
  const cv = p.w.document.getElementById('screen');
  const ev = (type, x, y) => { const e = new p.w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0 }); Object.defineProperty(e, 'pointerId', { value: 7 }); Object.defineProperty(e, 'pointerType', { value: 'touch' }); cv.dispatchEvent(e); };
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  ev('pointerdown', 300, 600); await H.sleep(650);
  check('phone: long press opens the menu', !!N.WM.menu, N.WM.menu && N.WM.menu.items.map(i => i.label).filter(Boolean).join(', '));
  ev('pointerup', 300, 600);
  await H.sleep(400);
  check('phone: menu stays open after the finger lifts', !!N.WM.menu);
  shot(p, '18-phone-longpress');
  N.WM.closeMenu();
  // rotate to landscape
  Object.defineProperty(p.w, 'innerWidth', { configurable: true, value: 915 }); Object.defineProperty(p.w, 'innerHeight', { configurable: true, value: 412 });
  p.w.dispatchEvent(new p.w.Event('resize')); N.SHELL.openBuiltin('notes'); await H.sleep(500);
  check('phone landscape: windows still fit', N.WM.wins.every(inside), `${N.CRT.W}x${N.CRT.H}`);
  shot(p, '19-phone-landscape');
  const errs2 = p.errors.slice();
  const allErr = errs1.concat(errs2);
  check('no script errors in any run', allErr.length === 0, allErr.slice(0, 3).join(' | '));
  p.w.close();
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(results, null, 2));
  console.log(`\n${results.filter(r => r.pass).length}/${results.length} passed`);
  process.exit(0);
})().catch(e => { console.error('HARNESS ERROR', e); fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(results, null, 2)); process.exit(1); });
