/* Song clips. After a correct answer the site finds a preview of a song from that film and plays the first 10 seconds inside the page.
   Previews come from Apple's public search service (itunes.apple.com/search) and play straight from Apple's servers.
   No button press is needed during a game: the first tap anywhere on the page unlocks sound for the rest of the visit. */
(function () {
'use strict';
const {clean} = Search;
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const audio = new Audio(); audio.preload = 'auto';
const $ = s => document.querySelector(s);
const CLIP_MS = 10000, FADE_IN_MS = 300, FADE_OUT_MS = 1500, VOL = 0.85;
let enabled = lsGet('costar-songs') !== 'off', unlocked = false, seen, cur = null, hideT = 0, pending = null, clipT = 0;
const cache = new Map();

/* ----- unlock sound on the first tap, using a silent clip, so later plays need no gesture ----- */
function silentWav() {
  const n = 800, b = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], {type: 'audio/wav'}));
}
function unlock() {
  if (unlocked) return;
  try {
    audio.muted = true; audio.src = silentWav();
    const p = audio.play();
    const done = () => { audio.pause(); audio.muted = false; unlocked = true; if (pending) { const t = pending, m = cur; pending = null; audio.volume = 0; audio.src = t.url; audio.play().then(() => { if (m && cur === m) runClip(m); }).catch(() => {}); } };
    if (p && p.then) p.then(done, () => { audio.muted = false; }); else done();
  } catch (e) { audio.muted = false; }
}
['pointerdown', 'keydown', 'touchend'].forEach(ev => document.addEventListener(ev, unlock, {capture: true, passive: true}));

/* ----- finding a clip ----- */
const OST = /original (motion picture )?soundtrack|original score|\bost\b/;
function rank(f, results) {
  const ct = ' ' + clean(f.t) + ' ', ft = clean(f.t), hasNum = /\d/.test(ft), out = [];
  results.forEach((r, order) => {
    if (!r.previewUrl) return;
    const cc = ' ' + clean(r.collectionName || '') + ' ', k = cc.indexOf(ct);
    if (k < 0) return;
    const next = cc.slice(k + ct.length).split(' ')[0] || '';
    if (!hasNum && /^(\d+|ii|iii|iv|v|vi)$/.test(next)) return; /* "Arya 2" is not "Arya" */
    let s = 0;
    if (OST.test(cc)) s += 3;
    if (cc.trim().startsWith(ft)) s += 2;
    if (/ single | ep /.test(cc + ' ')) s -= 1;
    const y = +String(r.releaseDate || '').slice(0, 4), fy = +f.y;
    if (y && fy && Math.abs(y - fy) <= 1) s += 1;
    out.push({s, order, url: r.previewUrl, title: r.trackName || 'Song', album: r.collectionName || '', artist: r.artistName || '', art: (r.artworkUrl100 || '').replace(/^http:/, 'https:')});
  });
  if (!out.length) return [];
  const top = Math.max(...out.map(o => o.s));
  return out.filter(o => o.s === top).sort((a, b) => a.order - b.order);
}
async function ask(f, country) {
  const u = new URL('https://itunes.apple.com/search');
  u.searchParams.set('term', f.t); u.searchParams.set('country', country); u.searchParams.set('media', 'music'); u.searchParams.set('entity', 'song'); u.searchParams.set('limit', '40');
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 7000);
  try { const r = await fetch(u, {signal: ctl.signal}); if (!r.ok) throw new Error('http ' + r.status); return (await r.json()).results || []; }
  finally { clearTimeout(t); }
}
async function lookup(f) {
  if (cache.has(f.i)) return cache.get(f.i);
  let list = [], failed = false;
  for (const country of ['IN', 'US']) {
    try { list = rank(f, await ask(f, country)); if (list.length) break; } catch (e) { failed = true; }
  }
  if (!list.length && failed) return [];      /* network trouble: do not remember the miss */
  cache.set(f.i, list); return list;
}

/* ----- playing ----- */
function showBar(tr, f) {
  const bar = $('#songbar'); if (!bar) return;
  $('#song-title').textContent = tr.title;
  $('#song-sub').textContent = Engine.filmLabel(f) + (tr.artist ? ' · ' + tr.artist : '');
  const img = $('#song-art'); if (tr.art) { img.src = tr.art; img.hidden = false; } else img.hidden = true;
  $('#song-prog').style.width = '0';
  bar.hidden = false; clearTimeout(hideT);
}
function toast(text) {
  const bar = $('#songbar'); if (!bar) return;
  $('#song-title').textContent = text; $('#song-sub').textContent = ''; $('#song-art').hidden = true; $('#song-prog').style.width = '0';
  bar.hidden = false; clearTimeout(hideT); hideT = setTimeout(() => { if (!cur) bar.hidden = true; }, 3500);
}
function stop() { clearInterval(clipT); cur = null; pending = null; try { audio.pause(); } catch (e) {} const bar = $('#songbar'); if (bar) bar.hidden = true; }
/* play only the first CLIP_MS of the preview, with a short fade in and out (iPhones ignore volume, so there it just starts and stops) */
function runClip(mine) {
  clearInterval(clipT);
  const t0 = Date.now();
  clipT = setInterval(() => {
    if (cur !== mine) { clearInterval(clipT); return; }
    const e = Date.now() - t0, left = CLIP_MS - e;
    if (left <= 0) { clearInterval(clipT); try { audio.pause(); } catch (err) {} cur = null; const p = $('#song-prog'); if (p) p.style.width = '100%'; hideT = setTimeout(() => { const b = $('#songbar'); if (b && !cur) b.hidden = true; }, 900); return; }
    try { audio.volume = Math.max(0, VOL * Math.min(1, e / FADE_IN_MS, left / FADE_OUT_MS)); } catch (err) {}
    const p = $('#song-prog'); if (p) p.style.width = Math.min(100, e / CLIP_MS * 100) + '%';
  }, 100);
}
async function play(f, salt = 0, force = false) {
  if (!enabled && !force) return;
  const mine = {}; cur = mine;
  const list = await lookup(f);
  if (cur !== mine) return;                    /* a newer song took over */
  if (!list.length) { cur = null; toast('No song clip found for ' + f.t); return; }
  const tr = list[(f.i + salt) % Math.min(list.length, 4)];
  showBar(tr, f);
  audio.muted = false; audio.volume = 0; audio.src = tr.url; audio.currentTime = 0;
  try { await audio.play(); if (cur === mine) runClip(mine); } catch (e) { if (cur === mine) { pending = tr; toast('Tap anywhere to hear ' + tr.title); unlocked = false; } }
}
audio.addEventListener('ended', () => { clearInterval(clipT); cur = null; hideT = setTimeout(() => { const b = $('#songbar'); if (b && !cur) b.hidden = true; }, 1200); });

/* the game calls this with every new view. The first view only arms it, so joining or reloading never replays an old song. */
function sync(V) {
  if (!V) return;
  if (seen === undefined) { seen = V.ev ? V.ev.id : 0; return; }
  if (V.ev && V.ev.id > seen) { seen = V.ev.id; if (V.ev.f >= 0) play(Engine.D.films[V.ev.f], V.ev.id); }
}
const reset = () => { seen = undefined; stop(); };

function setEnabled(on) {
  enabled = on; lsSet('costar-songs', on ? 'on' : 'off');
  const b = $('#songs-toggle'); if (b) { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? '♪ Songs on' : '♪ Songs off'; }
  if (!on) stop();
}
function wire() {
  const b = $('#songs-toggle'); if (b) { b.addEventListener('click', () => setEnabled(!enabled)); setEnabled(enabled); }
  const s = $('#song-stop'); if (s) s.addEventListener('click', stop);
}
window.Songs = {sync, reset, stop, wire, playFilm: f => play(f, 0, true), lookup, rank};
})();
