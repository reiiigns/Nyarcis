// ---- AGENT: chat with an AI agent that can see the disk ----
// Agents are listed in /sys/agents.conf, so which one you talk to is a setting, not code.
// claude  talks through the claude.ai page itself: no key, and it can use the OS tools below.
// openai  is any server that speaks the common chat format (Ollama, LM Studio, OpenRouter, your own).
// Keys are kept in this browser only, never on the disk, so they never go out in a disk backup.
const AGENTS_CONF = `# agents for the AGENT app, one per line:
#   name   kind    url                          model
# kind is claude (through the claude.ai page, no key needed)
# or openai (any server that speaks the common chat format).
# a key, if the server needs one, is typed in the app with /key and
# stays in this browser. it is never written to the disk.
# pick one in the app, or in WIRED with: agent <name>
claude     claude
ollama     openai  http://localhost:11434/v1    llama3.2
lmstudio   openai  http://localhost:1234/v1     local-model
# openrouter openai https://openrouter.ai/api/v1 <model name>
`;
VFS.extra['/sys/agents.conf'] = AGENTS_CONF;

const AGENTS = {
  list() {
    let text = AGENTS_CONF; try { if (VFS.exists('/sys/agents.conf')) text = VFS.read('/sys/agents.conf'); } catch (e) {}
    const out = [];
    for (const raw of text.split('\n')) {
      const line = raw.replace(/#.*$/, '').trim(); if (!line) continue;
      const [name, kind, url, model] = line.split(/\s+/);
      if (!name || !/^(claude|openai)$/.test(kind || '')) continue;
      if (kind === 'openai' && !/^https?:\/\//.test(url || '')) continue;
      out.push({ name: name.toLowerCase(), kind, url: kind === 'openai' ? url.replace(/\/+$/, '') : '', model: model || '' });
    }
    if (!out.some(a => a.kind === 'claude')) out.unshift({ name: 'claude', kind: 'claude', url: '', model: '' });
    return out;
  },
  current() { const l = this.list(); return l.find(a => a.name === K.settings.agent) || l[0]; },
  pick(name) { const a = this.list().find(x => x.name === String(name).toLowerCase()); if (!a) return null; K.settings.agent = a.name; K.saveSettings(); return a; },
  mem: {},
  key(name) { try { const v = localStorage.getItem('navi.key.' + name); if (v) return v; } catch (e) {} return this.mem[name] || ''; },
  setKey(name, v) { this.mem[name] = v; try { if (v) localStorage.setItem('navi.key.' + name, v); else localStorage.removeItem('navi.key.' + name); return true; } catch (e) { return false; } },
  // the page's own way to ask Claude; null outside claude.ai
  sampleP: null,
  sample() {
    if (!this.sampleP) this.sampleP = (globalThis.claude && typeof globalThis.claude.use === 'function') ? Promise.resolve(globalThis.claude.use('sample')).catch(() => null) : Promise.resolve(null);
    return this.sampleP;
  },
  brief() {
    return `You are the agent inside ${OS_NAME} ${OS_VERSION}, a small operating system drawn on a canvas in a web browser. ` +
      `The person who uses it is typing to you in its AGENT app. Its files are on a virtual disk: /home/notes holds notes, ` +
      `/home/sketches holds WAVEFORM sketches (JavaScript that draws on a canvas each frame), /home/patterns holds Strudel music patterns (.str), ` +
      `/home/samples their sounds, /home/pictures pictures, and /sys the settings. Apps: ${Object.keys(APPS).join(', ')}. ` +
      `Use the tools to look at files before you talk about them. You may write files only under /home; say which files you changed. ` +
      `Reply in plain text for a narrow monospace screen: short paragraphs, no markdown, no headings, no tables, no em dashes.`;
  },
  // what Claude can do in the OS; every tool returns small plain data
  tools(chat) {
    const home = p => { const n = VFS.norm(String(p || ''), '/home'); if (n !== '/home' && !n.startsWith('/home/')) throw new Error('only files under /home can be written'); return n; };
    return [
      { name: 'list_dir', description: 'List a directory on the OS disk.', inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
        execute: i => { const p = VFS.norm(String(i.path || '/home'), '/home'); if (!VFS.isDir(p)) throw new Error('not a directory: ' + p); return VFS.list(p).slice(0, 200).map(f => ({ name: VFS.base(f.path), dir: !!f.dir, bytes: f.dir ? undefined : (f.data || '').length })); } },
      { name: 'read_file', description: 'Read a text file on the OS disk. Long files are cut at 20000 characters.', inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
        execute: i => { const p = VFS.norm(String(i.path || ''), '/home'); const s = VFS.stat(p); if (!s || s.dir) throw new Error('no such file: ' + p); if (DISK.binary(s)) return { path: p, binary: true, type: DISK.mime(s) }; chat.note('read ' + p); return { path: p, text: s.data.slice(0, 20000), cut: s.data.length > 20000 }; } },
      { name: 'write_file', description: 'Create or replace a text file under /home. Use it when the person asks for a change or a new file.', inputSchema: { type: 'object', properties: { path: { type: 'string' }, text: { type: 'string' } }, required: ['path', 'text'] },
        execute: i => { const p = home(i.path); const dir = VFS.parent(p); if (!VFS.exists(dir)) VFS.mkdir(dir); const had = VFS.exists(p); VFS.write(p, String(i.text || '')); chat.note((had ? 'changed ' : 'made ') + p); return { ok: true, path: p }; } },
      { name: 'open', description: 'Open an app by name (files, waveform, notes, strudel, steps, wired, view, display, memory, keys) or a file by its path.', inputSchema: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] },
        execute: i => { const t = String(i.target || ''); if (APPS[t] && t !== 'sketch' && t !== 'agent') { SHELL.openBuiltin(t); chat.note('opened ' + t.toUpperCase()); return { ok: true }; } const p = VFS.norm(t, '/home'); openPath(p); chat.note('opened ' + p); return { ok: true }; } },
      { name: 'os_info', description: 'The OS name, version, open windows, theme and workspace.', inputSchema: { type: 'object', properties: {} },
        execute: () => ({ name: OS_NAME, version: OS_VERSION, theme: K.settings.theme, workspace: WM.ws, windows: WM.wins.map(w => ({ app: w.app.title, file: w.app.path || null, workspace: w.ws })) }) },
    ];
  },
};

class Agent {
  constructor() {
    this.title = 'AGENT'; this.w = 420; this.h = 320; this.minW = 200; this.minH = 160; this.hits = []; this.task = 'agent';
    this.msgs = []; this.scroll = 0; this.busy = null; this.path = '/home/agent/chat.json';
  }
  get animated() { return !!this.busy; }
  init(win) {
    this.win = win;
    try { if (VFS.exists(this.path)) this.msgs = JSON.parse(VFS.read(this.path)).msgs || []; } catch (e) { this.msgs = []; }
    if (!this.msgs.length) this.msgs.push({ role: 'note', text: `talking to ${AGENTS.current().name}. it can read your files and, when you ask, write under /home and open apps. /help lists the commands.` });
    this.ed = new TextEdit({ value: '', wrap: true, win, color: PAL.fg });
    this.ed.touchAction = { label: 'SEND', fn: () => this.send() };
    const base = this.ed.onKey.bind(this.ed);
    this.ed.onKey = ev => { if (ev.key === 'Enter' && !ev.shiftKey) { this.send(); return true; } return base(ev); };
    this.ed.focus();
  }
  saveArgs() { return {}; }
  sub() { return AGENTS.current().name.toUpperCase(); }
  status() { return this.busy ? 'THINKING' : 'READY'; }
  save() { try { if (!VFS.exists('/home/agent')) VFS.mkdir('/home/agent'); VFS.write(this.path, JSON.stringify({ msgs: this.msgs.slice(-200) })); } catch (e) {} }
  // notes from tools go above the answer they belong to
  note(text, warn) { const m = { role: 'note', text, warn: !!warn }, at = this.busy ? this.msgs.indexOf(this.busy.reply) : -1; if (at >= 0) this.msgs.splice(at, 0, m); else this.msgs.push(m); this.scroll = 0; this.save(); this.win && this.win.invalidate(); }
  close() { if (this.busy) this.busy.ctl.abort(); }
  // the conversation as the agent sees it: user and assistant turns only, merged, ending on the person
  history() {
    const out = [];
    for (const m of this.msgs.slice(-40)) {
      if (m.role !== 'user' && m.role !== 'assistant') continue;
      if (!m.text) continue;
      if (out.length && out[out.length - 1].role === m.role) out[out.length - 1].content += '\n\n' + m.text;
      else out.push({ role: m.role, content: m.text });
    }
    while (out.length && out[0].role !== 'user') out.shift();
    return out;
  }
  command(line) {
    const [c, ...rest] = line.slice(1).trim().split(/\s+/), arg = rest.join(' ');
    if (c === 'help') return this.note('/agent lists agents. /agent <name> picks one. /key <key> sets the key for this agent, kept in this browser only. /key off forgets it. /clear empties the chat. edit /sys/agents.conf to add agents.');
    if (c === 'clear') { this.msgs = []; this.save(); return this.note('chat cleared.'); }
    if (c === 'agent') {
      if (!arg) return this.note(AGENTS.list().map(a => (a.name === AGENTS.current().name ? '* ' : '  ') + a.name + ' (' + a.kind + (a.url ? ' ' + a.url : '') + ')').join('\n'));
      const a = AGENTS.pick(arg); return this.note(a ? 'now talking to ' + a.name + '.' : 'no agent called ' + arg + '. see /sys/agents.conf', !a);
    }
    if (c === 'key') {
      const a = AGENTS.current();
      if (a.kind === 'claude') return this.note('the claude agent needs no key.');
      if (!arg || arg === 'off') { AGENTS.setKey(a.name, ''); return this.note('key for ' + a.name + ' forgotten.'); }
      const kept = AGENTS.setKey(a.name, arg); return this.note('key for ' + a.name + ' set' + (kept ? ', kept in this browser.' : ' for this session only, since this page cannot store it.'));
    }
    return this.note('no command /' + c + '. /help lists them.', true);
  }
  async send() {
    const text = this.ed.value.trim(); if (!text || this.busy) return;
    this.ed.setValue(''); this.ed.s = this.ed.e = 0; this.ed.inval();
    if (text.startsWith('/')) return this.command(text);
    const agent = AGENTS.current();
    this.msgs.push({ role: 'user', text }); this.scroll = 0;
    const reply = { role: 'assistant', text: '', agent: agent.name }; this.msgs.push(reply);
    const ctl = new AbortController(); this.busy = { ctl, reply, t0: performance.now() }; this.win.invalidate();
    K.cmd = 'ASK ' + agent.name.toUpperCase();
    try {
      if (agent.kind === 'claude') await this.askClaude(reply, ctl);
      else await this.askOpenAI(agent, reply, ctl);
      if (!reply.text.trim()) reply.text = '(no answer)';
    } catch (e) {
      if (!reply.text) this.msgs.splice(this.msgs.indexOf(reply), 1);
      if (ctl.signal.aborted) this.note('stopped.');
      else this.note(this.explain(agent, e), true);
    } finally {
      this.busy = null; this.save(); this.win.invalidate();
    }
  }
  explain(agent, e) {
    const code = e && e.code, msg = (e && e.message) || String(e);
    if (agent.kind === 'claude') {
      if (code === 'not_granted') return 'Claude is not allowed on this page right now. /agent picks another.';
      if (code === 'rate_limited') return 'Claude is busy for the moment. try again in a minute.';
      return 'Claude did not answer: ' + msg;
    }
    if (/fetch|network|load failed|cors/i.test(msg) || e instanceof TypeError) return `could not reach ${agent.url}. inside the claude.ai page, outside addresses are usually blocked, so this works from a hosted copy. a local server also has to allow this page's address (CORS).`;
    return agent.name + ': ' + msg;
  }
  async askClaude(reply, ctl) {
    const sample = await Promise.race([AGENTS.sample(), new Promise(r => setTimeout(() => r(null), 3000))]);
    if (!sample) { const err = new Error('the claude agent only works inside the claude.ai page. /agent picks another.'); throw err; }
    const msgs = this.history();
    msgs[0] = { role: 'user', content: '[About you: ' + AGENTS.brief() + ']\n\n' + msgs[0].content };
    const r = await sample(msgs, { signal: ctl.signal, cache: false, tools: AGENTS.tools(this), onText: ({ text }) => { reply.text = text; this.win.invalidate(); } });
    reply.text = (r && r.text) || reply.text;
    if (r && r.truncated) reply.text += ' ...';
  }
  async askOpenAI(agent, reply, ctl) {
    const headers = { 'content-type': 'application/json' }, key = AGENTS.key(agent.name);
    if (key) headers.authorization = 'Bearer ' + key;
    const body = { model: agent.model || 'default', stream: true, messages: [{ role: 'system', content: AGENTS.brief().replace('Use the tools to look at files before you talk about them. You may write files only under /home; say which files you changed. ', '') }, ...this.history()] };
    const res = await fetch(agent.url + '/chat/completions', { method: 'POST', headers, body: JSON.stringify(body), signal: ctl.signal });
    if (!res.ok) { let t = ''; try { t = (await res.text()).slice(0, 200); } catch (e) {} throw new Error('the server said ' + res.status + (res.status === 401 ? '. it may need a key: /key <key>' : '') + (t ? ': ' + t : '')); }
    const type = res.headers.get('content-type') || '';
    if (!res.body || !/event-stream/.test(type)) { const d = await res.json(); reply.text = d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content || ''; return; }
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue; const data = line.slice(5).trim(); if (data === '[DONE]') return;
        try { const d = JSON.parse(data); const delta = d.choices && d.choices[0] && d.choices[0].delta && d.choices[0].delta.content; if (delta) { reply.text += delta; this.win.invalidate(); } } catch (e) {}
      }
    }
  }
  // chat text wrapped to the window, newest at the bottom
  lines(cols) {
    const out = [], wrap = (t, ind, c) => {
      for (const para of String(t).replace(/\*\*/g, '').replace(/\r/g, '').split('\n')) {
        let s = para; if (!s) { out.push({ t: '', c }); continue; }
        while (s.length > cols - ind) { let cut = s.lastIndexOf(' ', cols - ind); if (cut <= 0) cut = cols - ind; out.push({ t: ' '.repeat(ind) + s.slice(0, cut), c }); s = s.slice(cut).replace(/^ /, ''); }
        out.push({ t: ' '.repeat(ind) + s, c });
      }
    };
    for (const m of this.msgs) {
      if (m.role === 'note') { wrap('- ' + m.text, 0, m.warn ? PAL.amber : PAL.dim); out.push({ t: '', c: PAL.dim }); continue; }
      out.push({ t: m.role === 'user' ? 'YOU' : (m.agent || 'AGENT').toUpperCase(), c: m.role === 'user' ? PAL.dim : PAL.data });
      wrap(m.text || (this.busy && this.busy.reply === m ? 'thinking' + '.'.repeat(1 + Math.floor((performance.now() - this.busy.t0) / 400) % 3) : ''), 1, m.role === 'user' ? PAL.mid : PAL.fg);
      out.push({ t: '', c: PAL.dim });
    }
    return out;
  }
  draw(g, w, h) {
    this.hits = [];
    const cur = AGENTS.current();
    let x = 2;
    const lab = cur.name.toUpperCase() + ' v';
    const bx = x; x += btn(this, g, lab, x, 2, () => this.pickMenu(bx)) + 3;
    if (this.busy) x += btn(this, g, 'STOP', x, 2, () => this.busy && this.busy.ctl.abort(), { warn: true }) + 3;
    else if (w > 220) x += btn(this, g, 'CLEAR', x, 2, () => this.command('/clear')) + 3;
    const inRows = w < 300 ? 2 : 3, inH = inRows * CH + 4, sendW = 'SEND'.length * CW + 8;
    const top = CH + 7, bottom = h - inH - 3, rows = Math.max(1, Math.floor((bottom - top) / CH)), cols = Math.max(10, Math.floor((w - 8) / CW));
    const L = this.lines(cols); this.maxScroll = Math.max(0, L.length - rows); this.scroll = clamp(this.scroll, 0, this.maxScroll);
    const start = Math.max(0, L.length - rows - this.scroll);
    for (let i = 0; i < rows && start + i < L.length; i++) g.text(L[start + i].t, 4, top + i * CH, L[start + i].c);
    if (this.scroll) g.text('MORE BELOW', w - 10 * CW - 4, bottom - CH, PAL.dim);
    g.hline(2, bottom + 1, w - 4, PAL.deep);
    this.ed.setRect(4, bottom + 4, w - sendW - 12, inRows * CH);
    g.frame(2, bottom + 3, w - sendW - 8, inH - 2, this.ed.focused ? PAL.mid : PAL.deep);
    this.ed.render(g);
    if (!this.ed.value && !this.ed.focused) g.text('type to ' + cur.name + '...', 6, bottom + 5, PAL.deep);
    btn(this, g, 'SEND', w - sendW - 3, bottom + 4, () => this.send(), { disabled: !!this.busy });
  }
  pickMenu(bx) {
    const items = AGENTS.list().map(a => ({ label: (a.name === AGENTS.current().name ? '* ' : '  ') + a.name.toUpperCase(), fn: () => { AGENTS.pick(a.name); this.note('now talking to ' + a.name + '.'); } }));
    items.push({ sep: true }, { label: 'EDIT AGENTS.CONF', fn: () => WM.open('notes', { path: '/sys/agents.conf' }) });
    WM.openMenu(this.win.x + bx, this.win.y + 30, items, 'AGENT');
  }
  event(e) {
    if (hitBtn(this, e)) return true;
    if (this.ed.inside(e.x, e.y) || this.ed.dragging) return this.ed.pointer(e.type, e.x, e.y, e);
    if (e.type === 'wheel') { this.scroll = clamp(this.scroll - e.dy * 3, 0, this.maxScroll || 0); this.win.invalidate(); return true; }
    if (e.type === 'down') { this.drag = { y: e.y, s: this.scroll }; return true; }
    if (e.type === 'drag' && this.drag) { this.scroll = clamp(this.drag.s + Math.round((e.y - this.drag.y) / CH), 0, this.maxScroll || 0); this.win.invalidate(); return true; }
    if (e.type === 'up' || e.type === 'cancel') { const tap = this.drag && this.drag.s === this.scroll; this.drag = null; if (tap) this.ed.focus(); return true; }
    if (e.type === 'key') { this.ed.focus(); if (e.key.length === 1 && !e.ctrl) Input.insertText(e.key); return true; }
    return false;
  }
  menu() {
    return [
      ...AGENTS.list().map(a => ({ label: (a.name === AGENTS.current().name ? 'TALKING TO ' : 'SWITCH TO ') + a.name.toUpperCase(), fn: () => { AGENTS.pick(a.name); this.note('now talking to ' + a.name + '.'); } })),
      { sep: true },
      { label: 'EDIT AGENTS.CONF', fn: () => WM.open('notes', { path: '/sys/agents.conf' }) },
      { label: 'CLEAR CHAT', warn: true, fn: () => this.command('/clear') },
    ];
  }
}
APPS.agent = { create: () => new Agent(), budget: 3, single: true };
