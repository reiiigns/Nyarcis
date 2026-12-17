// ---- virtual filesystem, persisted to IndexedDB ----
const SEED = {
  '/home/README.txt':
`${OS_NAME} ${OS_VERSION}

Everything on this screen is drawn by the system into one canvas.
Files live on a disk kept in this browser (IndexedDB) and survive reboot.

F1 FILES   F2 CODE   F3 WIRED   F4 NOTES   F5 MEMORY   F6 DISPLAY
F8 STRUDEL   F9 KEYS

SUPER is ALT (Option on a Mac) unless you change it in KEYS.
SUPER+/ shows every shortcut. Hold SUPER for a short hint.
SUPER+1 to 4 switches workspace. SUPER+B turns the desktop eye off.
SUPER+\` drops a terminal down. Keys are yours to change in /sys/keys.conf.

Drop files from your computer onto the screen to keep them here.
EXPORT in FILES saves the whole disk as one file.

STEPS is a 16 step drum grid that plays through STRUDEL.
VIEW shows pictures from /home/pictures. "snap" in WIRED saves the screen.
AGENT is a chat with an AI agent that can read your files and, when
you ask, write under /home. Which agent is set in /sys/agents.conf.
SHARE AS LINK, in the menu of a sketch or pattern, packs it into a link.

Mouse: click to focus, double click to open, right click for a menu,
drag a title to move, drag the corner to resize, double click a title
to maximise. Touch: long press for the menu, and MORE in the bottom strip has the rest.

In WIRED, type help.`,
  '/home/notes/first.txt':
`first note.
type here and it saves itself.
reboot (F10 or "reboot" in WIRED) and it will still be here.`,
  '/home/sketches/terrain.js':
`// WAVEFORM DISPLAY / VOICE 1
// draw(ctx, t) runs every frame and reloads as you type.
// If you break it, the last good version keeps running.
// P is the palette: P.bg P.fg P.data P.dim P.amber

const ROWS = 26, COLS = 40, SPEED = 2.2;

function height(c, z) {
  return Math.sin(c * 0.33 + z * 0.21) * 0.7
       + Math.sin(c * 0.09 - z * 0.13) * 1.1
       + Math.sin(z * 0.47) * 0.25;
}

function draw(ctx, t) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const horizon = h * 0.18;
  ctx.fillStyle = P.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.lineWidth = 1;
  for (let r = 0; r < ROWS; r++) {
    const depth = 1 + (ROWS - 1 - r) * 0.22;
    const z = r - t * SPEED;
    const base = horizon + (h * 1.1 - horizon) / depth;
    ctx.beginPath();
    for (let c = 0; c <= COLS; c++) {
      const x = w / 2 + (c - COLS / 2) * (w / COLS) * 1.6 / depth;
      const y = base - height(c, z) * h * 0.09 / depth;
      if (c === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = r === ROWS - 1 ? P.fg : P.data;
    ctx.globalAlpha = 0.35 + 0.65 * (r / ROWS);
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
`,
  '/home/sketches/scope.js':
`// LISSAJOUS / VOICE 2
// a two-channel scope. change A and B.

const A = 3, B = 4;

function draw(ctx, t) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = P.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = P.dim;
  for (let x = 0; x < w; x += 16) ctx.fillRect(x, h / 2, 1, 1);
  for (let y = 0; y < h; y += 16) ctx.fillRect(w / 2, y, 1, 1);
  ctx.strokeStyle = P.data;
  ctx.beginPath();
  for (let i = 0; i <= 600; i++) {
    const s = i / 600 * Math.PI * 2;
    const x = w / 2 + Math.sin(A * s + t * 0.7) * w * 0.42;
    const y = h / 2 + Math.sin(B * s) * h * 0.42;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
}
`,
};
const VFS_DB = 'nyarcis', VFS_OLD_DB = 'cybex-navi';
const VFS = {
  extra: {}, // files added in later versions: written once per disk, never again if deleted
  files: new Map(), dirty: new Set(), backend: 'mem', db: null, lastSync: 0, syncing: false, error: null,
  norm(p, cwd = '/home') {
    if (!p) return cwd;
    if (p === '~') p = '/home'; else if (p.startsWith('~/')) p = '/home' + p.slice(1);
    const parts = (p.startsWith('/') ? p : cwd + '/' + p).split('/');
    const out = [];
    for (const s of parts) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); }
    return '/' + out.join('/');
  },
  parent(p) { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); },
  base(p) { return p.slice(p.lastIndexOf('/') + 1); },
  stat(p) { return p === '/' ? { path: '/', dir: true, data: '', mtime: 0, ctime: 0 } : this.files.get(p) || null; },
  exists(p) { return !!this.stat(p); },
  isDir(p) { const s = this.stat(p); return !!(s && s.dir); },
  read(p) { const s = this.files.get(p); if (!s) throw new Error('no such file: ' + p); if (s.dir) throw new Error('is a directory: ' + p); return s.data; },
  mkdir(p) {
    if (p === '/' || this.isDir(p)) return;
    if (this.files.has(p)) throw new Error('file exists: ' + p);
    this.mkdir(this.parent(p));
    const now = Date.now(); this.files.set(p, { path: p, dir: true, data: '', mtime: now, ctime: now }); this.dirty.add(p);
  },
  write(p, data) {
    const s = this.files.get(p);
    if (s && s.dir) throw new Error('is a directory: ' + p);
    this.mkdir(this.parent(p));
    const now = Date.now();
    if (s && s.data === data) return;
    this.files.set(p, { path: p, dir: false, data: String(data), mtime: now, ctime: s ? s.ctime : now });
    this.dirty.add(p);
  },
  rm(p, recursive = false) {
    if (p === '/' ) throw new Error('refusing to remove /');
    const s = this.files.get(p); if (!s) throw new Error('no such file: ' + p);
    const kids = this.list(p);
    if (s.dir && kids.length && !recursive) throw new Error('directory not empty: ' + p);
    for (const k of kids) this.rm(k.path, true);
    this.files.delete(p); this.dirty.add(p);
  },
  move(a, b) {
    const s = this.files.get(a); if (!s) throw new Error('no such file: ' + a);
    if (this.isDir(b)) b = b + '/' + this.base(a);
    if (this.files.has(b)) throw new Error('already exists: ' + b);
    if (b.startsWith(a + '/')) throw new Error('cannot move into itself');
    const moves = [...this.files.keys()].filter(k => k === a || k.startsWith(a + '/'));
    this.mkdir(this.parent(b));
    for (const k of moves) { const f = this.files.get(k); const nk = b + k.slice(a.length); this.files.delete(k); this.dirty.add(k); this.files.set(nk, { ...f, path: nk, mtime: Date.now() }); this.dirty.add(nk); }
    return b;
  },
  list(dir) {
    const pre = dir === '/' ? '/' : dir + '/';
    const out = [];
    for (const f of this.files.values()) if (f.path.startsWith(pre) && f.path.length > pre.length && !f.path.slice(pre.length).includes('/')) out.push(f);
    return out.sort((a, b) => (b.dir - a.dir) || a.path.localeCompare(b.path));
  },
  bytes() { let n = 0; for (const f of this.files.values()) n += f.path.length + (f.data ? f.data.length : 0) + 24; return n; },
  count() { return this.files.size; },
  uniq(dir, stem, ext) { let i = 1, p; do { p = dir + '/' + stem + (i > 1 ? i : '') + ext; i++; } while (this.files.has(p)); return p; },

  async mount() {
    this.files = new Map(); this.dirty = new Set(); this.error = null; this.carried = 0;
    let records = null;
    try {
      if (!globalThis.indexedDB) throw new Error('indexedDB missing');
      const open = name => new Promise((res, rej) => {
        const r = indexedDB.open(name, 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('fs', { keyPath: 'path' }); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error || new Error('open failed'));
        setTimeout(() => rej(new Error('indexedDB timeout')), 4000);
      });
      const all = db => new Promise((res, rej) => {
        const q = db.transaction('fs', 'readonly').objectStore('fs').getAll();
        q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
      });
      this.db = await open(VFS_DB);
      records = await all(this.db);
      this.backend = 'idb';
      // the OS was called CYBEX NAVI before; carry that disk over once, the first time
      if (!records.length) {
        try {
          const names = indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : [VFS_OLD_DB];
          if (names.includes(VFS_OLD_DB)) { const old = await open(VFS_OLD_DB); records = await all(old); old.close(); this.carried = records.length; }
        } catch (e) { records = []; }
      }
    } catch (e) {
      this.db = null; this.error = String(e.message || e);
      try { const raw = localStorage.getItem(VFS_DB + '-fs') || localStorage.getItem(VFS_OLD_DB + '-fs'); records = raw ? JSON.parse(raw) : []; this.backend = 'ls'; }
      catch (e2) { records = []; this.backend = 'mem'; }
    }
    for (const r of records) this.files.set(r.path, r);
    if (this.carried) for (const r of records) this.dirty.add(r.path);
    let seeded = false;
    if (!this.files.size) { for (const [p, d] of Object.entries(SEED)) this.write(p, d); this.mkdir('/apps'); this.mkdir('/var/log'); seeded = true; }
    seeded = this.seedExtra() || seeded;
    if (seeded || this.carried) await this.sync();
    return { seeded, n: this.files.size };
  },
  seedExtra() {
    let done = [];
    try { if (this.files.has('/sys/seeded.json')) done = JSON.parse(this.files.get('/sys/seeded.json').data); } catch (e) { done = []; }
    if (!Array.isArray(done)) done = [];
    let added = false;
    for (const [p, d] of Object.entries(this.extra)) {
      if (done.includes(p)) continue;
      if (!this.files.has(p)) this.write(p, typeof d === 'function' ? d() : d);
      done.push(p); added = true;
    }
    if (added) this.write('/sys/seeded.json', JSON.stringify(done));
    return added;
  },
  async sync() {
    if (this.syncing || !this.dirty.size) return 0;
    const paths = [...this.dirty]; this.dirty.clear(); this.syncing = true;
    try {
      if (this.backend === 'idb') {
        await new Promise((res, rej) => {
          const tx = this.db.transaction('fs', 'readwrite'); const st = tx.objectStore('fs');
          for (const p of paths) { const f = this.files.get(p); if (f) st.put(f); else st.delete(p); }
          tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('abort'));
        });
      } else if (this.backend === 'ls') {
        localStorage.setItem(VFS_DB + '-fs', JSON.stringify([...this.files.values()]));
      }
      this.lastSync = Date.now();
    } catch (e) { for (const p of paths) this.dirty.add(p); this.error = String(e.message || e); }
    finally { this.syncing = false; }
    return paths.length;
  },
};
