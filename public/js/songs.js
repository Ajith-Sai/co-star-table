/* Song clips. After a correct answer the site finds a preview of a song from that film and plays 10 seconds of it inside the page, starting at the hook.
   Previews come from Apple's public search service (itunes.apple.com/search and /lookup). songmatch.js decides which album is the film and where the hook is.
   No button press is needed during a game: the first tap anywhere on the page unlocks sound for the rest of the visit. */
(function () {
'use strict';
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
    const done = () => { audio.pause(); audio.muted = false; unlocked = true; if (pending) { const t = pending, m = cur; pending = null; startAudio(t).then(() => { if (m && cur === m) runClip(m); }).catch(() => {}); } };
    if (p && p.then) p.then(done, () => { audio.muted = false; }); else done();
  } catch (e) { audio.muted = false; }
}
['pointerdown', 'keydown', 'touchend'].forEach(ev => document.addEventListener(ev, unlock, {capture: true, passive: true}));

/* ----- finding a clip ----- */
const FALLBACK_AT = 9;                         /* seconds into the preview, when the sound cannot be analysed */
async function ask(params, country, kind) {
  const u = new URL('https://itunes.apple.com/' + (kind || 'search'));
  for (const k in params) u.searchParams.set(k, params[k]);
  if (country) u.searchParams.set('country', country);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 7000);
  try { const r = await fetch(u, {signal: ctl.signal}); if (!r.ok) throw new Error('http ' + r.status); return (await r.json()).results || []; }
  finally { clearTimeout(t); }
}
const search = (term, entity, country) => ask({term, media: 'music', entity, limit: entity === 'song' ? '40' : '25'}, country);
const shape = r => ({url: r.previewUrl, title: r.trackName || 'Song', album: r.collectionName || '', artist: r.artistName || '', art: (r.artworkUrl100 || '').replace(/^http:/, 'https:')});
/* Songs of a film, best first. One round per storefront: what the title finds, then what the title plus its music director finds, then other spellings.
   If all that turns up is another language's release (Kannada, Tamil, Hindi), ask once more with "telugu" before settling for it. */
async function lookup(f) {
  if (cache.has(f.i)) return cache.get(f.i);
  const ctx = SongMatch.context(Engine.D, f), terms = SongMatch.terms(ctx);
  let list = [], failed = false, pool = [];
  const o = ctx.mdName ? 2 : 1, local = (ctx.local || []).slice(0, 2);                 // the Telugu name is asked for in the first round, so a dubbed film's Telugu album is not missed behind its Tamil one
  const rounds = [['IN', [['album', terms[0]], ['song', terms[0]], ...local.map(t => ['album', t])]], ['IN', ctx.mdName ? [['album', terms[1]]] : []], ['IN', terms.slice(o + local.length, o + local.length + 2).map(t => ['album', t])], ['US', [['album', terms[0]], ['song', terms[0]], ...local.slice(0, 1).map(t => ['album', t])]]];
  for (const [country, qs] of rounds) {
    if (!qs.length) continue;
    let got = await Promise.allSettled(qs.map(([e, t]) => search(t, e, country)));
    if (got.every(g => g.status === 'rejected')) { failed = true; continue; }
    pool = pool.concat(got.flatMap(g => g.status === 'fulfilled' ? g.value : []));
    let r = SongMatch.rank(ctx, pool);
    if (ctx.dubbed ? SongMatch.topTier(r) < 2 : SongMatch.topTier(r) === 0) {                 // a dubbed film needs its Telugu release; others settle for another language only after asking for Telugu once
      try {
        const more = [[terms[0] + ' telugu', 'song'], [terms[0] + ' telugu', 'album'], ...(ctx.dubbed ? [[ctx.local[0] + ' telugu', 'album'], [ctx.local[0], 'song']] : [])];
        pool = pool.concat(...await Promise.all(more.map(([t, e]) => search(t, e, country).catch(() => [])))); r = SongMatch.rank(ctx, pool);
      } catch (e) { failed = true; }
    }
    for (const src of SongMatch.sources(r)) {
      if (src.type === 'singles') { list = src.tracks.map(shape); break; }
      try {
        const tracks = SongMatch.playable(await ask({id: src.id, entity: 'song', limit: '60'}, country, 'lookup'));
        if (tracks.length) { list = tracks.map(shape); break; }
      } catch (e) { failed = true; }
    }
    if (list.length) break;
  }
  if (!list.length && failed) return [];      /* network trouble: do not remember the miss */
  cache.set(f.i, list); return list;
}

/* Fetch the preview, find its hook, and keep the sound ready to play from there. If the browser will not hand over the sound, play Apple's copy from a fixed point instead. */
async function prepare(tr) {
  if (tr.ready) return tr;
  tr.src = tr.url; tr.at = FALLBACK_AT;
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
    const buf = await fetch(tr.url, {signal: ctl.signal}).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); }).finally(() => clearTimeout(t));
    const blob = new Blob([buf], {type: 'audio/mp4'});
    try {
      const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const dec = await new Promise((res, rej) => { const c = new Ctx(1, 44100, 44100), p = c.decodeAudioData(buf.slice(0), res, rej); if (p && p.catch) p.catch(rej); });
      tr.at = SongMatch.hookStart(dec.getChannelData(0), dec.sampleRate, CLIP_MS / 1000);
    } catch (e) { /* cannot analyse: still play our copy, from the fixed point */ }
    tr.src = URL.createObjectURL(blob);
  } catch (e) { /* blocked or offline: play Apple's copy */ }
  tr.ready = true; return tr;
}
/* put a prepared clip in the player at its hook and start it */
function startAudio(tr) {
  return new Promise((resolve, reject) => {
    let done = false;
    const go = () => { if (done) return; done = true; audio.removeEventListener('loadedmetadata', go); try { if (tr.at > 0) audio.currentTime = tr.at; } catch (e) {} audio.play().then(resolve, reject); };
    audio.addEventListener('loadedmetadata', go);
    audio.muted = false; audio.volume = 0; audio.src = tr.src; audio.load();
    setTimeout(go, 4000);
  });
}

/* ----- playing ----- */
function showBar(tr, f) {
  const bar = $('#songbar'); if (!bar) return;
  $('#song-title').textContent = tr.title;
  $('#song-sub').textContent = Engine.filmShow(f) + (tr.artist ? ' · ' + tr.artist : '');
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
/* play CLIP_MS of the preview from wherever it was started, with a short fade in and out (iPhones ignore volume, so there it just starts and stops) */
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
  await prepare(tr);
  if (cur !== mine) return;
  try { await startAudio(tr); if (cur === mine) runClip(mine); } catch (e) { if (cur === mine) { pending = tr; toast('Tap anywhere to hear ' + tr.title); unlocked = false; } }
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
window.Songs = {sync, reset, stop, wire, playFilm: f => play(f, 0, true), lookup, prepare};
})();
