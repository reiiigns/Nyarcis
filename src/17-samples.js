// ---- your own Strudel samples: audio files in /home/samples become sounds ----
// /home/samples/kick.wav           -> s("kick")
// /home/samples/hats/a.wav, b.wav  -> s("hats"), s("hats:1") (sorted by name)
const SAMPLE_DIR = '/home/samples';
const SAMPLES = {
  sig: '', names: [], fetchPatched: false,
  nameOf(p) {
    const rel = p.slice(SAMPLE_DIR.length + 1), parts = rel.split('/');
    const raw = parts.length > 1 ? parts[0] : parts[0].replace(/\.[^.]+$/, '');
    return raw.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'sample';
  },
  scan() {
    const map = {};
    const walk = dir => { for (const f of VFS.list(dir)) { if (f.dir) walk(f.path); else if (DISK.audio(f)) (map[this.nameOf(f.path)] ||= []).push(f); } };
    if (VFS.isDir(SAMPLE_DIR)) walk(SAMPLE_DIR);
    for (const k of Object.keys(map)) map[k].sort((a, b) => a.path.localeCompare(b.path));
    return map;
  },
  url(f) { return 'navi:' + f.mtime + ':' + f.path; },
  // the engine fetches every sample by url; navi: urls are answered from the disk, so nothing leaves the page
  patchFetch() {
    if (this.fetchPatched || typeof globalThis.fetch !== 'function') return;
    const orig = globalThis.fetch.bind(globalThis);
    globalThis.fetch = (u, ...rest) => {
      const s = typeof u === 'string' ? u : u && u.url;
      if (typeof s === 'string' && s.startsWith('navi:')) {
        const path = decodeURIComponent(s.slice(s.indexOf(':', 5) + 1));
        const f = VFS.stat(path);
        if (!f || !DISK.binary(f)) return Promise.reject(new Error('no sample at ' + path));
        return Promise.resolve(new Response(this.bytes(f.data), { headers: { 'content-type': DISK.mime(f) } }));
      }
      return orig(u, ...rest);
    };
    this.fetchPatched = true;
  },
  bytes(dataUrl) {
    const i = dataUrl.indexOf(','), head = dataUrl.slice(0, i), body = dataUrl.slice(i + 1);
    if (!/;base64/i.test(head)) return new TextEncoder().encode(decodeURIComponent(body)).buffer;
    const bin = atob(body), out = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) out[j] = bin.charCodeAt(j);
    return out.buffer;
  },
  // called before each play; registers new or changed files with the engine
  async sync() {
    const S = SOUND.S; if (!S || typeof S.samples !== 'function') return this.names;
    this.patchFetch();
    const map = this.scan();
    const sig = Object.entries(map).map(([k, fs]) => k + '=' + fs.map(f => f.path + '@' + f.mtime).join(',')).join(';');
    if (sig === this.sig) return this.names;
    const urls = {}; for (const [k, fs] of Object.entries(map)) urls[k] = fs.map(f => this.url(f));
    try {
      if (Object.keys(urls).length) await S.samples(urls, '');
      this.sig = sig; this.names = Object.keys(urls).sort();
      if (this.names.length) K.log('strudel', 'samples: ' + this.names.map(n => n + (map[n].length > 1 ? ':0-' + (map[n].length - 1) : '')).join(' '));
    } catch (e) { K.log('strudel', 'samples failed: ' + (e.message || e), 'warn'); }
    return this.names;
  },
  // double click in FILES: play it once through the system sound, and say how to use it
  async preview(p) {
    const f = VFS.stat(p); if (!f || !DISK.audio(f)) return false;
    const inDir = p.startsWith(SAMPLE_DIR + '/');
    K.notify('strudel', inDir ? `in STRUDEL this is s("${this.nameOf(p)}")` : `move it into ${SAMPLE_DIR} to use it in STRUDEL`);
    try {
      SND.start && SND.start();
      const ac = SND.ac; if (!ac) return true;
      if (ac.state !== 'running') await ac.resume();
      const buf = await ac.decodeAudioData(this.bytes(f.data));
      const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination); src.start();
    } catch (e) { K.notify('strudel', 'could not play ' + VFS.base(p) + ': ' + (e.message || e), 'warn'); }
    return true;
  },
};
VFS.extra['/home/samples/README.txt'] = `your own sounds for STRUDEL.

drop audio files (wav, mp3, ogg, flac) anywhere on the screen.
they land here and play by file name:

  kick.wav            s("kick")
  hats/a.wav, b.wav   s("hats:0"), s("hats:1")

a folder of files becomes one sound with numbered variations,
sorted by name. "samples" in WIRED lists what you have.
they stay on this disk and go along in disk backups.
`;
