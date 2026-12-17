// SUPER key layer, workspaces, key sheet and the STRUDEL app, run headless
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
  const idb = new H.FDB();
  let p = await boot({ idb }), N = p.N();
  // start from a clean desktop
  for (const w of [...N.WM.wins]) N.WM.close(w);
  await H.sleep(300);

  // ---------- opening and closing ----------
  let pre = sup(p, 'Enter');
  check('SUPER+ENTER opens WIRED', N.WM.focus && N.WM.focus.name === 'wired' && pre, 'default prevented ' + pre);
  sup(p, 'e');
  check('SUPER+E opens FILES', N.WM.focus && N.WM.focus.name === 'files');
  sup(p, 'm');
  check('SUPER+M opens MEMORY', N.WM.focus && N.WM.focus.name === 'memory');
  const nWins = N.WM.wins.length;
  sup(p, 'c'); await H.sleep(50);
  check('SUPER+C closes the focused window', N.WM.wins.length === nWins - 1 && !N.WM.wins.some(w => w.name === 'memory'));
  sup(p, 'f');
  check('SUPER+F maximises', N.WM.focus && N.WM.focus.maxed);
  sup(p, 'f');
  check('SUPER+F again restores', N.WM.focus && !N.WM.focus.maxed);
  check('a plain key without SUPER does nothing global', !key(p, 'e') || N.WM.wins.length === nWins - 1);

  // ---------- typing in an editor does not swallow SUPER, and SUPER does not type ----------
  sup(p, 'n'); await H.sleep(100);
  const notes = N.WM.focus; notes.app.ed && notes.app.ed.focus && notes.app.ed.focus();
  const before = notes.app.ed.value;
  const typedPrev = sup(p, 'w');
  check('SUPER+W works while an editor has the keyboard', N.WM.focus.name === 'waveform' && typedPrev);
  check('and the note did not get a letter', notes.app.ed.value === before);

  // ---------- focus, move and resize by keyboard ----------
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(300);
  const A = N.WM.open('wired', {}, { x: 40, y: 60, w: 300, h: 200 });
  const B = N.WM.open('files', {}, { x: 500, y: 60, w: 300, h: 200 });
  const C = N.WM.open('memory', {}, { x: 40, y: 330, w: 300, h: 200 });
  N.WM.focusWin(A);
  sup(p, 'ArrowRight'); check('SUPER+RIGHT moves focus to the window on the right', N.WM.focus === B);
  sup(p, 'h'); check('SUPER+H moves focus back left', N.WM.focus === A);
  sup(p, 'j'); check('SUPER+J moves focus down', N.WM.focus === C);
  const x0 = C.x; sup(p, 'ArrowRight', { shift: true }); await H.sleep(250);
  check('SUPER+SHIFT+RIGHT moves the window 16 px', C.x === x0 + 16, x0 + ' -> ' + C.x);
  const w0 = C.w; sup(p, 'ArrowRight', { ctrl: true }); await H.sleep(250);
  check('SUPER+CTRL+RIGHT makes it 16 px wider', C.w === w0 + 16, w0 + ' -> ' + C.w);
  sup(p, 'Tab'); check('SUPER+TAB goes to another window', N.WM.focus !== C);

  // ---------- tiling ----------
  sup(p, 't'); await H.sleep(60); shot(p, '20-tile-moving'); await H.sleep(300);
  const vis = N.WM.vis(), a = N.WM.work();
  const noOverlap = vis.every((w, i) => vis.every((v, j) => i === j || !overlap(w, v)));
  const inside = vis.every(w => w.x >= a.x && w.y >= a.y && w.x + w.w <= a.x + a.w && w.y + w.h <= a.y + a.h);
  check('SUPER+T tiles: no window overlaps another', noOverlap, vis.map(w => `${w.x},${w.y} ${w.w}x${w.h}`).join(' | '));
  check('and every window sits inside the screen', inside);
  shot(p, '21-tiled');

  // ---------- SUPER + drag moves a window from anywhere in it ----------
  const T = N.WM.focus, tx = T.x, ty = T.y;
  const gx = T.x + Math.round(T.w / 2), gy = T.y + Math.round(T.h / 2);
  pointer(p, 'pointerdown', gx, gy, { alt: true });
  pointer(p, 'pointermove', gx + 30, gy + 20, { alt: true });
  pointer(p, 'pointerup', gx + 30, gy + 20, { alt: true });
  check('SUPER+drag on the content moves the window', T.x === tx + 30 && T.y === ty + 20, `${tx},${ty} -> ${T.x},${T.y}`);
  const sw = T.w;
  pointer(p, 'pointerdown', gx + 30, gy + 20, { alt: true, button: 2 });
  pointer(p, 'pointermove', gx + 10, gy + 20, { alt: true, button: 2 });
  pointer(p, 'pointerup', gx + 10, gy + 20, { alt: true, button: 2 });
  check('SUPER+right drag resizes it', Math.abs(T.w - (sw - 20)) <= 1 && !N.WM.menu, sw + ' -> ' + T.w);

  // ---------- workspaces ----------
  const onOne = N.WM.wins.length;
  sup(p, '2'); await H.sleep(100);
  check('SUPER+2 goes to workspace 2', N.WM.ws === 2 && N.WM.vis().length === 0 && !N.WM.focus);
  shot(p, '22-workspace-osd');
  sup(p, 'e'); const F2 = N.WM.focus;
  check('a window opened there lives on workspace 2', F2 && F2.ws === 2);
  check('workspace 1 windows are hidden, not closed', N.WM.wins.length === onOne + 1 && N.WM.wins.filter(w => w.ws === 1).length === onOne);
  const m1 = N.K.tasks.size; sup(p, '1'); await H.sleep(50);
  check('SUPER+1 comes back with focus on a workspace 1 window', N.WM.ws === 1 && N.WM.focus && N.WM.focus.ws === 1);
  check('hidden windows keep their tasks running', N.K.tasks.size === m1);
  const moving = N.WM.focus; sup(p, '3', { shift: true });
  check('SUPER+SHIFT+3 sends the focused window to workspace 3', moving.ws === 3 && N.WM.ws === 1 && N.WM.focus !== moving);
  sup(p, ']'); check('SUPER+] goes to the next workspace', N.WM.ws === 2);
  sup(p, '[', {}); sup(p, '[', {}); check('SUPER+[ wraps around', N.WM.ws === 4);
  sup(p, '2');
  // clicking the strip box is a real control
  const box = N.SHELL.wsBoxes.find(b => b.n === 3);
  pointer(p, 'pointerdown', box.x + 3, 5); pointer(p, 'pointerup', box.x + 3, 5);
  check('clicking workspace 3 in the top strip switches to it', N.WM.ws === 3 && N.WM.focus === moving);
  // opening a single-instance app that lives elsewhere goes there
  sup(p, '4'); sup(p, 'm');
  check('SUPER+M with MEMORY on another workspace goes to it', N.WM.ws === N.WM.wins.find(w => w.name === 'memory').ws);

  // ---------- run menu ----------
  sup(p, 'r');
  check('SUPER+R opens the run menu', N.WM.menu && N.WM.menu.head === 'RUN');
  key(p, 'd'); const selLabel = N.WM.menu.items[N.WM.menu.sel].label.trim();
  check('typing a letter jumps to an entry', /^DISPLAY/.test(selLabel), selLabel);
  key(p, 'Enter');
  check('ENTER opens it', N.WM.focus && N.WM.focus.name === 'display' && !N.WM.menu);

  // ---------- key sheet and choosing the SUPER key ----------
  sup(p, '/'); await H.sleep(100);
  const ks = N.WM.focus;
  check('SUPER+/ opens the key sheet', ks && ks.name === 'keys');
  shot(p, '23-key-sheet');
  const metaBtn = ks.app.hits.find(h => h.w > 0 && h.x > 40);
  const o = ks.contentOrigin();
  pointer(p, 'pointerdown', o.x + metaBtn.x + 2, o.y + metaBtn.y + 2); pointer(p, 'pointerup', o.x + metaBtn.x + 2, o.y + metaBtn.y + 2);
  check('the META button switches SUPER to META', N.K.settings.superKey === 'meta');
  const nW = N.WM.wins.length;
  sup(p, 'e'); check('then ALT+E does nothing', N.WM.wins.length === nW);
  key(p, 'e', { meta: true }); check('and META+E opens FILES', N.WM.wins.length === nW + 1 || N.WM.focus.name === 'files');
  N.K.settings.superKey = 'alt'; N.K.saveSettings();

  // ---------- hold SUPER for the hint ----------
  for (const w of N.WM.vis()) N.WM.focusWin(null);
  key(p, 'Alt', { alt: true, code: 'AltLeft' }); await H.sleep(900);
  check('holding SUPER shows the hint after a moment', N.KEYS.held && !N.KEYS.used);
  shot(p, '24-hold-hint');
  p.w.dispatchEvent(new p.w.KeyboardEvent('keyup', { key: 'Alt', code: 'AltLeft', bubbles: true }));
  check('letting go hides it', !N.KEYS.held);

  // ---------- workspaces survive reboot ----------
  const layout = N.WM.wins.map(w => w.name + '@' + w.ws).sort().join(' '), curWs = N.WM.ws;
  await N.BOOT.reboot(); N.BOOT.skip(); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(400);
  const after = N.WM.wins.map(w => w.name + '@' + w.ws).sort().join(' ');
  check('reboot keeps which window is on which workspace', after === layout, after);
  check('and comes back on the same workspace', N.WM.ws === curWs, 'ws ' + N.WM.ws);
  // ---------- desktop eye on and off ----------
  const emptyWs = [1, 2, 3, 4].find(n => !N.WM.wins.some(w => w.ws === n)) || 4; N.WM.goWs(emptyWs); await H.sleep(900);
  const eyeLight = () => { const a = N.WM.work(), d = N.CRT.scene.getContext('2d').getImageData(Math.round(N.WM.W * 0.4), Math.round(a.y + a.h * 0.3), Math.round(N.WM.W * 0.3), Math.round(a.h * 0.35)).data; let s = 0; for (let i = 1; i < d.length; i += 4) s += d[i]; return s / (d.length / 4); };
  const lit = eyeLight();
  sup(p, 'b'); await H.sleep(900);
  const dark = eyeLight();
  check('SUPER+B turns the desktop eye off', N.K.settings.eye === false && dark < lit * 0.4, `green ${lit.toFixed(1)} then ${dark.toFixed(1)}`);
  shot(p, '29-eye-off');
  const dm = N.SHELL.desktopMenu(N.WM.W - 40, N.WM.work().y + 40).find(i => /EYE/.test(i.label || ''));
  check('the desktop menu offers SHOW EYE when it is off', dm && dm.label === 'SHOW EYE');
  await N.BOOT.reboot(); N.BOOT.skip(); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(300);
  check('the eye stays off after reboot', N.K.settings.eye === false);
  const dsp = N.WM.open('display'); await H.sleep(100);
  const eb = dsp.app.hits[0], dor = dsp.contentOrigin();
  pointer(p, 'pointerdown', dor.x + eb.x + 2, dor.y + eb.y + 2); pointer(p, 'pointerup', dor.x + eb.x + 2, dor.y + eb.y + 2);
  check('the EYE row in DISPLAY turns it back on', N.K.settings.eye === true);
  const wr = N.WM.open('wired'); wr.app.exec('crt eye off'); await H.sleep(100);
  check('crt eye off in WIRED turns it off', N.K.settings.eye === false);
  wr.app.exec('crt eye on'); await H.sleep(100);
  N.WM.close(wr); N.WM.close(dsp);
  // ---------- QA: many windows, runaway loops ----------
  for (const w of [...N.WM.wins]) N.WM.close(w);
  for (let i = 0; i < 24; i++) N.WM.open(['wired', 'notes'][i % 2]);
  N.KEYS.tile(); await H.sleep(500);
  const tv = N.WM.vis(), ta2 = N.WM.work();
  check('tile with 24 windows keeps every window on screen', tv.every(w => w.x >= ta2.x - 1 && w.y >= ta2.y - 1 && w.x + w.w <= ta2.x + ta2.w + 1 && w.y + w.h <= ta2.y + ta2.h + 1), tv.length + ' windows');
  for (const w of [...N.WM.wins]) N.WM.close(w);
  N.VFS.write('/home/sketches/spin.js', 'function draw(ctx, t) {\n  let i = 0;\n  while (true) { i++; }\n}');
  const t0 = Date.now(); const sp = N.WM.open('waveform', { path: '/home/sketches/spin.js' }); await H.sleep(400);
  const r = sp.app.runner || sp.app.sk || {};
  check('a sketch with an endless loop is stopped instead of freezing the page', Date.now() - t0 < 3000 && /loop ran longer/.test(JSON.stringify(r.error || sp.app.error || '') + N.K.klog.slice(-5).map(l => l.msg).join(' ')), (Date.now() - t0) + ' ms');
  let loopOk = true; try { N.SKETCH.compile('function draw(c) { let s = 0; for (let i = 0; i < 2e6; i++) s += i; while (s > 0) s -= 1e11; }').draw(null, 0); } catch (e) { loopOk = e.message; }
  check('ordinary long loops still run', loopOk === true, String(loopOk));
  N.WM.close(sp);
  check('no script errors in the keys run', !p.errors.length, p.errors.slice(0, 2).join(' | '));
  p.w.close();

  // ---------- phone ----------
  p = await boot({ idb: new H.FDB(), width: 412, height: 915, dpr: 2.6, coarse: true }); N = p.N();
  N.WM.open('wired'); N.WM.open('files');
  N.KEYS.tile(); await H.sleep(400);
  const pv = N.WM.vis(), pa = N.WM.work();
  check('phone: tile stacks windows inside the screen', pv.every(w => w.x >= pa.x && w.y >= pa.y && w.x + w.w <= pa.x + pa.w && w.y + w.h <= pa.y + pa.h + 1) && pv.every((w, i) => pv.every((v, j) => i === j || !overlap(w, v))));
  const lastBox = N.SHELL.wsBoxes[N.SHELL.wsBoxes.length - 1];
  check('phone: workspace boxes fit in the top strip', lastBox.x + lastBox.w < N.WM.W / 2, `ends at ${lastBox.x + lastBox.w} of ${N.WM.W}`);
  shot(p, '25-phone-tiled');
  check('no script errors on the phone', !p.errors.length, p.errors.slice(0, 2).join(' | '));
  p.w.close();

  // ---------- STRUDEL ----------
  p = await boot({ idb: new H.FDB(), audio: true, serve: { 'https://cdn.jsdelivr.net/npm/@strudel/web@1.3.0/dist/index.js': ENGINE } }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  sup(p, 's'); const S = N.WM.focus;
  check('SUPER+S opens STRUDEL', S && S.name === 'strudel');
  check('the example patterns are on the disk', N.VFS.exists('/home/patterns/pulse.str') && N.VFS.exists('/home/patterns/drift.str'));
  const ready = await H.until(() => N.SOUND && N.SOUND.state !== 'loading' && N.SOUND.state !== 'off', 20000);
  check('the engine loads', ready && N.SOUND.state === 'ready', N.SOUND.state + ' ' + N.SOUND.err);
  const starts0 = p.w.__audio.starts;
  await S.app.play(); await H.sleep(1500);
  check('PLAY starts the pattern', N.SOUND.playing(), S.app.status());
  check('the pattern schedules sounds', p.w.__audio.starts - starts0 > 8, (p.w.__audio.starts - starts0) + ' node starts in 1.5 s');
  const ed = S.app.ed;
  ed.focus(); shot(p, '26-strudel-playing');
  const good = ed.value;
  // syntax error: keeps playing the last good pattern
  N.Input.focusEditor(ed);
  const ta = p.w.document.getElementById('navi-input');
  ta.value = good.replace('s("sbd*4")', 's("sbd*4"').replace(/\n\)\n?$/, '\n)\n'); ta.dispatchEvent(new p.w.Event('input'));
  key(p, 'Enter', { ctrl: true }); await H.sleep(600);
  const err = S.app.error();
  check('a broken edit shows an error', !!err, err && err.message);
  check('and the last good pattern keeps playing', N.SOUND.playing() && /LAST GOOD/.test(S.app.status()), S.app.status());
  check('the error points at a line', S.app.errLine(err) > 0, 'line ' + S.app.errLine(err));
  shot(p, '27-strudel-error');
  ta.value = good; ta.dispatchEvent(new p.w.Event('input'));
  key(p, 'Enter', { ctrl: true }); await H.sleep(400);
  check('fixing it clears the error', !S.app.error() && N.SOUND.playing());
  key(p, '.', { ctrl: true }); await H.sleep(100);
  check('CTRL+. stops', !N.SOUND.playing());
  await S.app.play(); await H.sleep(300);
  const pid = S.task.pid; N.K.kill(pid, 'killed'); await H.sleep(200);
  check('kill on the STRUDEL task stops the sound', !N.SOUND.playing() && !N.K.tasks.has(pid));
  const ps = N.WM.open('wired'); ps.app.exec('open /home/patterns/drift.str'); await H.sleep(200);
  check('WIRED can open a .str file in STRUDEL', N.WM.focus.name === 'strudel' && N.WM.focus.app.path === '/home/patterns/drift.str');
  const real = p.errors.filter(e => !/console\.(warn|error)/.test(e));
  check('no script errors in the STRUDEL run', !real.length, real.slice(0, 2).join(' | '));
  p.w.close();

  // ---------- engine not reachable ----------
  p = await boot({ idb: new H.FDB(), audio: true, serve: {} }); N = p.N();
  const so = N.WM.open('strudel', { path: '/home/patterns/pulse.str' });
  await H.until(() => N.SOUND.state === 'failed', 30000);
  check('with no network the app says the engine is offline', N.SOUND.state === 'failed' && so.app.status() === 'ENGINE OFFLINE', N.SOUND.err);
  check('the editor still works offline', !!so.app.ed && so.app.ed.value.length > 10);
  await H.sleep(200); shot(p, '28-strudel-offline');
  p.w.close();

  const passed = results.filter(r => r.pass).length;
  console.log(`\n${passed}/${results.length} passed`);
  fs.writeFileSync(path.join(__dirname, 'results-keys.json'), JSON.stringify(results, null, 2));
  process.exit(passed === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
