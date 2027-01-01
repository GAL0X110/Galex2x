import { MediaStreamReader } from './lib/stream.js';
import { packClass, unpackClass, classSize } from './lib/offline.js';
import { unzip, fetchLightRecording, openStreamRecording } from './lib/unzip.js';
import {
  parseRecording,
  buildSnapshots,
  stateAt,
  keepIntervals,
  trimToOrig,
  origToTrim,
  trimmedDuration,
  drawShapes,
} from './lib/connect.js';

const $ = (id) => document.getElementById(id);
const ANDROID = window.GalexAndroid || null; // set by the Android app shell
const IS_EXT = typeof chrome !== 'undefined' && !!(chrome.tabs && chrome.runtime);
// callback registry for the Android bridge
const bridgeCbs = new Map();
let bridgeSeq = 0;
window.__galexCb = (id, value) => {
  const cb = bridgeCbs.get(id);
  if (cb) {
    bridgeCbs.delete(id);
    cb(value);
  }
};
function bridgeCall(fn, ...args) {
  return new Promise((resolve) => {
    const id = ++bridgeSeq;
    bridgeCbs.set(id, resolve);
    ANDROID[fn](...args, id);
  });
}
let CHUNK = 240; // seconds of (trimmed) timeline per audio chunk
const SPEEDS = [1, 1.25, 1.5, 2, 2.5, 3];

const S = {
  info: null,
  snaps: [],
  iv: [],
  dur: 0,
  title: '',
  host: '',
  slideImgs: {}, // ct -> {slideIndex: dataUrl}
  captureLog: [],
  speed: 1,
  trim: true,
  playing: false,
  chunk: -1,
  chunks: new Map(),
  gen: 0,
  wantTime: null,
  worker: null,
  workerReady: false,
  workerBusy: false,
  queue: [],
  lastVisualKey: '',
  deck: { ct: null, slide: -1, frameId: null, ready: false },
  frames: new Map(),
  framesAsked: new Set(),
};
window.__galex = S;
S._test = { captureAllSlides: () => captureAllSlides(), startFromUrl };

const I = window.GalexI18n;
const tr = (...args) => I.t(...args);
const num = (n) => I.num(n);
const SKIP_SECONDS_KEY = 'galex-skip-seconds';
const DEFAULT_SKIP_SECONDS = 15;
const MAX_SKIP_SECONDS = 3600;
let skipSeconds = DEFAULT_SKIP_SECONDS;
const RING_LEN = 2 * Math.PI * 25;

let connMsg = { state: 'idle', key: 'conn.idle' };
function renderConn() {
  const el = $('connState');
  if (!el) return;
  el.dataset.state = connMsg.state;
  const text = el.querySelector('span');
  if (text) text.textContent = tr(connMsg.key);
}
function setConnState(state, key) {
  if (connMsg.state === state && connMsg.key === key) return;
  connMsg = { state, key };
  renderConn();
}

let statusMsg = null;
function renderStatus() {
  const el = $('status');
  const msg = statusMsg ? tr(statusMsg.key, ...statusMsg.args) : '';
  el.textContent = msg;
  el.className = 'status' + (statusMsg?.err ? ' err' : '');
  const row = $('statusRow');
  if (row) {
    row.hidden = !msg;
    row.classList.toggle('is-error', !!statusMsg?.err);
    row.classList.toggle('is-ok', false);
  }
  const card = $('importCard');
  if (card) {
    card.classList.remove('has-error');
    if (statusMsg?.err) {
      void card.offsetWidth;
      card.classList.add('has-error');
    }
  }
}

function setStatus(key, err = false, ...args) {
  statusMsg = { key, err, args };
  renderStatus();
  setConnState(err ? 'error' : 'loading', err ? 'conn.error' : 'conn.loading');
}

function clearStatus() {
  statusMsg = null;
  renderStatus();
  setConnState('idle', 'conn.idle');
}

function progress(frac) {
  const wrap = $('barwrap');
  if (wrap) wrap.hidden = frac == null;
  const ring = $('loadRing');
  const pct = $('loadPct');
  const on = frac != null;
  if (on) {
    const p = Math.max(0, Math.min(1, frac || 0));
    $('bar').style.width = Math.round(p * 100) + '%';
    if (ring) {
      ring.hidden = false;
      const fg = $('ringFg');
      if (fg) fg.style.strokeDashoffset = String(RING_LEN * (1 - p));
    }
    if (pct) pct.textContent = tr('unit.percent', num(Math.round(p * 100)));
  } else if (ring) {
    ring.hidden = true;
  }
  document.body.classList.toggle('is-loading', on);
}
const fmt = (s) => {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    ss = s % 60;
  return (
    (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(ss).padStart(2, '0')
  );
};

// ------------------------------------------------------------------ loading
async function fetchZip(url) {
  const resp = await fetch(url, { credentials: 'include' });
  if (!resp.ok) throw new Error(tr('err.downloadStatus', resp.status));
  if (resp.headers.get('content-type')?.includes('text/html')) {
    const html = await resp.text();
    if (/Adobe Connect Central Login|type=["']password["']/i.test(html))
      throw new Error(tr('err.login'));
    throw new Error(tr('err.serverPage'));
  }
  const total = +resp.headers.get('content-length') || 0;
  const reader = resp.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    if (total) {
      setStatus('msg.fetchProgress', false, (got / 1e6).toFixed(0), (total / 1e6).toFixed(0));
      progress(got / total);
    }
  }
  progress(null);
  const buf = new Uint8Array(got);
  let off = 0;
  for (const p of parts) {
    buf.set(p, off);
    off += p.length;
  }
  return buf.buffer;
}

function recordingUrls(raw) {
  const input = raw.trim();
  const url = new URL(/^[a-z][\w+.-]*:\/\//i.test(input) ? input : 'https://' + input);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error(tr('err.http'));
  url.hash = '';
  const zip = new URL(url);
  const direct = /\.zip$/i.test(url.pathname);
  if (!direct) {
    url.pathname = url.pathname.replace(/\/output\/index\.html?\/?$/i, '/').replace(/\/*$/, '/');
    zip.pathname = url.pathname + 'output/output.zip';
    zip.searchParams.set('download', 'zip');
  }
  return { url, zip, direct };
}

async function startFromUrl(raw) {
  const { url, zip, direct } = recordingUrls(raw);
  S.host = url.origin;
  S.session = url.searchParams.get('session');
  S.title = '';
  if (IS_EXT) {
    const origin = url.protocol + '//' + url.hostname + '/*';
    const allowed = await chrome.permissions.request({ origins: [origin] });
    if (!allowed) throw new Error(tr('err.permission'));
  }
  setStatus('msg.opening');
  try {
    const page = direct ? '' : await (await fetch(url, { credentials: 'include' })).text();
    const m = page.match(/<title>(.*?)<\/title>/s);
    if (m) {
      S.title = new DOMParser()
        .parseFromString('<title>' + m[1] + '</title>', 'text/html')
        .title.replace(/\s+/g, ' ')
        .trim();
      try {
        S.title = decodeURIComponent(S.title);
      } catch (e) {
        /* keep raw */
      }
    }
  } catch (e) {}
  if ($('light').checked) {
    setStatus('msg.checkingLight');
    const files = await fetchLightRecording(zip, (received, total) => {
      setStatus('msg.lightProgress', false, (received / 1e6).toFixed(1), (total / 1e6).toFixed(1));
      progress(received / total);
    });
    progress(null);
    await startFromFiles(files, true);
  } else {
    setStatus('msg.preparingStream');
    let archive;
    try {
      archive = await openStreamRecording(zip, (got, total) => progress(got / total));
      const info = parseRecording(archive.files, archive.media);
      if (
        !info.audio.length ||
        !info.audio.every((a) => a.dur > 0) ||
        !info.screenshare.every((a) => a.dur > 0)
      )
        archive = null;
      else archive.info = info;
    } catch {
      // Older Connect servers can only return the whole ZIP.
    }
    progress(null);
    if (archive) await startFromFiles(archive.files, false, false, archive);
    else await startFromZip(await fetchZip(zip));
  }
}

async function startFromZip(buf) {
  setStatus('msg.preparingClass');
  await startFromFiles(await unzip(buf));
}

async function startFromFiles(files, light = false, offline = false, archive = null) {
  S.info = archive?.info || parseRecording(files);
  S.archive = archive;
  CHUNK = archive ? 30 : 240;
  if (!S.info.audio.length) throw new Error(tr('err.noAudio'));
  if (!S.title) S.title = tr('meta.default');
  S.snaps = buildSnapshots(S.info);
  S.light = light;
  S.offline = offline;
  S.savedFiles = new Map();
  const media = new Set([...S.info.audio, ...S.info.screenshare].map((item) => item.bytes));
  for (const [name, bytes] of files) {
    if (
      /(?:^|\/)(?:indexstream|mainstream|ftcontent.*)\.xml$/i.test(name) ||
      media.has(bytes) ||
      /\.pdf$/i.test(name) ||
      name.startsWith('galex/')
    )
      S.savedFiles.set(name, new Blob([bytes]));
  }
  for (const [ct, doc] of Object.entries(S.info.docs)) {
    const bytes = files.get('galex/' + ct + '.pdf');
    if (bytes && doc.pdf) doc.pdfBytes = bytes;
  }
  if (offline) {
    for (const [name, blob] of S.savedFiles) {
      if (/^galex\/[^/]+\/\d+_[\d.]+\.jpg$/.test(name))
        S.slideImgs[name] = URL.createObjectURL(new Blob([blob], { type: 'image/jpeg' }));
    }
  }
  $('saveClass').hidden = offline;
  if (!offline) {
    S.saveDocs = new Map();
    for (const st of S.snaps) {
      if (!S.info.docs[st.ct]) continue;
      if (!S.saveDocs.has(st.ct)) S.saveDocs.set(st.ct, new Map());
      S.saveDocs.get(st.ct).set(stageKey(st), st);
    }
    updateSaveSize();
  }
  setupTimeline();
  initWorker();
  $('start').hidden = true;
  $('player').hidden = false;
  document.body.classList.add('is-player');
  const newBtn = $('newBtn');
  if (newBtn) newBtn.hidden = false;
  setSession(S.title, S.host);
  setConnState('ready', 'conn.ready');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  // live animated deck inside the player when possible: no capture pass
  S.liveDeck = IS_EXT && !!S.host && Object.values(S.info.docs).some((d) => d.presenterPath);
  if (
    offline ||
    S.liveDeck ||
    Object.values(S.info.docs).some((d) => d.pdf) ||
    !Object.keys(S.info.docs).length
  ) {
    S.lastVisualKey = '';
    playAt(0, true);
    return;
  }
  // capture slides (switches to a presenter tab for a bit), audio prepares meanwhile
  S.captureLog = [];
  await captureAllSlides().catch((e) => {
    S.captureLog.push(e.message);
  });
  const got = Object.values(S.slideImgs).reduce((n, d) => n + Object.keys(d).length, 0);
  if (!got && S.host && Object.keys(S.info.docs).length) {
    const why = [...new Set(S.captureLog)].slice(0, 2).join(' | ');
    if (IS_EXT) {
      toast(tr('note.captureFailed', why), 'info', {
        label: tr('btn.retryScreenshot'),
        onClick: async (btn) => {
          btn.disabled = true;
          try {
            await chrome.permissions.request({ origins: ['<all_urls>'] });
            S.captureLog = [];
            await captureAllSlides();
            S.lastVisualKey = '';
            btn.textContent = tr('btn.done');
            btn.disabled = false;
          } catch (e) {
            btn.textContent = tr('err.failedWith', e.message);
            btn.disabled = false;
          }
        },
      });
    } else {
      toast(tr('note.captureFailed', why), 'info');
    }
  }
  S.lastVisualKey = '';
  if (IS_EXT) {
    const myTab = await chrome.tabs.getCurrent().catch(() => null);
    if (myTab) chrome.tabs.update(myTab.id, { active: true });
  }
  playAt(0, true);
}

function setupTimeline() {
  S.lastSnapshot = null;
  S.iv = keepIntervals(S.info, S.trim);
  S.dur = trimmedDuration(S.iv);
  S.gen++;
  for (const c of S.chunks.values()) if (c.url) URL.revokeObjectURL(c.url);
  S.chunks.clear();
  S.queue = [];
  for (const frames of S.frames.values())
    for (const frame of frames) URL.revokeObjectURL(frame.url);
  S.frames.clear();
  S.framesAsked.clear();
  S.chunk = -1;
  $('ttot').textContent = fmt(S.dur);
  const buffered = $('buffered');
  if (buffered) buffered.innerHTML = '';
  updatePrep();
}

// ------------------------------------------------------------------- worker
function initWorker() {
  if (S.worker) S.worker.terminate();
  S.workerReady = false;
  S.worker = new Worker('lib/ffworker.js');
  S.worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'ready') {
      S.workerReady = true;
      queueChunks();
      pumpQueue();
    } else if (m.type === 'chunk') {
      S.workerBusy = false;
      const c = S.chunks.get(m.id);
      if (c && c.gen === S.gen && m.gen === S.gen) {
        c.status = 'ready';
        c.url = URL.createObjectURL(new Blob([m.bytes], { type: 'audio/ogg' }));
        updatePrep();
        if (S.wantTime != null && Math.floor(S.wantTime / CHUNK) === m.id) {
          const t = S.wantTime;
          S.wantTime = null;
          playAt(t, S.playing);
        }
      }
      pumpQueue();
    } else if (m.type === 'frames') {
      if (m.gen !== S.gen) return;
      S.frames.set(
        m.id,
        m.frames.map((f) => ({
          t: f.t,
          url: URL.createObjectURL(new Blob([f.bytes], { type: 'image/jpeg' })),
        })),
      );
      S.lastVisualKey = '';
    } else if (m.type === 'error') {
      console.error('worker', m);
      S.workerBusy = false;
      if (m.id >= 0) {
        const c = S.chunks.get(m.id);
        if (c) c.status = 'error';
      }
      pumpQueue();
    }
  };
  const media = [...S.info.audio, ...S.info.screenshare];
  if (S.archive) {
    S.readers = new Map(
      media.map((item) => [
        item.name,
        new MediaStreamReader(S.archive, item.entry, S.worker, S.savedFiles),
      ]),
    );
  }
  const files = media
    .filter((item) => item.bytes)
    .map((a) => ({ name: a.name, bytes: a.bytes.buffer }));
  S.worker.postMessage(
    { type: 'init', files },
    files.map((f) => f.bytes),
  );
}

function chunkParts(id, list = S.info.audio) {
  const t0 = id * CHUNK,
    t1 = Math.min(S.dur, t0 + CHUNK);
  const parts = [];
  for (const a of list) {
    // overlap of this audio segment with the chunk, in original time
    const o0 = trimToOrig(S.iv, t0),
      o1 = trimToOrig(S.iv, t1);
    const s = Math.max(a.start, o0),
      e = Math.min(a.start + a.dur, o1);
    if (e - s < 0.05) continue;
    // delay inside chunk: trimmed position of s relative to chunk start,
    // but only if s is inside a kept interval
    const delay = origToTrim(S.iv, s) - t0;
    if (delay < -0.01 || delay > CHUNK) continue;
    parts.push({ file: a.name, ss: s - a.start, t: e - s, delay: Math.max(0, delay) });
  }
  return { parts, len: t1 - t0 };
}

function requestChunk(id, priority = false) {
  const n = Math.ceil(S.dur / CHUNK);
  if (id < 0 || id >= n) return;
  let c = S.chunks.get(id);
  if (c && c.gen === S.gen && c.status !== 'error') {
    if (priority && c.status === 'queued') {
      S.queue = S.queue.filter((q) => q !== id);
      S.queue.unshift(id);
    }
    return;
  }
  c = { status: 'queued', gen: S.gen, url: null };
  S.chunks.set(id, c);
  if (priority) S.queue.unshift(id);
  else S.queue.push(id);
  pumpQueue();
}

// The player owns the queue so a seek can jump the line; the worker only
// ever runs one chunk at a time.
async function pumpQueue() {
  if (!S.workerReady || S.workerBusy) return;
  while (S.queue.length) {
    const id = S.queue.shift();
    const c = S.chunks.get(id);
    if (!c || c.gen !== S.gen || c.status !== 'queued') continue;
    c.status = 'working';
    S.workerBusy = true;
    const { parts, len } = chunkParts(id);
    const screens = chunkParts(id, S.info.screenshare).parts;
    if (S.archive) {
      try {
        await Promise.all(
          [...parts, ...screens].map((p) => S.readers.get(p.file).ensure(p.ss + p.t)),
        );
      } catch (error) {
        c.status = 'error';
        S.workerBusy = false;
        setLoading('msg.chunkFailed');
        return;
      }
      if (c.gen !== S.gen) {
        S.workerBusy = false;
        pumpQueue();
        return;
      }
    }
    if (screens.length && !S.framesAsked.has(id)) {
      S.framesAsked.add(id);
      S.worker.postMessage({ type: 'frames', id, parts: screens, gen: S.gen });
    }
    S.worker.postMessage({ type: 'chunk', id, parts, len, gen: S.gen });
    return;
  }
}

function queueChunks(from = 0) {
  if (!S.workerReady) return;
  const n = Math.ceil(S.dur / CHUNK);
  if (S.archive) {
    requestChunk(from);
    return;
  }
  for (let i = from; i < n; i++) requestChunk(i);
  for (let i = 0; i < from; i++) requestChunk(i);
}

function updatePrep() {
  const n = Math.ceil(S.dur / CHUNK);
  const ready = [...S.chunks.values()].filter(
    (c) => c.gen === S.gen && c.status === 'ready',
  ).length;
  $('prep').textContent = n ? tr('prep.ready', ready, n) : '';
  updateBuffered();
}

// ------------------------------------------------------------------ slides
function usedSlides() {
  const used = {};
  for (const s of S.snaps)
    if (s.ct in S.info.docs) (used[s.ct] = used[s.ct] || new Set()).add(s.slide);
  return used;
}

// Runs inside the presenter tab: clicks through the needed slides and asks
// the player page to screenshot each one.
function presenterDriver(slides, label, strings) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const overlay = document.createElement('div');
  overlay.style.cssText =
    'position:fixed;inset:auto 16px 16px auto;z-index:99999;background:#16161c;color:#f0c85a;' +
    'padding:12px 18px;border-radius:12px;font:16px Tahoma;direction:rtl;box-shadow:0 4px 24px rgba(0,0,0,.4)';
  overlay.textContent = strings.prep.replace('{label}', label);
  document.body.appendChild(overlay);
  const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, res));
  (async () => {
    // dismiss the "run from a webserver" dialog if it appears
    for (let i = 0; i < 20; i++) {
      const ok = [...document.querySelectorAll('button,div,span,a')].find(
        (e) => e.children.length === 0 && e.textContent.trim() === 'Ok',
      );
      if (ok) {
        ok.click();
        await sleep(600);
        continue;
      }
      if (document.querySelector('#outlinelist li')) break;
      await sleep(500);
    }
    await sleep(1500);
    const items = document.querySelectorAll('#outlinelist li');
    const durations = [...document.querySelectorAll('.outline_row_duration_text_style')].map(
      (e) => {
        const p = e.textContent.trim().split(':').map(Number);
        return p.length === 2 ? p[0] * 60 + p[1] : 5;
      },
    );
    const cv = document.getElementById('id_contentview');
    const r = cv ? cv.getBoundingClientRect() : { x: 0, y: 98, width: 1011, height: 569 };
    await send({
      type: 'galex-hello',
      rect: { x: r.x, y: r.y, width: r.width, height: r.height },
      dpr: window.devicePixelRatio || 1,
      count: items.length,
    });
    // pause auto-play, otherwise the deck advances on its own while we
    // click through builds and we capture the wrong slide
    const pauseDeck = () => {
      if (!cv) return;
      const cr = cv.getBoundingClientRect();
      const x = cr.x + (25 * cr.width) / 1011;
      const y = cr.bottom + (23 * cr.width) / 1011;
      const el = document.elementFromPoint(x, y);
      if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
    };
    // NOTE: pausing stops build animations too, so we only pause after
    // builds are clicked through, right before compositing
    for (let k = 0; k < slides.length; k++) {
      const i = slides[k];
      overlay.textContent = strings.slide
        .replace('{i}', k + 1)
        .replace('{n}', slides.length)
        .replace('{label}', label);
      if (items[i]) items[i].click();
      await sleep(1800);
      // slide builds appear on click, not just with time: click through
      // them until nothing is hidden, without advancing to the next slide
      const itemId = () => {
        const it = document.querySelector('.pr-PptxSlideItem');
        return it ? it.id : '';
      };
      const hiddenCount = () => {
        const it = document.querySelector('.pr-PptxSlideItem');
        if (!it) return 0;
        return [...it.querySelectorAll('canvas')].filter((c) => getComputedStyle(c).opacity === '0')
          .length;
      };
      const visibleCount = () => {
        const it = document.querySelector('.pr-PptxSlideItem');
        if (!it) return 0;
        return [...it.querySelectorAll('canvas')].filter((c) => {
          const r = c.getBoundingClientRect();
          return r.width > 1 && getComputedStyle(c).opacity !== '0';
        }).length;
      };
      if (cv) {
        // wait for the slide transition to settle before recording identity
        let lastId = itemId(),
          stable = 0;
        for (let n = 0; n < 12 && stable < 3; n++) {
          await sleep(500);
          const id = itemId();
          stable = id === lastId ? stable + 1 : 0;
          lastId = id;
        }
        const baseId = itemId();
        let clicks = 0,
          lastVis = visibleCount(),
          stalls = 0;
        for (let n = 0; n < 40 && hiddenCount() > 0 && stalls < 2; n++) {
          cv.click();
          clicks++;
          await sleep(650);
          const vis = visibleCount();
          stalls = vis > lastVis ? 0 : stalls + 1;
          lastVis = Math.max(lastVis, vis);
          if (itemId() !== baseId) {
            // overshot into the next slide: reselect and redo one click less
            if (items[i]) items[i].click();
            await sleep(1800);
            for (let j = 0; j < clicks - 1; j++) {
              cv.click();
              await sleep(650);
            }
            break;
          }
        }
        await sleep(800);
      }
      pauseDeck();
      await sleep(300);
      // composite the slide's canvases right here: captureVisibleTab would
      // need the scary <all_urls> permission, this needs none
      let dataUrl = null,
        shotError = '';
      try {
        const cr = (
          document.getElementById('id_contentview') || document.body
        ).getBoundingClientRect();
        const W = 1280,
          H = Math.round((1280 * cr.height) / cr.width);
        const out = document.createElement('canvas');
        out.width = W;
        out.height = H;
        const ctx = out.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, W, H);
        // every visible layer in the content view, not just the first
        // slide item: some slides split content across several items and
        // taking only the first dropped pieces of the slide
        const root = document.getElementById('id_contentview') || document.body;
        const visible = (el) => {
          for (let n = el; n && n !== root.parentElement; n = n.parentElement) {
            const st = getComputedStyle(n);
            if (st.opacity === '0' || st.visibility === 'hidden' || st.display === 'none')
              return false;
          }
          return true;
        };
        for (const el of root.querySelectorAll('canvas,img')) {
          const r = el.getBoundingClientRect();
          const st = getComputedStyle(el);
          if (r.width < 1 || r.height < 1 || !visible(el)) continue;
          if (r.right < cr.x || r.bottom < cr.y || r.x > cr.x + cr.width || r.y > cr.y + cr.height)
            continue;
          ctx.globalAlpha = parseFloat(st.opacity) || 1;
          try {
            ctx.drawImage(
              el,
              ((r.x - cr.x) / cr.width) * W,
              ((r.y - cr.y) / cr.height) * H,
              (r.width / cr.width) * W,
              (r.height / cr.height) * H,
            );
          } catch (e) {
            /* skip one element */
          }
        }
        dataUrl = out.toDataURL('image/jpeg', 0.88);
      } catch (e) {
        dataUrl = null;
        shotError = String((e && e.message) || e);
      }
      overlay.style.display = 'none';
      await sleep(120);
      await send({ type: 'galex-shot', slide: i, dataUrl, shotError, items: items.length });
      overlay.style.display = '';
      pauseDeck(); // resume for the next slide's builds
    }
    overlay.textContent = strings.done;
    await send({ type: 'galex-done' });
  })().catch((e) => send({ type: 'galex-done', error: String((e && e.message) || e) }));
}

async function captureDocSlides(ct, slides) {
  const doc = S.info.docs[ct];
  if (!doc.slug || !S.host) throw new Error(tr('err.slideLink'));
  if (ANDROID) {
    // the app shell opens the presenter in a second WebView, screenshots
    // each slide natively and streams the images back through callbacks
    const presenterUrl = doc.presenterPath
      ? S.host + doc.presenterPath
      : await bridgeCall('resolveUrl', `${S.host}/${doc.slug}/`);
    S.slideImgs[ct] = S.slideImgs[ct] || {};
    await new Promise((resolve, reject) => {
      const id = ++bridgeSeq;
      window.__galexCapture = (cid, slide, dataUrl) => {
        if (cid === id) S.slideImgs[ct][slide] = dataUrl;
      };
      bridgeCbs.set(id, (err) => (err ? reject(new Error(err)) : resolve()));
      ANDROID.captureSlides(presenterUrl, JSON.stringify(slides), doc.name, id);
    });
    return;
  }
  // presenter page URL straight from the recording metadata; no fetch
  // (a fetch here was failing on Amin's machine before any tab opened)
  const presenterUrl = doc.presenterPath ? S.host + doc.presenterPath : `${S.host}/${doc.slug}/`;
  const tab = await chrome.tabs.create({ url: presenterUrl, active: true });
  S.slideImgs[ct] = S.slideImgs[ct] || {};
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(tr('err.slideTimeout'))), 10 * 60 * 1000);
      let rect = null,
        dpr = 1;
      const listener = async (msg, sender, sendResponse) => {
        if (!sender.tab || sender.tab.id !== tab.id) return;
        if (msg.type === 'galex-hello') {
          rect = msg.rect;
          dpr = msg.dpr;
          sendResponse({ ok: true });
        } else if (msg.type === 'galex-shot') {
          if (msg.shotError) S.captureLog.push(tr('log.shot', msg.shotError));
          if (!msg.items) S.captureLog.push(tr('log.noOutline'));
          // screenshot first: pixel-perfect, embedded videos included.
          // composite is only the fallback when permission was denied
          try {
            const shot = await chrome.tabs.captureVisibleTab(tab.windowId, {
              format: 'jpeg',
              quality: 90,
            });
            S.slideImgs[ct][msg.slide] = await cropShot(shot, rect, dpr);
          } catch (e) {
            if (msg.dataUrl) S.slideImgs[ct][msg.slide] = msg.dataUrl;
            else S.captureLog.push(tr('log.screenshot', e.message));
          }
          sendResponse({ ok: true });
        } else if (msg.type === 'galex-done') {
          clearTimeout(timer);
          chrome.runtime.onMessage.removeListener(listener);
          if (msg.error) reject(new Error(msg.error));
          else resolve();
        }
      };
      chrome.runtime.onMessage.addListener(listener);
      // wait for the presenter page to load, then drive it
      let injected = false;
      const inject = () => {
        if (injected) return;
        injected = true;
        chrome.scripting
          .executeScript({
            target: { tabId: tab.id },
            func: presenterDriver,
            args: [
              slides,
              doc.name,
              {
                prep: tr('presenter.prep'),
                slide: tr('presenter.slide'),
                done: tr('presenter.done'),
              },
            ],
          })
          .catch((e) => {
            clearTimeout(timer);
            reject(e);
          });
      };
      const onUpdated = (tabId, info) => {
        if (tabId === tab.id && info.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(onUpdated);
          inject();
        }
      };
      chrome.tabs.onUpdated.addListener(onUpdated);
      chrome.tabs
        .get(tab.id)
        .then((t) => {
          if (t.status === 'complete') inject();
        })
        .catch(() => {});
    });
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function cropShot(dataUrl, rect, dpr) {
  if (!rect) return dataUrl;
  const img = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const sx = rect.x * dpr,
    sy = rect.y * dpr;
  const sw = Math.min(rect.width * dpr, img.width - sx);
  const sh = Math.min(rect.height * dpr, img.height - sy);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw);
  canvas.height = Math.round(sh);
  canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.88);
}

async function captureAllSlides() {
  const used = usedSlides();
  for (const [ct, set] of Object.entries(used)) {
    const slides = [...set].sort((a, b) => a - b);
    if (slides.length) await captureDocSlides(ct, slides);
  }
}

// ------------------------------------------------------- live animated deck
function fitDeck() {
  const stage = $('stage'),
    deck = $('deck');
  const scale = stage.clientWidth / 1011;
  deck.style.width = '1280px';
  deck.style.height = '800px';
  deck.style.transform = `translate(0, ${-98 * scale}px) scale(${scale})`;
}
window.addEventListener('resize', fitDeck);

function setStageRatio(ratio, numeric) {
  const stage = $('stage');
  if (!stage) return;
  stage.style.aspectRatio = ratio;
  stage.style.setProperty('--ar', String(numeric));
  $('player').style.setProperty('--ar', String(numeric));
}

async function setupDeck(ct, slide) {
  const doc = S.info.docs[ct];
  clearTimeout(S.deck.timeout);
  const state = (S.deck = { ct, slide, frameId: null, ready: false, attempt: 0 });
  const deck = $('deck');
  deck.hidden = false;
  setStageRatio('1011 / 569', 1011 / 569);
  fitDeck();
  const tab = await chrome.tabs.getCurrent().catch(() => null);
  if (S.deck !== state) return;
  if (!tab) {
    state.failed = true;
    S.lastVisualKey = '';
    updateUI(currentTime());
    return;
  }
  state.tabId = tab.id;
  deck.onload = () => {
    if (S.deck !== state || state.ready) return;
    chrome.scripting
      .executeScript({
        target: { tabId: tab.id, allFrames: true },
        files: ['lib/deck.js'],
      })
      .catch(() => {});
  };
  const load = () => {
    if (S.deck !== state) return;
    const paths = doc.presenterPaths;
    const path = paths[state.attempt % paths.length];
    state.attempt++;
    state.frameId = null;
    state.ready = false;
    state.failed = false;
    state.visible = false;
    deck.src = S.host + path;
    state.timeout = setTimeout(() => {
      if (S.deck !== state || state.visible) return;
      if (state.attempt < Math.max(2, paths.length)) {
        load();
      } else {
        state.failed = true;
      }
      S.lastVisualKey = '';
      updateUI(currentTime());
    }, 30000);
  };
  load();
}

if (IS_EXT) {
  chrome.runtime.onMessage.addListener((msg, sender) => {
    const state = S.deck;
    if (!state.tabId || sender.tab?.id !== state.tabId || !sender.frameId) return;
    if (msg.type === 'galex-deck-ready' && sender.url) {
      // Connect redirects /_a7/<slug>/output to /<slug>/output.
      const expected = new URL($('deck').src);
      const actual = new URL(sender.url);
      if (
        expected.origin !== actual.origin ||
        expected.pathname.replace(/^\/_a\d+\//, '/') !== actual.pathname.replace(/^\/_a\d+\//, '')
      )
        return;
      state.frameId = sender.frameId;
      state.ready = true;
      state.failed = false;
      if (!S.capturing) deckGoto(state.slide);
    } else if (
      msg.type === 'galex-deck-visible' &&
      sender.frameId === state.frameId &&
      msg.slide === state.slide
    ) {
      clearTimeout(state.timeout);
      state.visible = true;
      state.failed = false;
      S.lastVisualKey = '';
      updateUI(currentTime());
    }
  });
}

function deckGoto(slide, playing = S.playing, animMs = S.deck.animMs) {
  const state = S.deck;
  state.animMs = animMs;
  state.slide = slide;
  if (!state.ready) return;
  chrome.tabs
    .sendMessage(
      state.tabId,
      { type: 'galex-state', slide, playing, animMs },
      { frameId: state.frameId },
    )
    .catch(() => {});
}

// play/pause/seek/speed changes must reach the deck too, or the slides
// keep animating on their own while the audio does something else
function deckSync(playing = S.playing) {
  if (S.liveDeck && S.deck.ct != null) deckGoto(S.deck.slide, playing && S.wantTime == null);
}

// ----------------------------------------------------------------- playback
const audio = $('audio');

function playAt(t, autoplay = true) {
  t = Math.min(Math.max(0, t), Math.max(0, S.dur - 0.1));
  const id = Math.floor(t / CHUNK);
  const c = S.chunks.get(id);
  S.playing = autoplay;
  if (!c || c.status !== 'ready') {
    S.wantTime = t;
    audio.pause();
    setLoading('msg.preparing');
    requestChunk(id, true);
    requestChunk(id + 1);
    updateUI(t);
    deckSync(false); // audio waiting: slides wait too
    return;
  }
  hideLoading();
  S.wantTime = null;
  if (S.chunk !== id || audio.src !== c.url) {
    S.chunk = id;
    audio.src = c.url;
  }
  audio.currentTime = t - id * CHUNK;
  audio.playbackRate = S.speed;
  audio.preservesPitch = true;
  if (autoplay)
    audio.play().catch(() => {
      S.playing = false;
      syncPlayBtn();
    });
  else audio.pause();
  requestChunk(id + 1);
  requestChunk(id + 2);
  updateUI(t);
  deckSync();
  syncPlayBtn();
}

function currentTime() {
  if (S.wantTime != null) return S.wantTime;
  return S.chunk < 0 ? 0 : S.chunk * CHUNK + (audio.currentTime || 0);
}

function syncPlayBtn() {
  const on = S.playing && !audio.paused;
  const btn = $('play');
  btn.classList.toggle('is-playing', on);
  btn.setAttribute('aria-label', on ? tr('play.pause') : tr('play.play'));
  btn.title = on ? tr('play.title.pause') : tr('play.title.play');
  if (!$('player').hidden)
    setConnState(on ? 'playing' : 'ready', on ? 'conn.playing' : 'conn.ready');
}

function updateUI(t) {
  $('tcur').textContent = fmt(t);
  // with breaks cut, player minutes no longer match the original recording
  // (e.g. on the phone) — show the original-recording time alongside
  const orig = trimToOrig(S.iv, t);
  const torig = $('torig');
  if (torig)
    torig.textContent = S.trim && Math.abs(orig - t) > 5 ? tr('meta.originalTime', fmt(orig)) : '';
  const seek = $('seek');
  if (document.activeElement !== seek) seek.value = S.dur ? Math.round((t / S.dur) * 1000) : 0;
  $('seekWrap').style.setProperty('--p', (S.dur ? Math.min(100, (t / S.dur) * 100) : 0) + '%');
  renderVisual(orig);
}

async function downloadPdf(doc, signal) {
  const paths = new Set();
  const root = doc.pdfRoot;
  const name = doc.theName || doc.pdfPaths[0]?.split(/[?#]/)[0].split('/').pop();
  for (const path of doc.pdfPaths) {
    if (root && !path.includes('/')) paths.add(root + '/output/' + path);
    else paths.add(path);
  }
  if (root && name) {
    const filename = encodeURIComponent(name);
    paths.add(root + '/source/' + filename + '?download=1');
    paths.add(root + '/source/source.zip?download=zip');
    paths.add(root + '/output/' + filename);
    paths.add(root + '/output/output.zip?download=zip');
    paths.add(root + '/');
  }
  for (const path of paths) {
    try {
      const url = new URL(path, S.host);
      if (url.origin !== S.host) continue;
      if (S.session && !url.searchParams.has('session')) url.searchParams.set('session', S.session);
      const response = await fetch(url, { credentials: 'include', signal });
      if (!response.ok || new URL(response.url).origin !== S.host) continue;
      const bytes = new Uint8Array(await response.arrayBuffer());
      const signature = new TextDecoder().decode(bytes.subarray(0, 1024));
      if (signature.includes('%PDF-')) return bytes;
      if (signature.startsWith('PK')) {
        const files = await unzip(bytes.buffer);
        const pdfs = [...files.keys()].filter((key) => /\.pdf$/i.test(key));
        const key =
          pdfs.find((key) => key.split('/').pop() === name) || (pdfs.length === 1 ? pdfs[0] : null);
        if (key) return files.get(key);
      } else if (response.headers.get('content-type')?.includes('text/html')) {
        const html = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'text/html');
        for (const link of html.querySelectorAll(
          'a[href], iframe[src], embed[src], object[data]',
        )) {
          const href =
            link.getAttribute('href') || link.getAttribute('src') || link.getAttribute('data');
          if (/\.pdf(?:[?#]|$)/i.test(href)) paths.add(new URL(href, response.url).href);
        }
      }
    } catch {
      signal?.throwIfAborted();
      // An unavailable location should not block the next recorded source.
    }
  }
  throw new Error('PDF missing');
}

async function openPdf(doc, signal) {
  const pdf = await import('./lib/pdf/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc = new URL('./lib/pdf/pdf.worker.min.mjs', import.meta.url).href;
  const data = doc.pdfBytes || (S.host && (await downloadPdf(doc, signal)));
  if (!data) throw new Error('PDF missing');
  signal?.throwIfAborted();
  doc.pdfFile = new Blob([data], { type: 'application/pdf' });
  if (!S.offline) updateSaveSize();
  return pdf.getDocument({
    data,
    useWasm: false,
    isEvalSupported: false,
    standardFontDataUrl: new URL('./lib/pdf/standard_fonts/', import.meta.url).href,
  }).promise;
}

async function showPdf(doc, slide) {
  const request = (S.pdfRequest = {});
  try {
    doc.pdfDocument ||= openPdf(doc);
    const pdf = await doc.pdfDocument;
    if (slide >= pdf.numPages) {
      if (S.pdfRequest === request) $('card').textContent = tr('pdf.pageMissing', slide + 1);
      return;
    }
    const page = await pdf.getPage(slide + 1);
    if (S.pdfRequest !== request) return;
    const canvas = document.createElement('canvas');
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1600 / Math.max(base.width, base.height) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    if (S.pdfRequest !== request) return;
    $('slide').src = canvas.toDataURL();
    $('slide').style.display = '';
    $('card').style.display = 'none';
  } catch {
    if (S.pdfRequest !== request) return;
    const card = $('card');
    card.textContent = tr('pdf.unavailable');
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf';
    input.onchange = async () => {
      if (!input.files.length) return;
      doc.pdfBytes = new Uint8Array(await input.files[0].arrayBuffer());
      doc.pdfDocument = null;
      S.lastVisualKey = '';
      updateUI(currentTime());
    };
    card.appendChild(input);
  }
}

function renderVisual(origT) {
  if (S.capturing) return;
  const st = stateAt(S.snaps, origT);
  if (st === S.lastSnapshot && !S.info.screenshare.length && S.lastVisualKey) return;
  S.lastSnapshot = st;
  let shapes = {};
  if (st.ct in S.info.docs) shapes = st.shapes.get(`${st.ct}|${st.slide}`) || {};
  else if (S.info.wb.has(st.ct)) shapes = st.shapes.get(`wb${st.ct}|${st.page}`) || {};
  // key on shape ids + point counts, not just the count: a stroke being
  // drawn updates in place, and count-only keying froze the handwriting
  const shapeKey = Object.entries(shapes)
    .map(([id, sh]) => {
      const o = sh && sh.pts && typeof sh.pts === 'object' ? sh.pts.Object : null;
      return id + ':' + (Array.isArray(o) ? o.length : o ? 1 : 0);
    })
    .join(',');
  const sharing = S.info.screenshare.some((a) => origT >= a.start && origT < a.start + a.dur);
  const trimT = origToTrim(S.iv, origT);
  const key = [
    st.ct,
    st.slide,
    st.page,
    st.animMs,
    st.animPlaying,
    shapeKey,
    sharing ? Math.floor(trimT * 4) : '',
  ].join('|');
  if (key === S.lastVisualKey) return;
  S.lastVisualKey = key;
  const img = $('slide'),
    card = $('card');
  if (sharing) {
    const chunkId = Math.floor(trimT / CHUNK);
    const local = trimT - chunkId * CHUNK;
    const frames = S.frames.get(chunkId) || [];
    let best = null;
    for (const f of frames) if (f.t <= local + 0.25) best = f;
    if (best) {
      const scr = $('screen');
      if (scr.src !== best.url) scr.src = best.url;
      scr.hidden = false;
      $('deck').hidden = true;
      img.style.display = 'none';
      card.style.display = 'none';
      $('stage').style.background = '#000';
      setStageRatio('16 / 9', 16 / 9);
    }
  } else {
    $('screen').hidden = true;
  }
  const doc = S.info.docs[st.ct];
  if (!doc?.pdf || (sharing && !$('screen').hidden)) S.pdfRequest = null;
  if (sharing && !$('screen').hidden) {
    // screenshare frame on top; whiteboard still drawn below
  } else if (doc?.pdf) {
    $('deck').hidden = true;
    img.style.display = 'none';
    card.style.display = 'flex';
    card.textContent = tr('pdf.loading', st.slide + 1);
    showPdf(doc, st.slide);
  } else if (S.liveDeck && doc?.presenterPath) {
    if (S.deck.ct !== st.ct) setupDeck(st.ct, st.slide);
    setStageRatio('1011 / 569', 1011 / 569);
    deckGoto(st.slide, S.playing && S.wantTime == null, st.animMs);
    $('deck').hidden = false;
    img.style.display = 'none';
    card.style.display = S.deck.visible ? 'none' : 'flex';
    if (!S.deck.visible) {
      const status = S.deck.failed
        ? tr('deck.failed')
        : S.deck.attempt > 1
          ? tr('deck.retrying')
          : tr('deck.loading');
      card.textContent = tr('deck.card', doc.name, st.slide + 1, status);
      if (S.deck.failed) {
        const retry = document.createElement('button');
        retry.textContent = tr('btn.retry');
        retry.onclick = () => {
          setupDeck(st.ct, st.slide);
          S.lastVisualKey = '';
          updateUI(currentTime());
        };
        card.appendChild(retry);
      }
    }
  } else {
    $('deck').hidden = true;
    const shot = S.slideImgs[stageKey(st)] || S.slideImgs[st.ct]?.[st.slide];
    img.style.display = shot ? '' : 'none';
    card.style.display = 'none';
    if (shot) {
      img.src = shot;
    } else if (!S.info.wb.has(st.ct)) {
      card.style.display = 'flex';
      card.textContent = doc
        ? tr('deck.noSlide', doc.name, st.slide + 1)
        : tr('deck.noImage', S.title);
    }
  }
  const canvas = $('board');
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(canvas.width / 800, canvas.height / 600);
  drawShapes(ctx, shapes);
  ctx.restore();
}

// timeupdate can be hundreds of milliseconds apart. Check the media
// clock at paint time, including at higher playback rates.
let visualFrame = null;
function syncVisualFrame() {
  visualFrame = null;
  if (audio.paused || audio.ended || S.wantTime != null) return;
  renderVisual(trimToOrig(S.iv, currentTime()));
  visualFrame = requestAnimationFrame(syncVisualFrame);
}

audio.addEventListener('playing', () => {
  if (visualFrame == null) syncVisualFrame();
});
audio.addEventListener('timeupdate', () => updateUI(currentTime()));
audio.addEventListener('play', () => {
  S.playing = true;
  syncPlayBtn();
});
audio.addEventListener('pause', syncPlayBtn);
audio.addEventListener('ended', () => {
  const next = (S.chunk + 1) * CHUNK;
  if (next < S.dur) playAt(next, true);
  else {
    S.playing = false;
    syncPlayBtn();
  }
});

$('play').onclick = () => {
  if (audio.paused) playAt(currentTime(), true);
  else {
    audio.pause();
    S.playing = false;
    syncPlayBtn();
    deckSync();
  }
};
$('back15').onclick = () => playAt(currentTime() - skipSeconds, S.playing);
$('fwd15').onclick = () => playAt(currentTime() + skipSeconds, S.playing);
$('seek').addEventListener('change', (e) => playAt((e.target.value / 1000) * S.dur, S.playing));
$('seek').addEventListener('input', (e) => {
  $('seekWrap').style.setProperty('--p', Math.min(100, e.target.value / 10) + '%');
});
$('seek').addEventListener('pointermove', (e) => updateSeekTip(e.clientX));
$('seek').addEventListener('pointerleave', () => updateSeekTip());

function setNotesCollapsed(collapsed) {
  $('player').classList.toggle('notes-collapsed', collapsed);
  $('notesPanel').classList.toggle('is-collapsed', collapsed);
  const toggle = $('notesToggle');
  const label = tr(collapsed ? 'notes.restore' : 'notes.minimize');
  toggle.setAttribute('aria-expanded', String(!collapsed));
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
  $('notesOpenBtn').hidden = !collapsed || window.matchMedia('(max-width: 760px)').matches;
}

setNotesCollapsed(window.matchMedia('(max-width: 760px)').matches);
$('notesToggle').addEventListener('click', () =>
  setNotesCollapsed(!$('notesPanel').classList.contains('is-collapsed')),
);
$('notesOpenBtn').addEventListener('click', () => setNotesCollapsed(false));
window
  .matchMedia('(max-width: 760px)')
  .addEventListener('change', () =>
    setNotesCollapsed($('notesPanel').classList.contains('is-collapsed')),
  );
$('notesFontSize').addEventListener('change', (e) => {
  $('notesEditor').style.fontSize = e.target.value + 'px';
});
$('notesBullets').addEventListener('mousedown', (e) => e.preventDefault());
$('notesBullets').addEventListener('click', () => {
  $('notesEditor').focus();
  document.execCommand('insertUnorderedList');
});

document.addEventListener('keydown', (e) => {
  if (
    $('player').hidden ||
    S.capturing ||
    e.target.tagName === 'INPUT' ||
    $('notesPanel').contains(e.target)
  )
    return;
  if (!$('settings').hidden) return;
  if (e.code === 'Space') {
    e.preventDefault();
    $('play').click();
  } else if (e.code === 'ArrowLeft') playAt(currentTime() - skipSeconds, S.playing);
  else if (e.code === 'ArrowRight') playAt(currentTime() + skipSeconds, S.playing);
});

function updateSkipLabels() {
  const localizedSeconds = num(skipSeconds);
  const iconFontSize = Math.max(4, 7.6 - Math.max(0, localizedSeconds.length - 2) * 1.2);
  for (const id of ['backSkipLabel', 'forwardSkipLabel']) {
    const label = $(id);
    label.textContent = localizedSeconds;
    label.setAttribute('font-size', String(iconFontSize));
  }
  $('back15').setAttribute('aria-label', tr('aria.back', localizedSeconds));
  $('back15').title = tr('aria.back', localizedSeconds);
  $('fwd15').setAttribute('aria-label', tr('aria.forward', localizedSeconds));
  $('fwd15').title = tr('aria.forward', localizedSeconds);
  $('footJumpLabel').textContent = tr('foot.jump', localizedSeconds);
  $('shortcutJumpLabel').textContent = tr('shortcut.jump', localizedSeconds);
}

function setSkipSeconds(value, persist = true) {
  if (!Number.isFinite(value)) return false;
  skipSeconds = Math.round(Math.min(MAX_SKIP_SECONDS, Math.max(1, value)));
  $('skipSeconds').value = String(skipSeconds);
  updateSkipLabels();
  if (persist) {
    try {
      localStorage.setItem(SKIP_SECONDS_KEY, String(skipSeconds));
    } catch (e) {
      /* private mode */
    }
  }
  return true;
}

let savedSkipSeconds = null;
try {
  savedSkipSeconds = Number(localStorage.getItem(SKIP_SECONDS_KEY));
} catch (e) {
  /* ignore */
}
if (
  Number.isInteger(savedSkipSeconds) &&
  savedSkipSeconds >= 1 &&
  savedSkipSeconds <= MAX_SKIP_SECONDS
)
  setSkipSeconds(savedSkipSeconds, false);
else setSkipSeconds(DEFAULT_SKIP_SECONDS, false);

$('skipSeconds').addEventListener('change', (e) => {
  const input = e.target;
  if (!input.value.trim()) {
    setSkipSeconds(skipSeconds, false);
    return;
  }
  setSkipSeconds(Number(input.value));
});

for (const sp of SPEEDS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = sp + '×';
  b.className = sp === S.speed ? 'on' : '';
  if (sp === 1) b.classList.add('is-default');
  b.setAttribute('aria-label', tr('speed.aria', sp));
  b.dataset.speed = sp;
  b.onclick = () => {
    S.speed = sp;
    audio.playbackRate = sp;
    deckSync();
    [...$('speeds').children].forEach((x) => {
      x.classList.toggle('on', x === b);
      x.classList.remove('picked');
    });
    b.classList.add('picked');
    setTimeout(() => b.classList.remove('picked'), 340);
  };
  $('speeds').appendChild(b);
}
updateSpeedLabels();

$('trim').onchange = (e) => {
  const orig = trimToOrig(S.iv, currentTime());
  S.trim = e.target.checked;
  setupTimeline();
  S.lastVisualKey = '';
  queueChunks(Math.floor(origToTrim(S.iv, orig) / CHUNK));
  playAt(origToTrim(S.iv, orig), S.playing);
};

// ---------------------------------------------------------------- offline
function stageKey(st) {
  return 'galex/' + st.ct + '/' + st.slide + '_' + st.animMs + '.jpg';
}

function updateSaveSize() {
  if (!S.savedFiles) return;
  const sizes = new Map([...S.savedFiles].map(([name, data]) => [name, data.size]));
  let estimated = false;
  if (S.archive) {
    for (const item of [...S.info.audio, ...S.info.screenshare])
      sizes.set(item.entry.name, item.entry.rawSize);
  }
  for (const [ct, stages] of S.saveDocs || []) {
    const doc = S.info.docs[ct];
    if (doc.pdf) {
      const size = doc.pdfFile?.size ?? doc.pdfBytes?.byteLength;
      if (size == null) estimated = true;
      sizes.set('galex/' + ct + '.pdf', size ?? (Number(doc.fileSize) || 0));
    } else {
      for (const key of stages.keys()) {
        if (sizes.has(key)) continue;
        estimated = true;
        sizes.set(key, 60000);
      }
    }
  }
  const bytes = classSize(S.title, sizes, S.light);
  const mb = (bytes / 1e6).toLocaleString(I.lang === 'fa' ? 'fa-IR' : 'en-US', {
    maximumFractionDigits: 1,
  });
  const label =
    bytes < 100000
      ? tr('save.sizeUnder')
      : estimated
        ? tr('save.sizeAbout', mb)
        : tr('save.sizeExact', mb);
  $('saveSize').textContent = label;
}

let saveController;
$('cancelSave').onclick = () => saveController?.abort();

async function downloadClass(file, filename, signal) {
  const url = URL.createObjectURL(file);
  if (!IS_EXT) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }
  try {
    const id = await chrome.downloads.download({ url, filename, conflictAction: 'uniquify' });
    const cancel = () => chrome.downloads.cancel(id).catch(() => {});
    signal.addEventListener('abort', cancel);
    if (signal.aborted) cancel();
    try {
      await new Promise((resolve, reject) => {
        const finish = (state) => {
          if (state !== 'complete' && state !== 'interrupted') return;
          chrome.downloads.onChanged.removeListener(changed);
          if (state === 'complete') resolve();
          else reject(new Error(tr('save.interrupted')));
        };
        const changed = (event) => {
          if (event.id === id) finish(event.state?.current);
        };
        chrome.downloads.onChanged.addListener(changed);
        chrome.downloads
          .search({ id })
          .then(([item]) => finish(item?.state || 'interrupted'))
          .catch(() => finish('interrupted'));
      });
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function untilCancelled(promise, signal) {
  signal.throwIfAborted();
  let stop;
  const cancelled = new Promise((resolve, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
  });
  try {
    return await Promise.race([promise, cancelled]);
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

async function captureStages(doc, stages, files, signal) {
  const pending = [...stages].filter(([key]) => !files.has(key));
  if (!pending.length) return;
  const first = pending[0][1];
  if (S.deck.ct !== first.ct || !S.deck.ready) await setupDeck(first.ct, first.slide);
  const state = S.deck;
  const deadline = Date.now() + 30000;
  while (!state.ready && Date.now() < deadline) {
    signal.throwIfAborted();
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!state.ready) throw new Error(tr('err.deckNotReady'));
  let captured = 0;
  for (const [key, st] of pending) {
    signal.throwIfAborted();
    const message = chrome.tabs.sendMessage(
      state.tabId,
      {
        type: 'galex-capture',
        slide: st.slide,
        animMs: st.animMs,
      },
      { frameId: state.frameId },
    );
    const image = await untilCancelled(message, signal);
    signal.throwIfAborted();
    if (!image?.startsWith('data:image/jpeg;')) throw new Error(tr('err.slideImage'));
    files.set(key, await (await fetch(image)).blob());
    captured++;
    setSaveStatus('save.slides', 'busy', doc.name, captured, pending.length);
  }
}

$('saveClass').onclick = async () => {
  const button = $('saveClass');
  if (saveController || !S.saveDocs || S.offline) return;
  saveController = new AbortController();
  const signal = saveController.signal;
  button.disabled = true;
  $('cancelSave').hidden = false;
  let resume = false;
  setSaveStatus('save.preparing', 'busy');
  let files;
  let missing = false;
  try {
    if (S.archive) {
      const readers = [...S.readers.values()];
      for (const [i, reader] of readers.entries()) {
        if (reader.complete) continue;
        setSaveStatus('save.part', 'busy', i + 1, readers.length);
        while (!reader.complete) {
          const next = (reader.cursor?.duration || 0) + 60;
          await reader.ensure(next, signal);
        }
      }
    }
    signal.throwIfAborted();
    resume = S.playing;
    if (S.liveDeck) {
      S.playing = false;
      audio.pause();
      $('controls').inert = true;
      $('seek').disabled = true;
      $('card').style.display = 'flex';
      $('card').textContent = tr('save.stages');
      S.capturing = true;
    }
    files = new Map(S.savedFiles);
    for (const [ct, stages] of S.saveDocs || []) {
      signal.throwIfAborted();
      const doc = S.info.docs[ct];
      try {
        if (doc.pdf) {
          if (doc.pdfDocument) await untilCancelled(doc.pdfDocument, signal);
          else doc.pdfDocument = await openPdf(doc, signal);
          signal.throwIfAborted();
          files.set('galex/' + ct + '.pdf', doc.pdfFile);
        } else if (S.liveDeck && doc.presenterPath) {
          await captureStages(doc, stages, files, signal);
        } else {
          for (const [key, st] of stages) {
            signal.throwIfAborted();
            const image = S.slideImgs[ct]?.[st.slide];
            if (image) files.set(key, await (await fetch(image)).blob());
            else missing = true;
          }
        }
      } catch {
        signal.throwIfAborted();
        missing = true;
      }
    }
    signal.throwIfAborted();
    const file = packClass(S.title, files, S.light);
    const filename = S.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 100) + '.galex';
    setSaveStatus('save.downloading', 'busy');
    await downloadClass(file, filename, signal);
    for (const [name, data] of files) S.savedFiles.set(name, data);
    setSaveStatus(missing ? 'save.partial' : 'save.done', missing ? 'warn' : 'ok');
  } catch (error) {
    setSaveStatus(
      signal.aborted ? 'save.cancelled' : 'save.failed',
      signal.aborted ? 'warn' : 'error',
      ...(signal.aborted ? [] : [error.message]),
    );
  } finally {
    saveController = null;
    $('cancelSave').hidden = true;
    button.disabled = false;
    updateSaveSize();
    if (S.capturing) {
      S.capturing = false;
      $('controls').inert = false;
      $('seek').disabled = false;
      S.lastVisualKey = '';
      updateUI(currentTime());
      if (resume) playAt(currentTime(), true);
    }
  }
};

// -------------------------------------------------------------------- start
$('go').onclick = async () => {
  const url = $('url').value;
  if (!url.trim()) {
    setStatus('err.firstLink', true);
    $('url').focus();
    return;
  }
  $('go').disabled = true;
  try {
    await startFromUrl(url);
  } catch (e) {
    progress(null);
    const message = /failed to fetch|networkerror|load failed/i.test(e.message);
    setStatus(message ? 'err.network' : 'err.failedWith', true, ...(message ? [] : [e.message]));
    $('go').disabled = false;
  }
};
$('url').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('go').click();
});
$('zipfile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  await loadLocalFile(f);
};

// ------------------------------------------------------------- presentation
// Everything below only reads/writes DOM state; the playback engine above
// stays untouched.

function setSession(title, host) {
  const bar = $('sessionBar');
  if (!bar) return;
  const name = title || tr('meta.default');
  bar.hidden = false;
  $('sessionTitle').textContent = name;
  $('sessionHost').textContent = host ? host.replace(/^https?:\/\//, '') : '';
  document.title = name + ' — Galex2x';
}

let saveMsg = null;

function setSaveStatus(key, kind = '', ...args) {
  saveMsg = { key, kind, args };
  renderSave();
}

function renderSave() {
  const el = $('saveStatus');
  if (!el || !saveMsg) return;
  const text = tr(saveMsg.key, ...saveMsg.args);
  el.textContent = text;
  const row = $('saveRow');
  row.classList.toggle('is-busy', saveMsg.kind === 'busy');
  row.classList.toggle('is-ok', saveMsg.kind === 'ok');
  row.classList.toggle('is-warn', saveMsg.kind === 'warn');
  row.classList.toggle('is-error', saveMsg.kind === 'error');
  if (saveMsg.kind === 'ok') toast(text, 'success');
  else if (saveMsg.kind === 'warn') toast(text, 'info');
  else if (saveMsg.kind === 'error') toast(text, 'error');
}

function updateBuffered() {
  const wrap = $('buffered');
  if (!wrap) return;
  if (!S.dur) {
    wrap.innerHTML = '';
    return;
  }
  const n = Math.ceil(S.dur / CHUNK);
  let html = '';
  for (let i = 0; i < n; i++) {
    const c = S.chunks.get(i);
    if (!c || c.gen !== S.gen || c.status !== 'ready') continue;
    const start = ((i * CHUNK) / S.dur) * 100;
    const width = Math.min(100, ((i * CHUNK + CHUNK) / S.dur) * 100) - start;
    html +=
      '<i style="inset-inline-start:' +
      start.toFixed(2) +
      '%;width:' +
      width.toFixed(2) +
      '%"></i>';
  }
  wrap.innerHTML = html;
}

function updateSeekTip(clientX) {
  const tip = $('seekTip');
  if (!tip) return;
  if (clientX == null) {
    tip.hidden = true;
    return;
  }
  const seek = $('seek');
  const rect = seek.getBoundingClientRect();
  if (!rect.width) return;
  const rtl = getComputedStyle(seek).direction === 'rtl';
  const offset = rtl ? rect.right - clientX : clientX - rect.left;
  const frac = Math.min(1, Math.max(0, offset / rect.width));
  tip.hidden = false;
  tip.textContent = fmt(frac * S.dur);
  tip.style.left = Math.min(rect.width - 14, Math.max(14, offset)) + 'px';
}

async function loadLocalFile(file) {
  if (!file) return;
  if (!/\.(zip|galex)$/i.test(file.name)) {
    setStatus('err.fileType', true);
    toast(tr('err.unsupportedFile'), 'error');
    return;
  }
  S.host = '';
  S.session = null;
  S.title = '';
  try {
    if (/\.galex$/i.test(file.name)) {
      const saved = await unpackClass(file);
      S.title = saved.title;
      await startFromFiles(saved.files, saved.light, true);
    } else await startFromZip(await file.arrayBuffer());
  } catch (err) {
    progress(null);
    setStatus('err.failedWith', true, err.message);
  }
}

// ------------------------------------------------------------------ toasts
function toast(message, kind = 'info', action = null) {
  const host = $('toasts');
  if (!host || !message) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind + (action ? ' has-action' : '');
  const icon = kind === 'success' ? '#i-check' : kind === 'error' ? '#i-alert' : '#i-info';
  el.innerHTML =
    '<svg class="ico" aria-hidden="true"><use href="' + icon + '"/></svg><span></span>';
  el.querySelector('span').textContent = message;
  let killed = false;
  let timer = 0;
  const kill = () => {
    if (killed) return;
    killed = true;
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  };
  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = action.label;
    btn.onclick = (e) => {
      e.stopPropagation();
      clearTimeout(timer);
      action.onClick(btn);
    };
    el.appendChild(btn);
  }
  el.addEventListener('click', kill);
  timer = setTimeout(kill, action ? 12000 : kind === 'error' ? 6500 : 4200);
  host.appendChild(el);
}

// ------------------------------------------------------------------ theme
const THEME_KEY = 'galex-theme';

function applyTheme(theme, persist = true) {
  const value = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = value;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = value;
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, value);
    } catch (e) {
      /* private mode */
    }
    if (IS_EXT) chrome.storage.local.set({ theme: value }).catch(() => {});
  }
  document
    .querySelectorAll('#themeSeg [data-theme]')
    .forEach((b) => b.classList.toggle('on', b.dataset.theme === value));
}

(function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch (e) {
    /* ignore */
  }
  if (saved === 'light' || saved === 'dark') applyTheme(saved, false);
  if (IS_EXT) {
    chrome.storage.local
      .get('theme')
      .then(({ theme }) => {
        if (theme === 'light' || theme === 'dark') applyTheme(theme, false);
      })
      .catch(() => {});
  }
})();

$('themeBtn').onclick = () =>
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');

$('themeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme]');
  if (b) applyTheme(b.dataset.theme);
});

// ---------------------------------------------------------------- settings
let settingsTimer;
function openSettings() {
  const modal = $('settings');
  clearTimeout(settingsTimer);
  modal.hidden = false;
  requestAnimationFrame(() => modal.classList.add('open'));
  $('settingsBtn').setAttribute('aria-expanded', 'true');
}
function closeSettings() {
  const modal = $('settings');
  if (modal.hidden) return;
  modal.classList.remove('open');
  $('settingsBtn').setAttribute('aria-expanded', 'false');
  settingsTimer = setTimeout(() => {
    modal.hidden = true;
  }, 200);
}
$('settingsBtn').onclick = openSettings;
$('settings').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) closeSettings();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSettings();
});
if (IS_EXT) {
  try {
    const version = chrome.runtime.getManifest().version;
    if (version) $('aboutVersion').textContent = tr('about.version', version);
  } catch (e) {
    /* manifest not available */
  }
}

// -------------------------------------------------------------- fullscreen
$('fsBtn').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (e) {
    /* the browser can refuse fullscreen */
  }
};
document.addEventListener('fullscreenchange', () => {
  $('fsBtn').classList.toggle('is-on', !!document.fullscreenElement);
  setTimeout(fitDeck, 80);
});

$('newBtn').onclick = () => location.reload();

// ------------------------------------------------------------- file drag in
function dragHasFiles(e) {
  return !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files'));
}
document.addEventListener('dragenter', (e) => {
  if (!dragHasFiles(e) || $('start').hidden) return;
  e.preventDefault();
  document.body.classList.add('is-drag');
});
document.addEventListener('dragover', (e) => {
  if (!dragHasFiles(e) || $('start').hidden) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});
document.addEventListener('dragleave', (e) => {
  if (e.relatedTarget === null) document.body.classList.remove('is-drag');
});
document.addEventListener('dragend', () => document.body.classList.remove('is-drag'));
document.addEventListener('drop', async (e) => {
  if (!dragHasFiles(e)) return;
  e.preventDefault();
  document.body.classList.remove('is-drag');
  if ($('start').hidden) return;
  const file =
    [...e.dataTransfer.files].find((f) => /\.(zip|galex)$/i.test(f.name)) ||
    e.dataTransfer.files[0];
  if (file) await loadLocalFile(file);
});

// Clear the error styling as soon as the user edits the URL.
$('url').addEventListener('input', () => {
  const row = $('statusRow');
  if (!row || !row.classList.contains('is-error')) return;
  clearStatus();
});

// ------------------------------------------------------------ small polish
// A short crossfade whenever the slide image actually changes.
$('slide').addEventListener('load', () => {
  const img = $('slide');
  img.classList.remove('fade-in');
  void img.offsetWidth;
  img.classList.add('fade-in');
});

// Surface audio decode failures instead of failing silently.
audio.addEventListener('error', () => {
  if (!S.playing || S.wantTime != null) return;
  toast(tr('note.audioError'), 'error');
});

// ------------------------------------------------------- loading + notes
let loadingMsg = null;
function setLoading(key, ...args) {
  loadingMsg = { key, args };
  const el = $('loading');
  if (!el) return;
  el.textContent = tr(key, ...args);
  el.hidden = false;
}
function hideLoading() {
  loadingMsg = null;
  const el = $('loading');
  if (el) el.hidden = true;
}

function updateSpeedLabels() {
  [...$('speeds').children].forEach((b) =>
    b.setAttribute('aria-label', tr('speed.aria', b.dataset.speed)),
  );
}

// ------------------------------------------------------------------ volume
const VOL_KEY = 'galex-volume';
const MUTE_KEY = 'galex-muted';

function readVolume() {
  let volume = 1;
  let muted = false;
  try {
    const v = localStorage.getItem(VOL_KEY);
    if (v != null && isFinite(+v)) volume = Math.min(1, Math.max(0, +v));
    muted = localStorage.getItem(MUTE_KEY) === '1';
  } catch (e) {
    /* storage unavailable */
  }
  return { volume, muted };
}

function persistVolume() {
  try {
    localStorage.setItem(VOL_KEY, String(audio.volume));
    localStorage.setItem(MUTE_KEY, audio.muted ? '1' : '0');
  } catch (e) {
    /* ignore */
  }
  if (IS_EXT) {
    chrome.storage.local.set({ volume: audio.volume, muted: audio.muted }).catch(() => {});
  }
}

function syncVolumeUI() {
  const volume = audio.volume;
  const muted = audio.muted || volume === 0;
  const btn = $('muteBtn');
  if (btn) {
    btn.classList.toggle('is-muted', muted);
    btn.classList.toggle('is-low', !muted && volume < 0.5);
    const label = muted ? tr('volume.unmute') : tr('volume.mute');
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }
  const fill = $('volFill');
  if (fill) fill.style.width = (muted ? 0 : volume * 100) + '%';
  const slider = $('volume');
  if (slider && document.activeElement !== slider) slider.value = String(Math.round(volume * 100));
}

(function initVolume() {
  const { volume, muted } = readVolume();
  audio.volume = volume;
  audio.muted = muted;
  syncVolumeUI();
  if (IS_EXT) {
    chrome.storage.local
      .get(['volume', 'muted'])
      .then((o) => {
        if (!o) return;
        if (typeof o.volume === 'number') audio.volume = Math.min(1, Math.max(0, o.volume));
        if (typeof o.muted === 'boolean') audio.muted = o.muted;
        syncVolumeUI();
      })
      .catch(() => {});
  }
})();

$('volume').addEventListener('input', (e) => {
  audio.volume = Math.min(1, Math.max(0, +e.target.value / 100));
  audio.muted = false;
  syncVolumeUI();
  persistVolume();
});
$('volume').addEventListener('pointermove', (e) => {
  const tip = $('volTip');
  const rect = $('volume').getBoundingClientRect();
  if (!tip || !rect.width) return;
  const offset = Math.min(rect.width, Math.max(0, e.clientX - rect.left));
  tip.hidden = false;
  tip.textContent = Math.round((offset / rect.width) * 100) + '%';
  tip.style.left = Math.min(rect.width - 12, Math.max(12, offset)) + 'px';
});
$('volume').addEventListener('pointerleave', () => {
  $('volTip').hidden = true;
});
$('muteBtn').onclick = () => {
  if (audio.muted) {
    audio.muted = false;
    if (audio.volume === 0) audio.volume = 0.5;
  } else {
    audio.muted = true;
  }
  syncVolumeUI();
  persistVolume();
};
audio.addEventListener('volumechange', syncVolumeUI);

// ---------------------------------------------------------------- language
function applyLanguage() {
  I.apply();
  renderConn();
  renderStatus();
  if (saveMsg) renderSave();
  updateSaveSize();
  updatePrep();
  updateBuffered();
  syncPlayBtn();
  syncVolumeUI();
  updateSpeedLabels();
  updateSkipLabels();
  setNotesCollapsed($('notesPanel').classList.contains('is-collapsed'));
  if (loadingMsg) setLoading(loadingMsg.key, ...loadingMsg.args);
  if (!$('player').hidden && S.info) updateUI(currentTime());
  if (IS_EXT) {
    try {
      const version = chrome.runtime.getManifest().version;
      if (version) $('aboutVersion').textContent = tr('about.version', version);
    } catch (e) {
      /* manifest not available */
    }
  }
}

document
  .querySelectorAll('#langSeg [data-lang]')
  .forEach((x) => x.classList.toggle('on', x.dataset.lang === I.lang));
$('langSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-lang]');
  if (!b) return;
  I.setLang(b.dataset.lang);
  document
    .querySelectorAll('#langSeg [data-lang]')
    .forEach((x) => x.classList.toggle('on', x.dataset.lang === b.dataset.lang));
  applyLanguage();
});
