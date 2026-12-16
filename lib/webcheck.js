'use strict';
/* Live check on the English Wikipedia: are these two people both in this film?
   Used by the server when our own film list says "no" (or does not know the film), before the table is told the verdict.
   Only the cast and the infobox director / music lines of an article are read (tools/wikiparse.js), so a name that is merely
   mentioned in the plot or the reviews never counts. Wikipedia text is CC BY-SA 4.0; only the yes/no fact and a link are kept.

   run({title, year, q, people: [{name, targets}, {name, targets}]}) -> {st, pg, url, a, b, n}
     st  'yes' both found in the film's article, 'no' the article was read and one or both are missing, 'unk' could not be settled
     pg  the article's title, url its address, a / b  1 or 0 for the first / second person, n a short reason for 'unk' / 'no'
   title+year name a film from our list; q is what a player typed for a film we do not list. */
const fs = require('fs'), path = require('path');
const {parseCast, parseCrew, filmTitle, bareName} = require('../tools/wikiparse.js');
const {clean, titleKeys, alikeKeys, nameCompat, ALIAS, lev} = require('../tools/titlekey.js');

const UA = 'CoStarTable/1.0 (https://co-star-table.onrender.com; https://github.com/Ajith-Sai/co-star-table) node-fetch';
const HOST = 'https://en.wikipedia.org';

/* Card name -> the Wikipedia link names the importer matched it to (written by tools/wiki-import.js). Optional file. */
function loadTargets(file) {
  const out = new Map();
  try { fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).forEach(l => { const [n, t] = l.split('|'); if (n && t) out.set(n, t.split(';').filter(Boolean)); }); } catch (e) {}
  return out;
}
const NAMES_FILE = path.join(__dirname, 'wiki-names.txt');

/* Telugu release name -> the Tamil film it is: [{key, title, year}] (written by tools/deck-extras.js from tools/telugu-titles.txt).
   The Tamil films are not in our deck any more, so two Telugu actors who shared one are checked here, and players name the film by the Telugu name they know. */
function loadDubbed(file) {
  const out = [];
  try { fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).forEach(l => { const [n, t, y] = l.split('|'); if (n && t && +y) out.push({keys: titleKeys(n), title: t, year: +y}); }); } catch (e) {}
  return out;
}
const DUBBED_FILE = path.join(__dirname, 'dubbed-names.txt');

/* Tamil films with two or more Telugu cards: [{keys, title, year, names}] (written by tools/trim-deck.js from the merged IMDb, Wikidata and Wikipedia casts). */
function loadOther(file) {
  const out = [];
  try {
    fs.readFileSync(file, 'utf8').split('\n').filter(l => l && l[0] !== '#').forEach(l => {
      const [t, y, who, alt] = l.split('|'); if (!t || !who) return;
      out.push({keys: [...new Set([t, ...String(alt || '').split(';').filter(Boolean)].flatMap(titleKeys))], title: t, year: +y || 0, names: new Set(who.split(';').filter(Boolean))});
    });
  } catch (e) {}
  return out;
}
const OTHER_FILE = path.join(__dirname, 'other-films.txt');

const tokens = s => clean(s).split(' ').filter(Boolean);
/* Is this person in the parsed article? Exact names, the card's known Wikipedia names and aliases; a 2+ word card name may also sit inside a longer name. */
function personIn(person, cast) {
  const want = new Set([person.name, ...(ALIAS[person.name] || [])].map(clean));
  const targets = new Set((person.targets || []).map(clean));
  const multi = tokens(person.name).length >= 2;
  for (const l of cast.links) {
    const b = clean(bareName(l.target));
    if (want.has(b) || targets.has(clean(l.target)) || targets.has(b)) return true;
    if (multi && nameCompat(person.name, bareName(l.target))) return true;
  }
  for (const n of cast.names) { if (want.has(clean(n))) return true; }
  return false;
}

/* Every deck card found in a parsed article, in the order the article lists them (the lead comes first).
   all: [{id, name, targets}] for the whole deck. Same name rules as personIn. */
function castIds(all, cast) {
  const ms = all.map(p => ({id: p.id, want: new Set([p.name, ...(ALIAS[p.name] || [])].map(clean)), targets: new Set((p.targets || []).map(clean)), multi: tokens(p.name).length >= 2, name: p.name}));
  const out = [], seen = new Set();
  for (const l of cast.links) {
    const bare = bareName(l.target), b = clean(bare), t = clean(l.target);
    for (const m of ms) if (!seen.has(m.id) && (m.want.has(b) || m.targets.has(t) || m.targets.has(b) || (m.multi && nameCompat(m.name, bare)))) { seen.add(m.id); out.push(m.id); }
  }
  for (const n of cast.names) { const c = clean(n); for (const m of ms) if (!seen.has(m.id) && m.want.has(c)) { seen.add(m.id); out.push(m.id); } }
  return out;
}

/* Is this article title close enough to the title we are after? Spelling slips pass. */
function titleClose(want, title) {
  const wk = titleKeys(want), tk = titleKeys(filmTitle(title));
  for (const a of wk) for (const b of tk) {
    if (a === b || alikeKeys(a, b)) return true;
    if (Math.min(a.length, b.length) >= 5 && lev(a, b, Math.ceil(Math.max(a.length, b.length) / 5)) <= Math.ceil(Math.max(a.length, b.length) / 5)) return true;
  }
  return false;
}
const looksLikeFilm = r => /\bfilm\)\s*$/i.test(r.title) || /\bfilm\b/i.test(String(r.snippet || '').replace(/<[^>]+>/g, ''));

function create(opts = {}) {
  const doFetch = opts.fetch || globalThis.fetch, base = opts.api || process.env.WIKI_API || HOST + '/w/api.php';
  const timeout = opts.timeout || 5000, maxBusy = opts.maxBusy || 6, ttl = opts.ttl || 6 * 3600 * 1000;
  const urlFor = t => HOST + '/wiki/' + encodeURIComponent(String(t).replace(/ /g, '_')).replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%28/g, '(').replace(/%29/g, ')');
  const cache = new Map(); let busy = 0;
  const remember = (k, v) => { if (cache.size > 300) cache.delete(cache.keys().next().value); cache.set(k, {t: Date.now(), v}); return v; };
  const recall = k => { const c = cache.get(k); return c && Date.now() - c.t < ttl ? c.v : null; };

  async function api(params) {
    const url = base + '?' + new URLSearchParams({format: 'json', formatversion: '2', ...params}).toString();
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await doFetch(url, {headers: {'User-Agent': UA, 'Accept': 'application/json'}, signal: ctl.signal});
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally { clearTimeout(timer); }
  }
  async function search(query) {
    const key = 's|' + query, hit = recall(key); if (hit) return hit;
    const j = await api({action: 'query', list: 'search', srsearch: query, srnamespace: '0', srlimit: '8', srinfo: 'suggestion', srprop: 'snippet', srenablerewrites: '1'});
    const q = j.query || {};
    const v = {hits: (q.search || []).map(r => ({title: r.title, snippet: r.snippet || ''})), suggestion: (q.searchinfo || {}).suggestion || ''};
    return v.hits.length ? remember(key, v) : v;                 // an empty answer is not kept: the article may be written an hour from now
  }
  /* title -> {links, names} for up to 5 articles in one request */
  async function casts(titles) {
    const out = new Map(), need = [];
    for (const t of titles) { const c = recall('p|' + t); if (c) out.set(t, c); else need.push(t); }
    if (need.length) {
      const j = await api({action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: need.join('|')});
      const q = j.query || {}, back = new Map((q.redirects || []).map(r => [r.to, r.from]));
      for (const p of q.pages || []) {
        const r = p.revisions && p.revisions[0], text = r && r.slots && r.slots.main && r.slots.main.content;
        if (!text || /^\s*#redirect/i.test(text)) continue;
        const c = parseCast(text), k = parseCrew(text);
        const v = {title: p.title, links: [...c.links, ...k.links], names: [...c.names, ...k.names]};
        remember('p|' + p.title, v);
        out.set(p.title, v); if (back.has(p.title)) out.set(back.get(p.title), v);
      }
    }
    return out;
  }

  const alias = new Set();                 // article titles found only because their text names the typed title
  const squeezeKey = x => titleKeys(x)[0] || '';
  const dubbed = opts.dubbed || loadDubbed(DUBBED_FILE);
  /* A Telugu release name, spelling slips forgiven ("Policeodu" -> Theri 2016). Two films can share a Telugu name, so every one is returned. */
  const dubbedFor = typed => { const tk = titleKeys(typed); return dubbed.filter(d => tk.some(a => d.keys.some(b => alikeKeys(a, b)))); };
  const other = opts.other || loadOther(OTHER_FILE);
  /* A film the player typed that is on our list of dubbed Tamil films with both cards in it. Only typed films: a film we list in the deck is not looked up here. */
  function otherHit(job) {
    if (job.title || !job.q) return null;
    const [pa, pb] = job.people, wants = [...dubbedFor(String(job.q)).map(d => ({title: d.title, year: d.year})), {title: String(job.q), year: 0}];
    for (const w of wants) {
      const wk = titleKeys(w.title);
      for (const e of other) if (e.names.has(pa.name) && e.names.has(pb.name) && (!w.year || !e.year || Math.abs(w.year - e.year) <= 1) && wk.some(a => e.keys.some(b => a === b || alikeKeys(a, b)))) return e;
    }
    return null;
  }
  /* A link to the film on IMDb, whose full cast and crew page the table can open. IMDb does not allow programs to read its pages, so this only searches there. */
  function imdbLink(job) {
    const known = !job.title && job.q ? dubbedFor(String(job.q))[0] : null;
    const q = job.title ? `${job.title} ${job.year || ''}` : known ? `${known.title} ${known.year}` : String(job.q || '');
    return q.trim().length >= 2 ? 'https://www.imdb.com/find/?s=tt&q=' + encodeURIComponent(q.trim()) : '';
  }
  async function candidates(job) {
    if (!job.title && job.q) {
      const known = dubbedFor(String(job.q)), found = [];
      for (const d of known.slice(0, 2)) for (const t of await candidates({title: d.title, year: d.year})) if (!found.includes(t)) found.push(t);
      if (found.length) return found.slice(0, 4);
    }
    if (job.title) {
      const s = await search(`${job.title} ${job.year || ''} film`.trim());
      const ok = s.hits.filter(r => titleClose(job.title, r.title) && (looksLikeFilm(r) || /\(.*film\)/i.test(r.title)));
      const yr = r => { const m = /\((\d{4})\b[^)]*\)\s*$/.exec(r.title); return m ? +m[1] : 0; };
      for (let i = ok.length - 1; i >= 0; i--) if (job.year && yr(ok[i]) && Math.abs(yr(ok[i]) - job.year) > 1) ok.splice(i, 1);   // "Vikram (2022 film)" is not the 1986 Vikram
      ok.sort((x, y) => (job.year && x.title.includes(String(job.year)) ? 0 : 1) - (job.year && y.title.includes(String(job.year)) ? 0 : 1));
      return ok.slice(0, 4).map(r => r.title);
    }
    const typed = String(job.q || '').trim(); if (typed.length < 2) return [];
    let s = await search(typed + ' film'), pool = s.hits.filter(r => looksLikeFilm(r) && titleClose(typed, r.title));
    if (!pool.length && s.suggestion) { const s2 = await search(s.suggestion.replace(/<[^>]+>/g, '') + ' film'); pool = s2.hits.filter(r => looksLikeFilm(r) && titleClose(s.suggestion.replace(/<[^>]+>/g, ''), r.title)); }
    /* A Tamil film is known in Telugu by another name ("Aparichitudu" is "Anniyan"). Its article does not carry that title, but its text names it. */
    const tk = squeezeKey(typed), said = tk.length >= 5 ? s.hits.filter(r => !pool.includes(r) && looksLikeFilm(r) && squeezeKey(String(r.snippet || '').replace(/<[^>]+>/g, '')).includes(tk)) : [];
    said.forEach(r => alias.add(r.title));
    return [...pool, ...said].slice(0, 5).map(r => r.title);
  }

  async function lookup(job) {
    const [pa, pb] = job.people, hit = otherHit(job);
    if (hit) return {st: 'yes', pg: `${hit.title} (${hit.year})`, url: '', src: 'list', a: 1, b: 1, n: '', cast: (job.all || []).filter(p => hit.names.has(p.name)).map(p => p.id).slice(0, 14)};
    const titles = await candidates(job);
    if (!titles.length) return {st: 'unk', pg: '', url: '', a: -1, b: -1, n: 'No Wikipedia article found for that film.'};
    const got = await casts(titles);
    const onlyByName = titles.every(t => alias.has(t));          // every candidate was found by its text, not its title
    let best = null;
    for (const t of titles) {
      const c = got.get(t); if (!c) continue;
      const readable = c.links.length + c.names.length >= 2;
      const a = personIn(pa, c) ? 1 : 0, b = personIn(pb, c) ? 1 : 0;
      const r = {st: a && b ? 'yes' : readable ? 'no' : 'unk', pg: c.title, url: urlFor(c.title), a: readable || a ? a : -1, b: readable || b ? b : -1, n: readable ? '' : 'That article has no readable cast list.', cast: job.all ? castIds(job.all, c).slice(0, 14) : []};
      if (alias.has(t) && r.st !== 'yes' && !onlyByName) continue;   // a film that merely names the typed title only counts when it settles the question
      if (!best || (r.st === 'yes' && best.st !== 'yes') || (r.st !== 'yes' && best.st !== 'yes' && r.a + r.b > best.a + best.b)) best = r;
      if (r.st === 'yes') break;
    }
    return best || {st: 'unk', pg: '', url: '', a: -1, b: -1, n: 'Could not read the Wikipedia article.'};
  }

  /* Never throws: any failure becomes an 'unk' answer, so a game is never stuck waiting. */
  async function run(job) {
    if (busy >= maxBusy) return {st: 'unk', pg: '', url: '', a: -1, b: -1, im: imdbLink(job), n: 'The web check is busy. Try again in a moment.'};
    busy++;
    try {
      return await Promise.race([lookup(job).then(r => Object.assign(r, {im: imdbLink(job)})), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), (opts.total || 9000)).unref())]);
    } catch (e) {
      return {st: 'unk', pg: '', url: '', a: -1, b: -1, im: imdbLink(job), n: e && e.message === 'timeout' ? 'Wikipedia took too long to answer.' : 'Could not reach Wikipedia.', err: String(e && e.message || e)};
    } finally { busy--; }
  }
  return {run, urlFor};
}

module.exports = {create, personIn, castIds, titleClose, loadTargets, loadOther, NAMES_FILE};
