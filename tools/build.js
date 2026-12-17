// concatenates src/*.js into one script inside dist/index.html
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const files = fs.readdirSync(path.join(root, 'src')).filter(f => f.endsWith('.js')).sort();
let src = files.map(f => `// ==== ${f} ====\n` + fs.readFileSync(path.join(root, 'src', f), 'utf8')).join('\n');
src = `(() => {\n'use strict';\n${src}\nglobalThis.__NAVI = { K, VFS, WM, SHELL, BOOT, CRT, APPS, SKETCH, Input, KEYS, SOUND, AUDIO, OS_NAME, THEMES, PAL, SAVER, DAEMONS, DROP, CW, DISK, SAMPLES, openPath, TOUCHKEYS, TextEdit, PICS, SEQ, SHARE, INSTALL, AGENTS };\nif (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', main); else main();\n})();`;
const name = /const OS_NAME = '([^']+)'/.exec(src)[1];
let html = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8').replace('<title>NYARCIS</title>', `<title>${name}</title>`);
html = html.replace('/*__SOURCE__*/', () => src.replace(/<\/script/gi, '<\\/script'));
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'index.html'), html);
console.log('built', files.length, 'files,', (html.length / 1024).toFixed(1), 'KB');

// docs/ is the hosted copy (GitHub Pages serves it): the same page as an installable web app that
// works offline, plus the single file to download. Icons come from tools/icons.js.
const docs = path.join(root, 'docs'); fs.mkdirSync(docs, { recursive: true });
const ver = /OS_VERSION = '([^']+)'/.exec(src)[1];
const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
fs.writeFileSync(path.join(docs, slug + '.html'), html);
const app = html.replace('<meta name="theme-color" content="#000000">', `<meta name="theme-color" content="#000000">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<script>window.NAVI_PWA = true;</script>`);
fs.writeFileSync(path.join(docs, 'index.html'), app);
fs.writeFileSync(path.join(docs, 'manifest.webmanifest'), JSON.stringify({
  name, short_name: name, description: 'A phosphor CRT desktop in one canvas.', start_url: './', scope: './', display: 'fullscreen', orientation: 'any',
  background_color: '#000000', theme_color: '#000000',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
}, null, 2));
fs.writeFileSync(path.join(docs, 'sw.js'), `// keeps ${name} working offline. the page itself is fetched fresh when there is a network.
const CACHE = '${slug}-${ver}-' + ${JSON.stringify(String(html.length))};
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
const ENGINE = ${JSON.stringify(/STRUDEL_SRC = '([^']+)'/.exec(src)[1])};
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => caches.open(CACHE)).then(c => c.add(ENGINE).catch(() => {})).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const page = r.mode === 'navigate' || (u.origin === location.origin && (u.pathname.endsWith('/') || u.pathname.endsWith('/index.html')));
  if (page) { e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put('index.html', cp)); return res; }).catch(() => caches.match('index.html'))); return; }
  if (u.origin === location.origin || r.url === ENGINE) e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); } return res; })));
});
`);
console.log('docs/ written for the hosted copy:', slug + '.html', 'index.html', 'manifest.webmanifest', 'sw.js');
