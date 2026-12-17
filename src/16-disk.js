// ---- disk backup: the whole disk as one JSON file, out and back in; real files dropped on the screen ----
const DISK_FORMAT = 'nyarcis-disk', DISK_OLD_FORMAT = 'cybex-navi-disk';
const DROP_MAX = 20 * 1024 * 1024; // per dropped file
const AUDIO_EXT = /\.(wav|mp3|ogg|oga|flac|m4a|aac|opus|webm|aif|aiff)$/i;
const TEXT_EXT = /\.(txt|md|js|mjs|json|str|conf|csv|log|html|css|glsl|frag|vert)$/i;

const DISK = {
  binary(f) { return !!(f && !f.dir && typeof f.data === 'string' && f.data.startsWith('data:')); },
  audio(f) { return this.binary(f) && (f.data.startsWith('data:audio') || AUDIO_EXT.test(f.path)); },
  mime(f) { return this.binary(f) ? f.data.slice(5, f.data.indexOf(';')) || 'binary' : 'text'; },
  rawBytes(f) { if (!this.binary(f)) return f.data.length; const i = f.data.indexOf(','); return Math.floor((f.data.length - i - 1) * 3 / 4); },

  snapshot() {
    const files = [...VFS.files.values()].sort((a, b) => a.path.localeCompare(b.path)).map(f => ({ path: f.path, dir: !!f.dir, data: f.dir ? '' : f.data, mtime: f.mtime, ctime: f.ctime }));
    return { format: DISK_FORMAT, version: 1, os: OS_NAME + ' ' + OS_VERSION, at: new Date().toISOString(), files };
  },
  fileName() { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${OS_NAME.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-disk-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}.json`; },
  // the claude.ai frame saves files through its downloads capability; anywhere else a plain link works
  dlP: null,
  downloads() {
    if (!this.dlP) this.dlP = (globalThis.claude && typeof globalThis.claude.use === 'function') ? Promise.resolve(globalThis.claude.use('downloads')).catch(() => null) : Promise.resolve(null);
    return this.dlP;
  },
  async export() {
    const text = JSON.stringify(this.snapshot()), name = this.fileName();
    try {
      const ns = await Promise.race([this.downloads(), new Promise(r => setTimeout(() => r(undefined), 2500))]);
      if (ns) {
        try {
          await ns.save({ filename: name, data: text });
          K.log('disk', `export ${name} (${fmtBytes(text.length)})`); K.notify('disk', `saved ${name}, ${fmtBytes(text.length)}`);
          return { name, size: text.length, via: 'claude' };
        } catch (e) {
          const c = e && e.code;
          if (c === 'declined') { K.notify('disk', 'export cancelled'); return null; }
          if (c === 'rate_limited') { K.notify('disk', 'a save is already waiting for an answer. try again in a moment', 'warn'); return null; }
          K.notify('disk', `this page can't save files here (${c || 'error'}). COPY DISK puts it on the clipboard instead`, 'warn'); return null;
        }
      }
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = name; a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      K.log('disk', `export ${name} (${fmtBytes(text.length)})`);
      K.notify('disk', `saved ${name}, ${fmtBytes(text.length)}. if nothing downloaded, try COPY DISK`);
      return { name, size: text.length, via: 'link' };
    } catch (e) { K.notify('disk', 'export failed: ' + e.message, 'warn'); return null; }
  },
  async copy() {
    const text = JSON.stringify(this.snapshot());
    try { await navigator.clipboard.writeText(text); K.notify('disk', `the disk is on the clipboard, ${fmtBytes(text.length)}. paste it into a .json file to keep it`); return true; }
    catch (e) { K.notify('disk', 'the clipboard is blocked here: ' + (e.message || e), 'warn'); return false; }
  },

  parse(text) {
    let d; try { d = JSON.parse(text); } catch (e) { throw new Error('not a disk file (bad JSON)'); }
    if (!d || (d.format !== DISK_FORMAT && d.format !== DISK_OLD_FORMAT) || !Array.isArray(d.files)) throw new Error('not a ' + OS_NAME + ' disk file');
    const files = [];
    for (const f of d.files) {
      if (!f || typeof f.path !== 'string' || !f.path.startsWith('/') || f.path.includes('/../') || f.path.endsWith('/..') || f.path === '/') continue;
      files.push({ path: f.path.replace(/\/+/g, '/').replace(/\/$/, ''), dir: !!f.dir, data: f.dir ? '' : String(f.data ?? ''), mtime: +f.mtime || Date.now(), ctime: +f.ctime || +f.mtime || Date.now() });
    }
    return { files, os: d.os || '?', at: d.at || '' };
  },
  // mode: 'replace' wipes the disk first and reboots; 'merge' writes over what is there
  async load(text, mode = 'merge') {
    const d = this.parse(text);
    if (mode === 'replace') { for (const p of [...VFS.files.keys()]) { VFS.files.delete(p); VFS.dirty.add(p); } }
    for (const f of d.files.filter(f => f.dir)) { if (!VFS.isDir(f.path)) { if (VFS.files.has(f.path)) continue; VFS.files.set(f.path, f); VFS.dirty.add(f.path); } }
    let n = 0;
    for (const f of d.files.filter(f => !f.dir)) {
      if (VFS.isDir(f.path)) continue;
      VFS.mkdir(VFS.parent(f.path)); VFS.files.set(f.path, f); VFS.dirty.add(f.path); n++;
    }
    K.log('disk', `import ${mode}: ${n} files from ${d.os} ${d.at}`);
    while (VFS.syncing) await new Promise(r => setTimeout(r, 20));
    await VFS.sync();
    if (mode === 'replace') { K.notify('disk', `disk replaced with ${n} files. rebooting`); setTimeout(() => BOOT.reboot({ asIs: true }), 600); }
    else { K.notify('disk', `merged ${n} files into the disk`); SHELL.loadIcons && SHELL.loadIcons(); }
    return n;
  },
  ask(text, at) {
    let d; try { d = this.parse(text); } catch (e) { K.notify('disk', e.message, 'warn'); return; }
    const n = d.files.filter(f => !f.dir).length;
    const x = at ? at.x : WM.W / 2 - 80, y = at ? at.y : WM.H / 3;
    WM.openMenu(x, y, [
      { label: `MERGE ${n} FILES IN`, fn: () => this.load(text, 'merge') },
      { label: 'REPLACE THE DISK', warn: true, fn: () => this.load(text, 'replace') },
      { label: 'CANCEL', fn: () => {} },
    ], 'IMPORT ' + (d.at ? d.at.slice(0, 10) : 'DISK'));
  },
  pick() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json'; inp.style.display = 'none';
    inp.onchange = async () => { const f = inp.files && inp.files[0]; inp.remove(); if (!f) return; try { this.ask(await f.text()); } catch (e) { K.notify('disk', 'could not read ' + f.name, 'warn'); } };
    document.body.appendChild(inp); inp.click();
  },

  // ---- real files dropped on the screen ----
  home(name, type) {
    if (/^audio\//.test(type) || AUDIO_EXT.test(name)) return '/home/samples';
    if (/\.(js|mjs)$/i.test(name)) return '/home/sketches';
    if (/\.str$/i.test(name)) return '/home/patterns';
    if (/^image\//.test(type) || IMG_EXT.test(name)) return '/home/pictures';
    return /^text\//.test(type) || TEXT_EXT.test(name) ? '/home/notes' : '/home/files';
  },
  isText(name, type) { return /^text\//.test(type) || type === 'application/json' || type === 'application/javascript' || TEXT_EXT.test(name); },
  safeName(n) { return (n || 'file').replace(/[\/\\]/g, '_').replace(/^\.+/, '').slice(0, 80) || 'file'; },
  readAs(file, how) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error || new Error('read failed')); how === 'text' ? r.readAsText(file) : r.readAsDataURL(file); });
  },
  async drop(list, x, y) {
    const files = [...(list || [])]; if (!files.length) return [];
    const hit = WM.winAt(x, y)[0], into = hit && hit.name === 'files' && hit.app.dir;
    const out = [];
    for (const f of files) {
      const name = this.safeName(f.name), type = f.type || '';
      if (f.size > DROP_MAX) { K.notify('disk', `${name} is ${fmtBytes(f.size)}, over the ${fmtBytes(DROP_MAX)} limit for one file`, 'warn'); continue; }
      try {
        if (/\.json$/i.test(name) && files.length === 1) {
          const text = await this.readAs(f, 'text');
          if (text.includes('"' + DISK_FORMAT + '"') || text.includes('"' + DISK_OLD_FORMAT + '"')) { this.ask(text, { x, y }); return out; }
        }
        const data = await this.readAs(f, this.isText(name, type) ? 'text' : 'url');
        const dir = into || this.home(name, type);
        const dot = name.lastIndexOf('.');
        const p = VFS.exists(dir + '/' + name) ? VFS.uniq(dir, dot > 0 ? name.slice(0, dot) : name, dot > 0 ? name.slice(dot) : '') : dir + '/' + name;
        VFS.write(p, data); out.push(p);
        K.log('disk', `dropped ${p} (${fmtBytes(f.size)})`);
      } catch (e) { K.notify('disk', `could not read ${name}: ${e.message || e}`, 'warn'); }
    }
    if (out.length) {
      VFS.sync();
      const snd = out.filter(p => AUDIO_EXT.test(p));
      K.notify('disk', out.length === 1 ? 'added ' + out[0] : `added ${out.length} files to ${[...new Set(out.map(p => VFS.parent(p)))].join(', ')}`);
      if (snd.length) K.notify('strudel', `use it in STRUDEL as s("${SAMPLES.nameOf(snd[0])}")`);
      if (!into && out.length === 1 && !snd.length) { try { openPath(out[0]); } catch (e) {} }
    }
    return out;
  },
  install(cv) {
    setTimeout(() => this.downloads(), 0);
    const over = e => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
    cv.addEventListener('dragenter', over); cv.addEventListener('dragover', over);
    cv.addEventListener('drop', e => {
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      if (BOOT.phase !== 'up') return;
      if (SAVER.on) SAVER.stop();
      const p = CRT.toLogical(e.clientX, e.clientY);
      this.drop(e.dataTransfer.files, p.x, p.y);
    });
  },
};
