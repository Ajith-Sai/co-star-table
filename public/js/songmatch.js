/* Matching a film to its soundtrack, and finding the hook inside a 30-second preview. Pure functions: they run in the browser (songs.js) and in tests.
   A result from Apple's search counts only when the album is the film: its name is the film's title plus harmless decoration
   ("(Original Motion Picture Soundtrack)", "(Telugu)", "Part 1"), or a single named for the film ("Naa Ready (From "Leo")").
   "Dil Chahta Hai" is not "Dil". Year, language and music director then decide between look-alikes. */
(function (root) {
'use strict';
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clean = s => fold(s).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(w => ({ii: '2', iii: '3', iv: '4'}[w] || w)).join(' ');
/* Romanised Telugu is spelled every which way ("Arya", "Aarya"; "Bahubali", "Baahubali"): doubled letters collapse, th is t, w is v. */
const fuzz = w => w.replace(/(.)\1+/g, '$1').replace(/([bcdgjkpt])h/g, '$1').replace(/w/g, 'v');
/* words that may sit around the title in an album name without making it another film */
const DECOR_WORDS = ('original motion picture soundtrack score ost from the film movie music songs song jukebox single ep album deluxe edition version ' +
  'telugu tamil hindi kannada malayalam dubbed bgm background official audio complete full vol volume theme').split(' ');
const DECOR = new Set(DECOR_WORDS.map(fuzz));
const NOISE = /\b(bgm|theme|instrumental|karaoke|score|background|jukebox|mashup|remix|lofi|lo fi|reprise|trailer|dialogue|promo)\b/;

/* "Paiyaa (Awara)" is the film Paiyaa, released in Telugu as Awara. Brackets that hold a name (not a year or a language) give it. */
const NOT_A_NAME = /^(19|20)\d\d$|^(film|movie|telugu|tamil|hindi|kannada|malayalam|dubbed)$/;
const parens = t => [...String(t).matchAll(/\(([^)]*)\)/g)].map(m => m[1].trim()).filter(x => clean(x).replace(/ /g, '').length >= 4 && !NOT_A_NAME.test(clean(x)));
const bareTitle = t => { const b = String(t).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim(); return clean(b).replace(/ /g, '').length >= 2 ? b : ''; };
/* every way the film's title may be written on Apple Music, as lists of words */
function forms(f) {
  const tel = new Set((f.tel || []).map(clean));                                  // the Telugu release names of a dubbed film
  const out = [], add = (t, base, local) => {
    const c = clean(t), key = c.split(' ').map(fuzz).join(''), at = out.find(o => o.key === key);
    if (at) return;                                                                 // the same name written the same way: the first one stands (a Telugu name equal to the Tamil title does not make the Tamil album Telugu)
    if (c && key.length >= 2) out.push({key, words: c.split(' '), base, local: !!local});
  };
  add(f.t, 3);
  for (const a of f.alt || []) add(a, 3, tel.has(clean(a)));
  [f.t, ...(f.alt || [])].forEach(t => {
    const loc = tel.has(clean(t));
    /* "Paiyaa (Awara)": the Tamil title and the Telugu one are both names of the film */
    if (/\(/.test(t)) { const bare = bareTitle(t); if (bare) add(bare, 3); parens(t).forEach(p => add(p, 3, true)); }
    const main = String(t).split(/\s*[:\-–—]\s+/)[0], c = clean(main);
    if (main !== t && (c.replace(/ /g, '').length >= 5 || /\d/.test(c)) && c !== 'the') add(main, 2, loc);
    const noThe = clean(t).replace(/^the /, '');
    if (noThe !== clean(t) && noThe.replace(/ /g, '').length >= 4) add(noThe, 2, loc);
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
  const plain = clean(c.collectionName || c.collectionCensoredName || '').split(' ').filter(Boolean);
  if (!plain.length) return null;
  const words = plain.map(fuzz), own = ctx.own;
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
    if (kind && (!best || s > best.s)) best = {s, kind, local: !!form.local};
  }
  if (!best) return null;
  let s = best.s;
  const name = ' ' + plain.join(' ') + ' ', genre = clean(c.primaryGenreName || '');
  if (/ (soundtrack|ost|score) /.test(name)) s += 2;
  /* the language it is released in: Telugu first, then unlabelled, then another language (kept as a last resort) */
  const other = / (tamil|hindi|kannada|malayalam) /.test(name) || /\b(tamil|kannada|malayalam|bollywood|hindi)\b/.test(genre);
  const tier = / telugu /.test(name) || /\btelugu\b/.test(genre) ? 2 : other ? 0 : 1;
  /* A Tamil film released in Telugu (it has a Telugu name): only the Telugu release counts. The Tamil album, or an unlabelled one named after the Tamil title, is the wrong language. */
  if (ctx.dubbed && !(tier === 2 || (tier === 1 && best.local))) return null;
  if (/\b(bollywood|hindi)\b/.test(genre)) s -= 6;
  const y = +String(c.releaseDate || '').slice(0, 4), fy = +ctx.y;
  if (y && fy) { const d = Math.abs(y - fy); s += d <= 1 ? 2 : d === 2 ? 1 : d > 3 ? -3 : 0; }
  const mdHit = !!(ctx.md && clean(c.artistName || '').includes(ctx.md));
  if (mdHit) s += 2;
  if (ctx.dubbed && y && fy && Math.abs(y - fy) > 3 && !mdHit) return null;          // a dubbed film's Telugu album came out with it: the 1983 "Khaidi" is not Kaithi
  /* Without a Telugu label or the music director, a look-alike must at least be from the right years and look like a film soundtrack:
     "Mirai - Single" by a pop artist and a Japanese anime score are not the Telugu film Mirai. */
  if (tier < 2 && !mdHit) {
    if (y && fy && Math.abs(y - fy) > 3) return null;
    if (best.kind === 'album' && !/ (soundtrack|ost|score|from) /.test(name) && !/soundtrack/.test(genre)) return null;
  }
  const need = ctx.short ? 3 : 1;          // a very short title ("Dil") needs more than the title to go on
  return s >= need ? {s, kind: best.kind, tier} : null;
}

/* What the matcher needs to know about a film. people and films come from Engine.D. */
function context(D, f) {
  const fs = forms(f), md = (f.m || []).map(i => D.people[i]).find(p => p && p.role === 'M');
  const own = new Set(); [f.t, ...(f.alt || [])].forEach(t => clean(t).split(' ').forEach(w => own.add(fuzz(w))));
  const bare = bareTitle(f.t) || f.t, local = [...parens(f.t), ...(f.tel || [])].filter((x, i, a) => a.findIndex(y => clean(y) === clean(x)) === i && clean(x) !== clean(bare));   // other names the film is known by in Telugu
  return {forms: fs, own, y: f.y, md: md ? clean(md.name) : '', mdName: md ? md.name : '', short: fs.length ? fs[0].key.length <= 4 : false, title: bare, local, dubbed: local.length > 0};
}
/* the search words, best first: the title, then the title with the music director, then other spellings */
function terms(ctx) {
  const t = [ctx.title];
  if (ctx.mdName) t.push(ctx.title + ' ' + ctx.mdName);
  const seen = new Set(t.map(clean)), push = w => { if (!seen.has(clean(w))) { seen.add(clean(w)); t.push(w); } };
  (ctx.local || []).forEach(push);
  ctx.forms.forEach(f => push(f.words.join(' ')));
  return t;
}

/* From a pile of search results: the albums that are the film and singles named for it, each list best first (language, then score). */
function rank(ctx, results) {
  const albums = new Map(), singles = [], byBest = (x, y) => y.tier - x.tier || y.s - x.s || x.order - y.order;
  const put = (r, j, order) => { const a = albums.get(r.collectionId); if (!a || a.tier < j.tier || (a.tier === j.tier && a.s < j.s)) albums.set(r.collectionId, {id: r.collectionId, s: j.s, tier: j.tier, order, name: r.collectionName}); };
  results.forEach((r, order) => {
    if (!r) return;
    const j = judge(ctx, r); if (!j) return;
    const isTrack = r.wrapperType === 'track' || r.kind === 'song';
    if (j.kind === 'single') { if (isTrack && r.previewUrl) singles.push({s: j.s, tier: j.tier, order, track: r}); }
    else if (r.collectionId) put(r, j, order);
  });
  return {albums: [...albums.values()].sort(byBest), singles: singles.sort(byBest)};
}
/* Where to get songs from, best first: the album, or the singles when they are in a better language than any album. */
function sources(r) {
  const a = r.albums[0], s = r.singles[0];
  const tier = s && (!a || s.tier > a.tier) ? s.tier : null;
  const singles = s ? r.singles.filter(x => x.tier === s.tier).map(x => x.track) : [];
  const out = [];
  if (tier !== null) out.push({type: 'singles', tracks: singles});
  r.albums.slice(0, 2).forEach(x => out.push({type: 'album', id: x.id}));
  if (tier === null && singles.length) out.push({type: 'singles', tracks: singles});
  return out;
}
/* the best language tier on offer: 2 Telugu, 1 unlabelled, 0 another language, -1 nothing */
function topTier(r) { return Math.max(-1, r.albums.length ? r.albums[0].tier : -1, r.singles.length ? r.singles[0].tier : -1); }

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

const api = {clean, fuzz, forms, locate, judge, context, terms, rank, sources, topTier, playable, hookStart, NOISE};
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SongMatch = api;
})(typeof self !== 'undefined' ? self : this);
