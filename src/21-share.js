// ---- share a sketch, pattern or step grid as a link ----
// The file goes in the link itself, packed with deflate and written as base64url after #navi=,
// so nothing is uploaded anywhere. Opening the link boots the OS and opens a copy of the file.
// Inside the claude.ai frame the page has no address of its own to share, so you get a code
// that `share open <code>` in WIRED turns back into the file. A hosted copy gives full links.
const SHARE = {
  prefix: '#navi=',
  kinds: { '.js': 'w', '.str': 's', '.txt': 't' },
  b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  unb64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; },
  async pipe(bytes, Stream, mode) {
    const r = new Response(bytes).body.pipeThrough(new Stream(mode));
    return new Uint8Array(await new Response(r).arrayBuffer());
  },
  // z = deflate-raw, b = plain bytes (for browsers without CompressionStream)
  async encode(obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof globalThis.CompressionStream === 'function') { try { return 'z' + this.b64(await this.pipe(raw, CompressionStream, 'deflate-raw')); } catch (e) {} }
    return 'b' + this.b64(raw);
  },
  async decode(code) {
    code = String(code || '').trim();
    const at = code.indexOf('navi=');
    if (at >= 0) code = code.slice(at + 5);
    code = code.replace(/[^A-Za-z0-9_-]/g, '');
    const kind = code[0];
    if (kind !== 'z' && kind !== 'b') throw new Error('that is not a share code');
    if (kind === 'z' && typeof globalThis.DecompressionStream !== 'function') throw new Error('this browser cannot unpack shared links');
    let d;
    try {
      const body = this.unb64(code.slice(1));
      const raw = kind === 'z' ? await this.pipe(body, DecompressionStream, 'deflate-raw') : body;
      d = JSON.parse(new TextDecoder().decode(raw));
    } catch (e) { throw new Error('the share code is damaged or cut short'); }
    if (!d || typeof d.t !== 'string' || typeof d.n !== 'string') throw new Error('the share code is damaged');
    return d;
  },
  // where links point: a hosted copy shares its own address; inside a frame there is none to share
  base() {
    const set = (K.settings.shareBase || '').trim();
    if (set) return set.replace(/#.*$/, '');
    try { if (globalThis.top === globalThis.self && /^https?:$/.test(location.protocol)) return location.href.replace(/#.*$/, ''); } catch (e) {}
    return '';
  },
  ext(p) { const m = p.match(/\.[a-z]+$/); return m ? m[0] : ''; },
  async make(path) {
    const s = VFS.stat(path); if (!s || s.dir) throw new Error('nothing to share at ' + path);
    if (DISK.binary(s)) throw new Error('only text files can go in a link');
    const k = this.kinds[this.ext(path)] || 't';
    const code = await this.encode({ v: 1, k, n: VFS.base(path), t: s.data });
    const base = this.base();
    return { code, link: base ? base + this.prefix + code : '', size: code.length };
  },
  async copy(text) { try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; } },
  // the SHARE menu items: copy the link (or code), and keep a copy on the disk in case the clipboard says no
  async share(path) {
    let r; try { r = await this.make(path); } catch (e) { K.notify('share', e.message, 'warn'); return null; }
    const text = r.link || r.code;
    if (!VFS.exists('/home/shared')) VFS.mkdir('/home/shared');
    const note = VFS.uniq('/home/shared', VFS.base(path).replace(/\.[a-z]+$/, '') + '-link', '.txt');
    VFS.write(note, (r.link ? 'link to ' : 'share code for ') + VFS.base(path) + '\n\n' + text + '\n\n' + (r.link ? 'opening the link starts ' + OS_NAME + ' with a copy of the file.\n' : 'this copy has no web address to put in a link. paste the code into WIRED as:\nshare open <code>\nor add it after #navi= on a hosted copy\'s address.\n'));
    const ok = await this.copy(text);
    const long = r.size > 6000 ? ' it is long, so some apps may cut it.' : '';
    K.notify('share', (ok ? (r.link ? 'link copied.' : 'share code copied.') : 'the clipboard said no, so the ' + (r.link ? 'link' : 'code') + ' is in ' + note + '.') + long);
    K.log('share', VFS.base(path) + ' -> ' + note + ' (' + r.size + ' chars)');
    return { ...r, note, copied: ok };
  },
  // a shared file always opens as a new copy under /home/shared, never over one of yours
  async open(code) {
    const d = await this.decode(code);
    const name = d.n.replace(/[^\w.\- ]+/g, '').slice(0, 40) || 'shared.txt';
    const ext = this.ext(name) || ({ w: '.js', s: '.str' }[d.k] || '.txt');
    if (!VFS.exists('/home/shared')) VFS.mkdir('/home/shared');
    const p = VFS.uniq('/home/shared', name.replace(/\.[a-z]+$/, ''), ext);
    VFS.write(p, d.t);
    K.log('share', 'opened shared ' + name + ' as ' + p); K.notify('share', 'opened a shared ' + name + ' as ' + p);
    try { openPath(p); } catch (e) {}
    return p;
  },
  async fromHash() {
    let h = ''; try { h = location.hash || ''; } catch (e) { return null; }
    if (!h.startsWith(this.prefix)) return null;
    try { history.replaceState(null, '', location.href.replace(/#.*$/, '')); } catch (e) {}
    try { return await this.open(h.slice(this.prefix.length)); } catch (e) { K.notify('share', 'that link did not open: ' + e.message, 'warn'); return null; }
  },
};

// ---- install as an app ----
// claude.ai offers to install a page as a desktop app through its desktop capability.
// A hosted copy (see dist/app) installs as a web app from the browser's own menu instead.
const INSTALL = {
  p: null,
  ns() {
    if (!this.p) this.p = (globalThis.claude && typeof globalThis.claude.use === 'function') ? Promise.resolve(globalThis.claude.use('desktop')).catch(() => null) : Promise.resolve(null);
    return this.p;
  },
  async state() {
    const d = await Promise.race([this.ns(), new Promise(r => setTimeout(() => r(null), 2500))]);
    if (d && d.install && typeof d.install.state === 'function') { try { return { how: 'claude', state: await d.install.state(), d }; } catch (e) { return { how: 'none', state: 'unavailable' }; } }
    if (this.prompt) return { how: 'pwa', state: 'available' };
    try { if (globalThis.matchMedia && matchMedia('(display-mode: standalone)').matches) return { how: 'pwa', state: 'installed' }; } catch (e) {}
    return { how: 'none', state: 'unavailable' };
  },
  async run() {
    const s = await this.state();
    if (s.how === 'claude') {
      if (s.state === 'installed') { if (s.d.install.open) { try { await s.d.install.open(); return 'opened'; } catch (e) {} } K.notify('install', OS_NAME + ' is already installed as an app'); return 'installed'; }
      if (s.state === 'available') { try { await s.d.install.request(); K.notify('install', 'install asked for. follow the prompt to finish'); return 'requested'; } catch (e) { K.notify('install', 'install did not go through: ' + (e && e.message || e), 'warn'); return 'failed'; } }
    }
    if (s.how === 'pwa') {
      if (s.state === 'installed') { K.notify('install', 'you are already in the installed app'); return 'installed'; }
      try { this.prompt.prompt(); const c = await this.prompt.userChoice; this.prompt = null; return c && c.outcome || 'asked'; } catch (e) { return 'failed'; }
    }
    K.notify('install', 'this copy cannot install itself here. a hosted copy installs from the browser menu, or the claude desktop app can install it', 'warn');
    return 'unavailable';
  },
};
try { globalThis.addEventListener && globalThis.addEventListener('beforeinstallprompt', e => { e.preventDefault(); INSTALL.prompt = e; }); } catch (e) {}
// the hosted copy registers its service worker so it works offline once installed
try { if (globalThis.NAVI_PWA && navigator.serviceWorker) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
