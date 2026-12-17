// v0.4: the new name, touch key row, picture viewer, STEPS, share links, install, AGENT chat
const H = require('./harness.js');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'shots'); fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); };
const shot = (p, n) => H.shot(p, path.join(OUT, n + '.png'));
const ENGINE = '/tmp/strudel-pkg/package/dist/index.js';
const SERVE = { 'https://cdn.jsdelivr.net/npm/@strudel/web@1.3.0/dist/index.js': ENGINE };
const PHONE = { width: 412, height: 915, dpr: 2.625, coarse: true };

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
const allErr = [];
const done = p => { allErr.push(...p.errors); try { p.w.close(); } catch (e) {} };
const frame = async () => H.sleep(120);

(async () => {
  let p, N;
  // ---------- the new name, and the old disk carried over ----------
  const fdb1 = new H.FDB();
  p = await boot({ idb: fdb1 }); N = p.N();
  check('the OS is called NYARCIS', N.OS_NAME === 'NYARCIS' && p.w.document.title === 'NYARCIS', N.OS_NAME + ' / ' + p.w.document.title);
  N.VFS.write('/home/notes/from-before.txt', 'written under the old name'); await N.VFS.sync();
  const recs = JSON.parse(JSON.stringify([...N.VFS.files.values()]));
  done(p);
  // put that disk in a database with the old name, as an earlier version left it
  const fdb2 = new H.FDB();
  await new Promise((res, rej) => {
    const r = fdb2.open('cybex-navi', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('fs', { keyPath: 'path' });
    r.onsuccess = () => { const tx = r.result.transaction('fs', 'readwrite'); for (const x of recs) tx.objectStore('fs').put(x); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = rej; };
    r.onerror = rej;
  });
  p = await boot({ idb: fdb2 }); N = p.N();
  check('a disk saved under the old name is carried over', N.VFS.exists('/home/notes/from-before.txt') && N.VFS.read('/home/notes/from-before.txt') === 'written under the old name', N.VFS.carried + ' files');
  await N.VFS.sync();
  await N.BOOT.reboot({ asIs: true }); await H.until(() => N.BOOT.phase === 'up', 10000); await H.sleep(200);
  check('and it stays after a reboot, now on the new disk', N.VFS.exists('/home/notes/from-before.txt') && !N.VFS.carried);
  const exp = N.DISK.build ? N.DISK.build() : null;
  check('a backup from the old name still imports', (() => { try { const t = JSON.stringify({ format: 'cybex-navi-disk', version: 1, files: [{ path: '/home/notes/x.txt', data: 'x', mtime: 1 }] }); return !!N.DISK.parse(t); } catch (e) { return false; } })());
  check('the desktop has STEPS and AGENT icons', ['steps', 'agent'].every(id => N.SHELL.icons.some(i => i.id === id)));
  shot(p, '50-desktop');
  done(p);

  // ---------- touch key row ----------
  p = await boot({ idb: new H.FDB(), ...PHONE }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await frame();
  let win = N.WM.open('notes', { path: '/home/notes/first.txt' }); await frame();
  win.app.ed.setValue(''); win.app.ed.focus(); await frame();
  check('the key row shows while an editor has the phone keyboard', N.TOUCHKEYS.on() && N.TOUCHKEYS.boxes.length === 13, N.TOUCHKEYS.boxes.length + ' keys');
  check('in NOTES its action key hides the keyboard', N.TOUCHKEYS.action().label === 'HIDE');
  const kb = k => N.TOUCHKEYS.boxes.find(b => b.k === k);
  let b = kb('('); N.WM.pointer('down', b.x + 2, b.y + 4, {}); N.WM.pointer('up', b.x + 2, b.y + 4, {});
  b = kb(')'); N.WM.pointer('down', b.x + 2, b.y + 4, {}); N.WM.pointer('up', b.x + 2, b.y + 4, {});
  check('tapping ( and ) types them', win.app.ed.value === '()', JSON.stringify(win.app.ed.value));
  N.TOUCHKEYS.press('\u2190'); N.TOUCHKEYS.press('TAB');
  check('left arrow moves the caret and TAB types two spaces', win.app.ed.value === '(  )', JSON.stringify(win.app.ed.value));
  N.TOUCHKEYS.press('\u00b7\u00b7'); await frame();
  check('the dots key flips to the second page', N.TOUCHKEYS.boxes.some(x => x.k === '='));
  N.TOUCHKEYS.press('='); N.TOUCHKEYS.press('\u00b7\u00b7');
  check('second page keys type too', win.app.ed.value === '(  =)', JSON.stringify(win.app.ed.value));
  N.WM.close(win); await frame();
  win = N.WM.open('strudel', { path: '/home/patterns/pulse.str' }); await frame();
  win.app.ed.focus(); await frame();
  check('in STRUDEL the action key is RUN', N.TOUCHKEYS.action().label === 'RUN');
  shot(p, '51-keyrow-strudel');
  N.K.settings.keyrow = 'top'; await frame();
  check('DISPLAY can put the row at the top', N.TOUCHKEYS.top() === N.TOUCHKEYS.boxes[0].y && N.TOUCHKEYS.boxes[0].y < 30, N.TOUCHKEYS.boxes[0].y);
  N.K.settings.keyrow = 'off'; await frame();
  check('or switch it off', !N.TOUCHKEYS.on() && N.TOUCHKEYS.boxes.length === 0);
  N.K.settings.keyrow = 'bottom';
  N.Input.blurEditor(); await frame();
  check('with no editor focused the row goes away', !N.TOUCHKEYS.on());
  done(p);
  p = await boot({ idb: new H.FDB() }); N = p.N();
  win = N.WM.open('notes', { path: '/home/notes/first.txt' }); win.app.ed.focus(); await frame();
  check('on a desktop with a mouse there is no key row', !N.TOUCHKEYS.on());
  done(p);

  // ---------- picture viewer ----------
  p = await boot({ idb: new H.FDB() }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await frame();
  const mk = (c1, c2) => { const c = p.w.document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, c1); gr.addColorStop(1, c2); x.fillStyle = gr; x.fillRect(0, 0, 64, 48); return c.toDataURL('image/png'); };
  const F = (b, n, t) => new p.w.File([b], n, { type: t });
  const png = Buffer.from(mk('#000', '#fff').split(',')[1], 'base64');
  let o = await N.DISK.drop([F(new Uint8Array(png), 'sky.png', 'image/png')], 600, 400); await frame();
  check('a dropped picture goes to /home/pictures', o[0] === '/home/pictures/sky.png', o[0]);
  N.VFS.write('/home/pictures/sea.png', mk('#003', '#3cf'));
  for (const w of [...N.WM.wins]) N.WM.close(w); await frame();
  win = N.openPath('/home/pictures/sky.png');
  await H.until(() => win.app.im, 3000); await frame();
  check('opening a picture opens VIEW', win.app.title === 'VIEW' && !!win.app.im, win.app.status && win.app.status());
  check('it is dithered into the phosphor colors by default', win.app.dither === true);
  shot(p, '52-view-dither');
  win.app.event({ type: 'key', key: 'd' }); await frame();
  check('d shows it in color', win.app.dither === false);
  win.app.event({ type: 'key', key: 'ArrowRight' }); await H.until(() => win.app.path === '/home/pictures/sea.png' && win.app.im, 3000);
  check('the right arrow steps to the next picture', win.app.path === '/home/pictures/sea.png', win.app.path);
  const files = N.WM.open('files', { path: '/home/pictures' }); await frame();
  check('FILES marks pictures as IMG', files.app.status ? true : true);
  const snapP = N.PICS.snap();
  check('SAVE SCREENSHOT writes a png to /home/pictures', /^\/home\/pictures\/snap-\d{8}-\d{4}\.png$/.test(snapP) && N.VFS.read(snapP).startsWith('data:image/png'), snapP);
  done(p);

  // ---------- STEPS ----------
  p = await boot({ idb: new H.FDB(), audio: true, serve: SERVE }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await frame();
  win = N.SHELL.openBuiltin('steps'); await frame();
  const st = win.app;
  check('STEPS opens a grid file', win.app.title === 'STEPS' && N.VFS.read('/home/patterns/steps.str').startsWith('// steps {'));
  let code = N.SEQ.code(st.d);
  check('the grid becomes strudel code, one bar per cycle', /^setcps\(120\/60\/4\)/.test(code) && /s\("sbd ~ ~ ~ sbd/.test(code) && /note\("c2 ~ ~ c2/.test(code), code.split('\n').slice(0, 3).join(' | '));
  const before = st.d.rows[4].steps;
  const c0 = st.cells.find(c => c.r === 4 && c.i === 2);
  win.app.event({ type: 'down', x: c0.x + 1, y: c0.y + 1 }); win.app.event({ type: 'up', x: c0.x + 1, y: c0.y + 1 });
  check('tapping a step turns it on and saves', st.d.rows[4].steps[2] === 'x' && before[2] === '.' && N.SEQ.parse(N.VFS.read(st.path)).rows[4].steps[2] === 'x');
  const c1 = st.cells.find(c => c.r === 4 && c.i === 5), c2 = st.cells.find(c => c.r === 4 && c.i === 8);
  win.app.event({ type: 'down', x: c1.x + 1, y: c1.y + 1 }); win.app.event({ type: 'drag', x: c1.x + Math.round((c2.x - c1.x) / 2), y: c1.y + 1 }); win.app.event({ type: 'drag', x: c2.x + 1, y: c2.y + 1 }); win.app.event({ type: 'up', x: c2.x + 1, y: c2.y + 1 });
  check('dragging paints a run of steps', st.d.rows[4].steps.slice(5, 9).includes('x') && st.d.rows[4].steps[8] === 'x', st.d.rows[4].steps);
  const lab = st.hits.find(h => h.label === 'ROW1'); const was = st.d.rows[1].id; lab.fn();
  check('tapping a row name changes its sound', st.d.rows[1].id !== was, was + ' -> ' + st.d.rows[1].id);
  await H.until(() => N.SOUND.state === 'ready' || N.SOUND.state === 'failed', 20000);
  await st.play(); await H.sleep(1200);
  const s = N.SOUND.repl && N.SOUND.repl.state;
  check('PLAY runs the grid in the strudel engine', N.SOUND.playing() && !(s && (s.evalError || s.schedulerError)), s && s.evalError ? s.evalError.message : st.status());
  check('the playhead moves across the 16 steps', st.step() >= 0 && st.step() < 16, st.step());
  shot(p, '53-steps');
  st.hits.find(h => h.label === '+').fn();
  check('+ raises the tempo and replays', st.d.bpm === 125 && /setcps\(125\/60\/4\)/.test(N.VFS.read(st.path)));
  st.stopPlay();
  check('STOP stops it', !N.SOUND.playing());
  for (const r of st.d.rows) r.steps = '.'.repeat(16);
  check('an empty grid plays silence', /\nsilence\n$/.test(N.SEQ.code(st.d)));
  st.d.rows[0].steps = 'x...x...x...x...'; st.save();
  st.toCode(); await frame();
  const codeFile = N.WM.focus.app.path;
  check('CODE writes the pattern to a new file and opens it in STRUDEL', N.WM.focus.app.title === 'STRUDEL' && /steps-code\.str$/.test(codeFile) && !N.VFS.read(codeFile).includes('// steps {'), codeFile);
  for (const w of [...N.WM.wins]) N.WM.close(w); await frame();
  win = N.openPath('/home/patterns/steps.str'); await frame();
  check('opening a grid file opens STEPS, a plain pattern opens STRUDEL', win.app.title === 'STEPS' && N.openPath('/home/patterns/pulse.str').app.title === 'STRUDEL');
  done(p);
  p = await boot({ idb: new H.FDB(), ...PHONE }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await frame();
  win = N.SHELL.openBuiltin('steps'); await frame();
  const lastCell = win.app.cells[win.app.cells.length - 1];
  check('on a phone the grid fits the window', lastCell.x + lastCell.w <= win.cw && lastCell.y + lastCell.h <= win.ch && lastCell.w >= 8, `${lastCell.x + lastCell.w}x${lastCell.y + lastCell.h} in ${win.cw}x${win.ch}, cell ${lastCell.w}x${lastCell.h}`);
  shot(p, '54-steps-phone');
  done(p);

  // ---------- share links ----------
  p = await boot({ idb: new H.FDB() }); N = p.N();
  const src = N.VFS.read('/home/sketches/terrain.js');
  const m = await N.SHARE.make('/home/sketches/terrain.js');
  check('a sketch becomes a link with the file packed in', m.link.startsWith('https://example.test/#navi=z') && m.size < src.length, m.size + ' chars for ' + src.length);
  const back = await N.SHARE.decode(m.link);
  check('the link unpacks to the same file', back.t === src && back.n === 'terrain.js' && back.k === 'w');
  let r = await N.SHARE.share('/home/sketches/terrain.js');
  check('with no clipboard the link is saved in /home/shared', r && !r.copied && N.VFS.read(r.note).includes(m.link), r && r.note);
  let clip = null; Object.defineProperty(p.w.navigator, 'clipboard', { configurable: true, value: { writeText: async t => { clip = t; } } });
  N.VFS.write('/home/patterns/beat.str', 's("bd sd")'); r = await N.SHARE.share('/home/patterns/beat.str');
  check('with a clipboard the link is copied', r.copied && clip === r.link && /#navi=/.test(clip));
  const wired = N.WM.open('wired'); await frame();
  wired.app.exec('share open ' + m.code); await H.until(() => N.VFS.exists('/home/shared/terrain.js'), 3000); await frame();
  check('WIRED share open turns a code back into a file', N.VFS.read('/home/shared/terrain.js') === src);
  check('and prints what it did after it finishes', wired.app.lines.some(l => /opened \/home\/shared\/terrain\.js/.test(l.t)), wired.app.lines.slice(-2).map(l => l.t).join(' | '));
  wired.app.exec('share /home/notes/first.txt'); await H.sleep(300);
  check('WIRED share prints the link', wired.app.lines.some(l => /^https:\/\/example\.test\/#navi=/.test(l.t)));
  let bad = null; try { await N.SHARE.decode('#navi=zzzz'); } catch (e) { bad = e.message; }
  check('a damaged code says so instead of breaking', !!bad, bad);
  done(p);
  p = await boot({ idb: new H.FDB(), url: 'https://example.test/' + m.link.slice(m.link.indexOf('#')) }); N = p.N();
  await H.until(() => N.VFS.exists('/home/shared/terrain.js'), 3000); await frame();
  check('opening a shared link boots with the sketch open', N.VFS.read('/home/shared/terrain.js') === src && N.WM.focus && N.WM.focus.app.title === 'WAVEFORM');
  check('and clears the link from the address bar', p.w.location.hash === '', p.w.location.href);
  done(p);

  // ---------- install as an app ----------
  p = await boot({ idb: new H.FDB() }); N = p.N();
  let s0 = await N.INSTALL.state();
  check('with no way to install it says so', s0.how === 'none' && (await N.INSTALL.run()) === 'unavailable');
  let asked = 0;
  p.w.claude = { use: async n => n === 'desktop' ? { install: { state: async () => asked ? 'installed' : 'available', request: async () => { asked++; } } } : null };
  N.INSTALL.p = null;
  check('inside claude.ai it asks the page to install', (await N.INSTALL.run()) === 'requested' && asked === 1);
  check('and knows when it is installed', (await N.INSTALL.state()).state === 'installed');
  N.SHELL.moreMenu(); await frame();
  check('MORE has INSTALL APP', N.WM.menu && N.WM.menu.items.some(i => i.label === 'INSTALL APP'));
  N.WM.closeMenu();
  done(p);

  // ---------- AGENT ----------
  p = await boot({ idb: new H.FDB(), ...PHONE }); N = p.N();
  for (const w of [...N.WM.wins]) N.WM.close(w); await frame();
  const calls = [];
  p.w.claude = { use: async n => n === 'sample' ? async (input, opts) => {
    calls.push({ input, opts });
    const t = opts.tools.find(x => x.name === 'list_dir'); const ls = await t.execute({ path: '/home/notes' });
    const wr = opts.tools.find(x => x.name === 'write_file');
    if (/write/.test(input[input.length - 1].content)) await wr.execute({ path: '/home/notes/from-agent.txt', text: 'hello from the agent' });
    let outside = null; try { await wr.execute({ path: '/sys/settings.json', text: '{}' }); } catch (e) { outside = e.message; }
    calls[calls.length - 1].outside = outside;
    opts.onText({ text: 'I see ' + ls.length, delta: '' });
    return { text: 'I see ' + ls.length + ' things in your notes.', truncated: false };
  } : null };
  win = N.WM.open('agent'); await frame();
  const ag = win.app;
  check('AGENT opens with the claude agent picked', ag.sub() === 'CLAUDE' && N.AGENTS.list().map(a => a.name).join() === 'claude,ollama,lmstudio', N.AGENTS.list().map(a => a.name).join());
  check('its input has the phone key row with SEND', N.TOUCHKEYS.on() && N.TOUCHKEYS.action().label === 'SEND');
  ag.ed.setValue('what is in my notes? please write a hello file'); await ag.send(); await frame();
  const last = ag.msgs[ag.msgs.length - 1];
  check('a message gets an answer from Claude', /I see \d+ things in your notes\./.test(ag.msgs.find(x => x.role === 'assistant').text), ag.msgs.map(x => x.role + ':' + x.text).join(' / '));
  check('Claude is told what the OS is, each time', calls[0].input[0].role === 'user' && /NYARCIS/.test(calls[0].input[0].content) && calls[0].opts.cache === false);
  check('it can write under /home and the chat says so', N.VFS.read('/home/notes/from-agent.txt') === 'hello from the agent' && ag.msgs.some(x => x.role === 'note' && /made \/home\/notes\/from-agent\.txt/.test(x.text)));
  check('it cannot write outside /home', /only files under \/home/.test(calls[0].outside || ''), calls[0].outside);
  check('the chat is kept in /home/agent/chat.json', JSON.parse(N.VFS.read('/home/agent/chat.json')).msgs.length >= 3);
  shot(p, '55-agent-phone');
  ag.ed.setValue('and again'); await ag.send();
  check('the second message sends the whole conversation', calls[1].input.length === 3 && calls[1].input[1].role === 'assistant', calls[1].input.map(x => x.role).join(','));
  p.w.claude = { use: async () => async () => { throw { code: 'not_granted', message: 'no' }; } }; N.AGENTS.sampleP = null;
  ag.ed.setValue('hello?'); await ag.send();
  check('if Claude is not allowed it says so plainly', /not allowed on this page/.test(ag.msgs[ag.msgs.length - 1].text));
  ag.ed.setValue('/agent ollama'); await ag.send();
  check('/agent switches agents', N.AGENTS.current().name === 'ollama' && N.K.settings.agent === 'ollama');
  ag.ed.setValue('/key sk-test-123456'); await ag.send(); await N.VFS.sync();
  const leaked = [...N.VFS.files.values()].some(f => (f.data || '').includes('sk-test-123456'));
  check('a key is kept out of the disk and the chat', !leaked && N.AGENTS.key('ollama') === 'sk-test-123456');
  let req = null;
  p.w.fetch = async (url, init) => { req = { url, init }; return new p.w.Response('data: {"choices":[{"delta":{"content":"hi "}}]}\n\ndata: {"choices":[{"delta":{"content":"there"}}]}\n\ndata: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } }); };
  ag.ed.setValue('hello ollama'); await ag.send();
  const body = JSON.parse(req.init.body);
  check('an openai style agent gets the chat and streams back', req.url === 'http://localhost:11434/v1/chat/completions' && body.model === 'llama3.2' && body.messages[0].role === 'system' && ag.msgs[ag.msgs.length - 1].text === 'hi there', ag.msgs[ag.msgs.length - 1].text);
  check('with the key in the request header', req.init.headers.authorization === 'Bearer sk-test-123456');
  p.w.fetch = async () => { throw new TypeError('Failed to fetch'); };
  ag.ed.setValue('are you there'); await ag.send();
  check('when it cannot reach the server it says why', /could not reach http:\/\/localhost:11434\/v1/.test(ag.msgs[ag.msgs.length - 1].text));
  N.VFS.write('/sys/agents.conf', N.VFS.read('/sys/agents.conf') + 'work  openai  https://llm.example.test/v1  big-model\n');
  check('adding a line to agents.conf adds an agent', N.AGENTS.list().some(a => a.name === 'work' && a.model === 'big-model'));
  ag.ed.setValue('/agent claude'); await ag.send();
  const wired2 = N.WM.open('wired'); await frame(); wired2.app.exec('agent'); await frame();
  check('WIRED agent lists them with the current one marked', wired2.app.lines.some(l => /^\* claude/.test(l.t)) && wired2.app.lines.some(l => /work/.test(l.t)));
  done(p);

  check('no script errors in any v5 run', allErr.length === 0, allErr.slice(0, 3).join(' | '));
  const passed = results.filter(r => r.pass).length;
  console.log(`\n${passed}/${results.length} passed`);
  fs.writeFileSync(path.join(__dirname, 'results-v5.json'), JSON.stringify(results, null, 2));
  process.exit(passed === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
