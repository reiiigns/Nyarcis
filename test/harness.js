// headless harness: jsdom for the page, @napi-rs/canvas for drawing, fake-indexeddb for the disk.
// The same fake IndexedDB is handed to every page load, so a reload is a real cold start against the same disk.
const M = p => require('/tmp/harness/node_modules/' + p);
const { JSDOM, VirtualConsole, requestInterceptor } = M('jsdom');
const { createCanvas, Image: NImage } = M('@napi-rs/canvas');
const FDB = M('fake-indexeddb/lib/FDBFactory').default || M('fake-indexeddb/lib/FDBFactory');
const { IDBKeyRange } = M('fake-indexeddb');
const fs = require('fs'), path = require('path');
const HTML = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8');

function shimCanvas(window) {
  const back = new WeakMap();
  const proto = window.HTMLCanvasElement.prototype;
  const backing = el => { let c = back.get(el); if (!c) { c = createCanvas(Math.max(1, el._w || 300), Math.max(1, el._h || 150)); back.set(el, c); } return c; };
  const unwrap = i => (i && i instanceof window.HTMLCanvasElement) ? backing(i) : i;
  Object.defineProperty(proto, 'width', { configurable: true, get() { return this._w ?? 300; }, set(v) { this._w = Math.max(1, v | 0); const c = back.get(this); if (c) c.width = this._w; } });
  Object.defineProperty(proto, 'height', { configurable: true, get() { return this._h ?? 150; }, set(v) { this._h = Math.max(1, v | 0); const c = back.get(this); if (c) c.height = this._h; } });
  proto.getContext = function (kind) {
    if (kind !== '2d') return null;
    if (this._ctx) return this._ctx;
    const ctx = backing(this).getContext('2d');
    const di = ctx.drawImage, cp = ctx.createPattern;
    ctx.drawImage = function (img, ...a) { return di.call(this, unwrap(img), ...a); };
    ctx.createPattern = function (img, r) { return cp.call(this, unwrap(img), r); };
    this._ctx = ctx; return ctx;
  };
  proto.toBuffer = function () { return backing(this).toBuffer('image/png'); };
  proto.toDataURL = function (t) { return backing(this).toDataURL(t || 'image/png'); };
  // pictures decode through the canvas library, which takes data URLs
  window.Image = function () { return new NImage(); };
}

// a stand-in Web Audio context: every node accepts every call, and starts are counted
function mockAudio(window) {
  const stats = window.__audio = { starts: 0, contexts: 0 };
  const param = () => { const p = { value: 0, defaultValue: 0, minValue: -3.4e38, maxValue: 3.4e38 }; for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues', 'cancelAndHoldAtTime', 'setValueCurveAtTime']) p[m] = function () { return this; }; p.connect = n => n; p.disconnect = () => {}; return p; };
  class AudioNode {} AudioNode.prototype.connect = function (n) { return n; };
  window.AudioNode = AudioNode;
  const node = ctx => new Proxy(Object.assign(Object.create(AudioNode.prototype), { context: ctx || null, disconnect() {}, start() { stats.starts++; }, stop() {}, addEventListener() {}, removeEventListener() {}, port: { postMessage() {}, onmessage: null, start() {} }, buffer: null, channelCount: 2, numberOfInputs: 1, numberOfOutputs: 1, onended: null, setPeriodicWave() {}, getFloatTimeDomainData() {}, getByteTimeDomainData(a) { for (let i = 0; i < a.length; i++) a[i] = 128 + Math.round(90 * Math.sin(i / 8)); }, getFloatFrequencyData() {}, getByteFrequencyData(a) { for (let i = 0; i < a.length; i++) a[i] = i < 40 ? 220 : 40; }, fftSize: 2048, frequencyBinCount: 1024 }),
    { get(t, k) { if (k in t || typeof k === 'symbol' || k === 'then') return t[k]; t[k] = param(); return t[k]; }, set(t, k, v) { t[k] = v; return true; } });
  class AC {
    constructor() { stats.contexts++; this.t0 = Date.now(); this.state = 'running'; this.sampleRate = 44100; this.destination = node(this); this.destination.maxChannelCount = 2; this.audioWorklet = { addModule: async () => {} }; this.listener = {}; this.baseLatency = 0.01; this.outputLatency = 0.02; }
    get currentTime() { return (Date.now() - this.t0) / 1000; }
    resume() { this.state = 'running'; return Promise.resolve(); } suspend() { return Promise.resolve(); } close() { return Promise.resolve(); }
    createBuffer(ch, len, sr) { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { getChannelData: i => d[i], copyToChannel() {}, numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr }; }
    decodeAudioData() { return Promise.resolve(this.createBuffer(2, 1, 44100)); }
    addEventListener() {} removeEventListener() {}
  }
  for (const m of ['createOscillator', 'createGain', 'createBiquadFilter', 'createBufferSource', 'createConvolver', 'createDelay', 'createDynamicsCompressor', 'createStereoPanner', 'createPanner', 'createWaveShaper', 'createChannelMerger', 'createChannelSplitter', 'createAnalyser', 'createConstantSource', 'createPeriodicWave', 'createIIRFilter', 'createScriptProcessor', 'createMediaStreamDestination']) AC.prototype[m] = function () { return node(this); };
  window.AudioContext = window.webkitAudioContext = AC;
  window.OfflineAudioContext = window.BaseAudioContext = AC;
  for (const n of ['AudioParam', 'AudioBuffer', 'AudioScheduledSourceNode']) window[n] = class {};
  for (const n of ['AudioWorkletNode', 'GainNode', 'OscillatorNode', 'BiquadFilterNode', 'AudioBufferSourceNode', 'ConvolverNode', 'DelayNode', 'StereoPannerNode', 'ConstantSourceNode', 'WaveShaperNode', 'ChannelMergerNode', 'DynamicsCompressorNode', 'AnalyserNode']) window[n] = function (ctx) { return node(ctx); };
}
// serve mapped URLs from local files; every other request fails, as if offline
const mapResources = map => ({ interceptors: [requestInterceptor(req => {
  const f = map[req.url];
  if (f) return new Response(fs.readFileSync(f), { headers: { 'Content-Type': 'application/javascript' } });
  return new Response('offline in test', { status: 503 });
})] });

async function load({ url = 'https://example.test/', idb, width = 1280, height = 720, dpr = 1, coarse = false, onError, serve, audio } = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push('jsdom: ' + (e.detail && e.detail.stack || e.message)));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
  vc.on('warn', (...a) => errors.push('console.warn: ' + a.join(' ')));
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', pretendToBeVisual: true, url,
    virtualConsole: vc,
    ...(serve ? { resources: mapResources(serve) } : {}),
    beforeParse(window) {
      if (audio) mockAudio(window);
      shimCanvas(window);
      if (!window.Response) window.Response = Response;
      for (const k of ['CompressionStream', 'DecompressionStream', 'TextEncoder', 'TextDecoder', 'AbortController']) if (!window[k] && globalThis[k]) window[k] = globalThis[k];
      if (!window.fetch) window.fetch = () => Promise.reject(new Error('offline in test'));
      if (!window.URL.createObjectURL) window.URL.createObjectURL = () => 'blob:https://example.test/x'; window.URL.revokeObjectURL = () => {};
      window.indexedDB = idb; window.IDBKeyRange = IDBKeyRange;
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
      window.devicePixelRatio = dpr;
      window.matchMedia = q => ({ matches: coarse && /coarse/.test(q), addEventListener() {}, removeEventListener() {} });
      window.addEventListener('error', e => errors.push('window.error: ' + (e.error && e.error.stack || e.message)));
    },
  });
  const w = dom.window;
  return { dom, w, errors, N: () => w.__NAVI };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 50) { const t = Date.now(); while (Date.now() - t < ms) { try { if (fn()) return true; } catch (e) {} await sleep(step); } return false; }
function shot(page, file) { const cv = page.w.document.getElementById('screen'); fs.writeFileSync(file, cv.toBuffer()); return file; }
module.exports = { load, sleep, until, shot, FDB };
