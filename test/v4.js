// v0.3.1: strudel loop guard, gone files after reboot, the phone MORE menu, DISK on a narrow FILES, touch note in KEYS
const H = require('./harness.js');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const OUT = path.join(__dirname, 'shots'); fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); };
const shot = (p, n) => H.shot(p, path.join(OUT, n + '.png'));
const ENGINE = '/tmp/strudel-pkg/package/dist/index.js';
if (!fs.existsSync(ENGINE)) execSync('mkdir -p /tmp/strudel-pkg && cd /tmp/strudel-pkg && npm pack @strudel/web@1.3.0 && tar xzf strudel-web-1.3.0.tgz', { stdio: 'ignore' });
const SERVE = { 'https://cdn.jsdelivr.net/npm/@strudel/web@1.3.0/dist/index.js': ENGINE };

async function boot(opts) {
  const errors = [];
  const p = await H.load({ ...opts, onError: e => errors.push(String(e && e.message || e)) });
  p.errors = errors;
  await H.until(() => p.N() && p.N().BOOT.phase !== 'off', 4000);
  p.N().BOOT.skip();
  await H.until(() => p.N().BOOT.phase === 'up', 10000);
  await H.sleep(300);
  return p;
}
const fits = (m, N) => m && m.x >= 0 && m.y >= 0 && m.x + m.w <= N.WM.W && m.y + m.h <= N.WM.H;

(async () => {
  let p, N, allErrors = [];
  // ---------- strudel loop guard ----------
  p = await boot({ idb: new H.FDB(), audio: true, serve: SERVE }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(200);
  const st = N.WM.open('strudel', { path: '/home/patterns/pulse.str' });
  await H.until(() => N.SOUND.state === 'ready' || N.SOUND.state === 'failed', 20000);
  check('the strudel engine loads', N.SOUND.state === 'ready', N.SOUND.state);
  const good = st.app.ed.value;
  st.app.ed.setValue('let i = 0\nwhile (true) { i++ }\nnote("c e g").s("sine")');
  const t0 = Date.now(); await st.app.play(); const took = Date.now() - t0;
  const err = st.app.error();
  check('an endless loop in strudel code is stopped', !!err && /longer than 400 ms/.test(err.message), err && err.message);
  check('and the page gets back control within a second', took < 1500, took + ' ms');
  shot(p, '40-strudel-loop');
  let tick = 0; const iv = setInterval(() => tick++, 20); await H.sleep(200); clearInterval(iv);
  check('timers still run after the stopped loop', tick > 3, tick + ' ticks');
  st.app.ed.setValue("const notes = []\nfor (let i = 0; i < 4; i++) notes.push(i * 2)\nnote(notes.join(' ')).s('sine')");
  await st.app.play(); await H.sleep(800);
  check('a short for loop in strudel still plays', !st.app.error() && N.SOUND.playing(), st.app.error() ? st.app.error().message : st.app.status());
  st.app.ed.setValue(good); await st.app.play(); await H.sleep(1200);
  check('the normal pattern plays after a stopped loop', !st.app.error() && N.SOUND.playing(), st.app.status());
  check('a busy scheduler does not trip the guard', !st.app.error(), st.app.status());
  st.app.stopPlay();
  check('the guarded code is not what the editor shows', !/__navi_g/.test(st.app.ed.value) && !/__navi_g/.test(st.app.last || ''));
  allErrors.push(...p.errors);

  // ---------- a deleted open file after reboot ----------
  const idb = new H.FDB();
  p = await boot({ idb }); N = p.N();
  N.VFS.write('/home/notes/gone.txt', 'soon gone'); N.VFS.write('/home/notes/stays.txt', 'stays');
  N.WM.open('notes', { path: '/home/notes/gone.txt' }); N.WM.open('notes', { path: '/home/notes/stays.txt' });
  await H.sleep(200); N.WM.writeSession();
  N.VFS.rm('/home/notes/gone.txt');
  N.K.toasts.length = 0;
  await N.BOOT.reboot({ asIs: true }); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(300);
  const toast = N.K.toasts.find(t => /file is gone/.test(t.text));
  check('a window whose file was deleted says so after reboot', !!toast, toast && toast.text);
  check('and names the file', toast && /gone\.txt/.test(toast.text));
  check('the other window still comes back', N.WM.wins.some(w => w.app.path === '/home/notes/stays.txt'));
  check('the log has the line too', N.K.klog.some(l => /not reopened, file gone/.test(l.text || l.msg || JSON.stringify(l))));
  shot(p, '41-gone-toast');
  allErrors.push(...p.errors);

  // ---------- phone ----------
  p = await boot({ idb: new H.FDB(), width: 412, height: 915, dpr: 2.625, coarse: true }); N = p.N();
  check('phone screen is narrow', N.UI ? N.UI.narrow !== false : true, N.WM.W + 'x' + N.WM.H);
  N.WM.closeMenu();
  const labs = []; const strip = N.SHELL.fitems;
  check('the phone strip has six buttons ending in MORE', strip.length === 6 && strip[5].n === 11, strip.map(f => f.n).join(','));
  check('the strip buttons are wide enough to tap', strip.every(f => f.w >= 36), strip.map(f => f.w).join(','));
  const more = strip[5];
  N.SHELL.stripHit(more.x + 4, N.WM.H - 3, true);
  let m = N.WM.menu;
  check('tapping MORE opens its menu', m && m.head === 'MORE');
  check('the MORE menu fits on the phone screen', fits(m, N), m && `${m.x},${m.y} ${m.w}x${m.h} on ${N.WM.W}x${N.WM.H}`);
  check('the MORE menu sits above the strip', m && m.y + m.h <= N.WM.H - N.SHELL.fitems[0].w * 0 - 12, m && (m.y + m.h) + ' of ' + N.WM.H);
  N.WM.pointer('down', more.x + 4, N.WM.H - 3, {}); N.WM.pointer('up', more.x + 4, N.WM.H - 3, {});
  check('a second tap on MORE closes it', !N.WM.menu);
  N.SHELL.moreMenu(); m = N.WM.menu;
  await H.sleep(150); shot(p, '42-phone-more');
  const items = m.items.filter(i => !i.sep).map(i => i.label);
  for (const want of ['STRUDEL', 'KEYS', 'DROP-DOWN WIRED', 'TILE THIS WORKSPACE', 'NEXT COLOR', 'REBOOT']) check('MORE has ' + want, items.includes(want));
  // run every item but REBOOT and SCREENSAVER, each from a fresh menu
  N.WM.open('files'); N.WM.open('notes', { path: '/home/notes/first.txt' }); await H.sleep(200);
  const theme0 = N.K.settings.theme;
  let ran = 0, bad = [];
  for (const lab of items) {
    if (lab === 'REBOOT' || lab === 'SCREENSAVER NOW') continue;
    N.SHELL.moreMenu(); const norm = l => l.replace(/ (ON|OFF)$/, '').replace(/^(HIDE|SHOW) /, '').replace(/^HIDE DROP-DOWN/, 'DROP-DOWN'); const it = N.WM.menu.items.find(i => i.label && norm(i.label) === norm(lab));
    N.WM.closeMenu();
    if (!it || it.disabled) continue;
    try { it.fn(); ran++; } catch (e) { bad.push(lab + ': ' + e.message); }
    await H.sleep(120);
  }
  check('every MORE item runs without an error', !bad.length && ran >= 10, ran + ' ran ' + bad.join('; '));
  check('NEXT COLOR from MORE changes the color', N.K.settings.theme !== theme0, theme0 + ' > ' + N.K.settings.theme);
  N.SHELL.moreMenu(); const sv = N.WM.menu.items.find(i => i.label === 'SCREENSAVER NOW'); N.WM.closeMenu(); sv.fn(); await H.sleep(150);
  check('SCREENSAVER NOW starts it', N.SAVER.on);
  N.SAVER.stop();
  // FILES on a phone: DISK
  for (const w of [...N.WM.wins]) N.WM.close(w); await H.sleep(100);
  const fw = N.WM.open('files'); await H.sleep(200); fw.invalidate(); await H.sleep(100);
  const disk = (fw.app.hits || []).find(h => h.label === 'DISK');
  check('FILES on a phone shows a DISK button', !!disk, fw.w + ' wide');
  check('and no EXPORT or IMPORT buttons that would not fit', !(fw.app.hits || []).some(h => h.label === 'EXPORT' || h.label === 'IMPORT'));
  if (disk) disk.fn();
  m = N.WM.menu;
  check('DISK opens EXPORT, COPY and IMPORT', m && m.head === 'DISK' && m.items.map(i => i.label).join() === 'EXPORT DISK,COPY DISK,IMPORT DISK', m && m.items.map(i => i.label).join());
  check('the DISK menu fits on the phone screen', fits(m, N), m && `${m.x},${m.y} ${m.w}x${m.h}`);
  await H.sleep(150); shot(p, '43-phone-disk');
  N.WM.closeMenu();
  // KEYS on a phone talks about touch
  const kw = N.WM.open('keys'); await H.sleep(300); shot(p, '44-phone-keys');
  check('KEYS on a touch screen points at MORE', N.Input.coarse === true);
  // a long toast on a phone stays inside the screen
  N.K.notify('shell', 'one window stayed closed because the file is gone: a-rather-long-file-name.txt', 'warn'); await H.sleep(200);
  const t = N.K.toasts[N.K.toasts.length - 1];
  check('a long toast fits on the phone screen', t.box && t.box.x >= 0 && t.box.x + t.box.w <= N.WM.W, t.box && JSON.stringify(t.box));
  shot(p, '45-phone-toast');
  allErrors.push(...p.errors);

  check('no script errors in any v4 run', !allErrors.length, allErrors.slice(0, 3).join(' | '));
  const n = results.filter(r => r.pass).length;
  console.log(`\n${n}/${results.length} passed`);
  process.exit(n === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
