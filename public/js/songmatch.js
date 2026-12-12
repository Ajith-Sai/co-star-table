/* Matching a film to its soundtrack, and finding the hook inside a 30-second preview. Pure functions: they run in the browser (songs.js) and in tests.
   A result from Apple's search counts only when the album is the film: its name is the film's title plus harmless decoration
   ("(Original Motion Picture Soundtrack)", "(Telugu)", "Part 1"), or a single named for the film ("Naa Ready (From "Leo")").
   "Dil Chahta Hai" is not "Dil". Year, language and music director then decide between look-alikes. */
(function (root) {
'use strict';
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clean = s => fold(s).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(w => ({ii: '2', iii: '3', iv: '4'}[w] || w)).join(' ');
/* words that may sit around the title in an album name without making it another film */
const DECOR = new Set(('original motion picture soundtrack score ost from the film movie music songs song jukebox single ep album deluxe edition version ' +
  'telugu tamil hindi kannada malayalam dubbed bgm background official audio complete full vol volume theme').split(' '));
const NOISE = /\b(bgm|theme|instrumental|karaoke|score|background|jukebox|mashup|remix|lofi|lo fi|reprise|trailer|dialogue|promo)\b/;

/* every way the film's title may be written on Apple Music, as lists of words */
function forms(f) {
  const out = [], add = (t, base) => { const c = clean(t); if (c && c.replace(/ /g, '').length >= 2 && !out.some(o => o.key === c.replace(/ /g, ''))) out.push({key: c.replace(/ /g, ''), words: c.split(' '), base}); };
  add(f.t, 3);
  for (const a of f.alt || []) add(a, 3);
  [f.t, ...(f.alt || [])].forEach(t => {
    const main = String(t).split(/\s*[:\-–—]\s+/)[0], c = clean(main);
    if (main !== t && (c.replace(/ /g, '').length >= 5 || /\d/.test(c)) && c !== 'the') add(main, 2);
    const noThe = clean(t).replace(/^the /, '');
    if (noThe !== clean(t) && noThe.replace(/ /g, '').length >= 4) add(noThe, 2);
  });
  return out;
}
/* where the title sits inside the album's words: [first word, last word], spaces ignored ("Hanu Man" is "Hanuman") */
function locate(words, key) {
  for (let i = 0; i < words.length; i++) {
    let acc = '';
    for (let j = i; j < words.length; j++) { acc += words[j]; if (acc === key) return [i, j]; if (acc.length >= key.length || !key.startsWith(acc)) break; }
  }
  return null;
}
/* the film's own words and the other words an album may carry */
function leftover(rest, own) {
  const s = ' ' + rest.join(' ') + ' ';
  return s.replace(/ (part|chapter) (1|one) /g, ' ').split(' ').filter(w => w && !DECOR.has(w) && !own.has(w) && !/^(19|20)\d\d$/.test(w));
}
/* Judge one collection (album or single). Returns {s, kind} or null. */
function judge(ctx, c) {
  const words = clean(c.collectionName || c.collectionCensoredName || '').split(' ').filter(Boolean);
  if (!words.length) return null;
  const own = ctx.own;
  let best = null;
  for (const form of ctx.forms) {
    const at = locate(words, form.key); if (!at) continue;
    const before = words.slice(0, at[0]), after = words.slice(at[1] + 1);
    let kind = null, s;
    if (!leftover([...before, ...after], own).length) { kind = 'album'; s = form.base; }
    else {
      /* a single: Song (From "Film") */
      let k = before.length - 1; if (before[k] === 'movie' || before[k] === 'film') k -= 2;
      if (before[k] === 'from' && !leftover(after, own).length) { kind = 'single'; s = form.base - 2; }
    }
    if (kind && (!best || s > best.s)) best = {s, kind};
  }
  if (!best) return null;
  let s = best.s;
  const name = ' ' + words.join(' ') + ' ', genre = clean(c.primaryGenreName || '');
  if (/ (soundtrack|ost|score) /.test(name)) s += 2;
  if (/ telugu /.test(name)) s += 1; else if (/ (tamil|hindi|kannada|malayalam) /.test(name)) s -= 1;
  if (/\btelugu\b/.test(genre)) s += 3; else if (/\b(tamil|kannada|malayalam)\b/.test(genre)) s += 1; else if (/\b(bollywood|hindi)\b/.test(genre)) s -= 6;
  const y = +String(c.releaseDate || '').slice(0, 4), fy = +ctx.y;
  if (y && fy) { const d = Math.abs(y - fy); s += d <= 1 ? 2 : d === 2 ? 1 : d > 3 ? -3 : 0; }
  if (ctx.md && clean(c.artistName || '').includes(ctx.md)) s += 2;
  const need = ctx.short ? 3 : 1;          // a very short title ("Dil") needs more than the title to go on
  return s >= need ? {s, kind: best.kind} : null;
}

/* What the matcher needs to know about a film. people and films come from Engine.D. */
function context(D, f) {
  const fs = forms(f), md = (f.m || []).map(i => D.people[i]).find(p => p && p.role === 'M');
  const own = new Set(); [f.t, ...(f.alt || [])].forEach(t => clean(t).split(' ').forEach(w => own.add(w)));
  return {forms: fs, own, y: f.y, md: md ? clean(md.name) : '', mdName: md ? md.name : '', short: fs.length ? fs[0].key.length <= 4 : false, title: f.t};
}
/* the search words, best first: the title, then the title with the music director, then other spellings */
function terms(ctx) {
  const t = [ctx.title];
  if (ctx.mdName) t.push(ctx.title + ' ' + ctx.mdName);
  ctx.forms.forEach(f => { const w = f.words.join(' '); if (!t.includes(w)) t.push(w); });
  return t;
}

/* From a pile of search results: the albums that are the film (best first) and singles named for it. */
function rank(ctx, results) {
  const albums = new Map(), singles = [];
  results.forEach((r, order) => {
    if (!r) return;
    const j = judge(ctx, r); if (!j) return;
    if (r.wrapperType === 'track' || r.kind === 'song') {
      if (!r.previewUrl) { if (j.kind === 'album' && r.collectionId && !albums.has(r.collectionId)) albums.set(r.collectionId, {id: r.collectionId, s: j.s, order, name: r.collectionName}); return; }
      if (j.kind === 'single') singles.push({s: j.s, order, track: r});
      else if (r.collectionId) { const a = albums.get(r.collectionId); if (!a || a.s < j.s) albums.set(r.collectionId, {id: r.collectionId, s: j.s, order, name: r.collectionName}); }
    } else if (r.collectionId && j.kind === 'album') {
      const a = albums.get(r.collectionId); if (!a || a.s < j.s) albums.set(r.collectionId, {id: r.collectionId, s: j.s, order, name: r.collectionName});
    }
  });
  return {
    albums: [...albums.values()].sort((a, b) => b.s - a.s || a.order - b.order),
    singles: singles.sort((a, b) => b.s - a.s || a.order - b.order).map(x => x.track)
  };
}
/* the playable songs of one album, songs before score pieces, in track order */
function playable(tracks) {
  const t = (tracks || []).filter(r => r && r.previewUrl && (r.wrapperType === 'track' || r.kind === 'song'));
  t.sort((a, b) => (+a.discNumber || 1) - (+b.discNumber || 1) || (+a.trackNumber || 0) - (+b.trackNumber || 0));
  const songs = t.filter(r => !NOISE.test(clean(r.trackName))), rest = t.filter(r => NOISE.test(clean(r.trackName)));
  return [...songs, ...rest];
}

/* The hook: the loudest stretch of the preview, because the chorus is where the whole band and the singer come in; an intro is quiet.
   ch is the mono samples, rate their sample rate, clip the length to play in seconds. Returns where to start, in seconds. */
function hookStart(ch, rate, clip) {
  const hop = Math.max(1, Math.round(rate * 0.25)), n = Math.floor(ch.length / hop), e = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = i * hop; k < (i + 1) * hop; k += 4) { s += ch[k] * ch[k]; c++; } e[i] = Math.sqrt(s / c); }
  const w = Math.round(clip / 0.25); if (n <= w) return 0;
  const pre = new Float64Array(n + 1); for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + e[i];
  let bestI = 0, bestV = -1;
  for (let i = 0; i + w <= n; i++) {
    let v = (pre[i + w] - pre[i]) / w;
    if (i * 0.25 < 2) v *= 0.85;                      // the first seconds are usually the intro
    if (v > bestV) { bestV = v; bestI = i; }
  }
  return Math.max(0, bestI * 0.25 - 0.25);           // a hair early, so the first beat is not clipped
}

const api = {clean, forms, locate, judge, context, terms, rank, playable, hookStart, NOISE};
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SongMatch = api;
})(typeof self !== 'undefined' ? self : this);
