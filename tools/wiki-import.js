#!/usr/bin/env node
/* Adds Wikipedia cast data to the deck.

     node tools/wiki-import.js

   Reads the English Wikipedia through its public API (https://en.wikipedia.org/w/api.php), politely: one request at a time,
   a User-Agent that says who we are, and a pause between requests. The sandbox this site is built in cannot reach Wikipedia,
   so the GitHub workflow in .github/workflows/wiki.yml runs this.

   What it does:
   1. Lists the film articles in "Category:<year> Telugu-language films" and "<year> Tamil-language films" for 2000 to this year.
   2. Downloads their wikitext (50 articles per request) and keeps only the cast: the infobox "starring" line and the "Cast" section, plus the
      infobox "director" and "music" lines (see tools/wikiparse.js). Everything else in an article is ignored.
   3. Finds each deck card's Wikipedia link names. It matches the films we already know for that card to their articles, counts which
      link targets show up in those casts and keeps the ones whose name fits the card. So "Vijay" and "Vijay Sethupathi" stay apart.
   4. Writes tools/wiki-films.txt: every film that has two or more deck actors in its Wikipedia cast. Lines are "Title|year|Name;Name".
      tools/trim-deck.js merges it into the deck, together with the Wikidata and IMDb casts.
   5. Writes lib/wiki-names.txt (card -> Wikipedia link names, used by the live check on the site) and tools/wiki-report.txt: counts, which cards matched, and sample casts to check by eye.
   Wikipedia text is CC BY-SA 4.0. Only facts (who is in which film) are kept, as a small derived list. */
const fs = require('fs'), path = require('path');
const Engine = require('../public/js/engine.js');
const {titleKeys, nameCompat, clean, ALIAS} = require('./titlekey.js');
const {parseCast, parseCrew, filmTitle, bareName} = require('./wikiparse.js');

const API = process.env.WIKI_API || 'https://en.wikipedia.org/w/api.php';
const UA = 'CoStarTable/1.0 (https://co-star-table.onrender.com; https://github.com/Ajith-Sai/co-star-table) node-fetch';
const DECK = process.env.DECK_DIR || path.join(__dirname, '..', 'public', 'data');
const NAMES = process.env.WIKI_NAMES || path.join(__dirname, '..', 'lib', 'wiki-names.txt');
const TAMIL_OUT = process.env.WIKI_TAMIL || path.join(__dirname, 'wiki-tamil.txt');
const OUT = process.env.WIKI_OUT || path.join(__dirname, 'wiki-films.txt'), REP = process.env.WIKI_REPORT || path.join(__dirname, 'wiki-report.txt');
const THIS_YEAR = new Date().getFullYear();
const [Y0, Y1] = (process.env.WIKI_YEARS || `2000-${THIS_YEAR}`).split('-').map(Number);
const LANGS = (process.env.WIKI_LANGS || 'Telugu,Tamil').split(',');
const DELAY = +(process.env.WIKI_DELAY_MS || 250), BATCH = 50;
const MIN_PRECISION = 0.4;
const DENY = new Set(['Prabhas Sreenu', 'Srikanth (actor, born 1979)']);   // checked by hand: different people with a name that contains a card's name
const T0 = Date.now(), log = [];
const say = m => { const s = `[${((Date.now() - T0) / 1000).toFixed(0)}s] ${m}`; console.log(s); log.push(s); };
const writeReport = extra => fs.writeFileSync(REP, ['Wikipedia import report (' + new Date().toISOString().slice(0, 10) + ')',
  'Cast data from Wikipedia, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Only facts are kept.', '', ...log, '', ...(extra || [])].join('\n') + '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();

async function api(params) {
  const url = API + '?' + new URLSearchParams({format: 'json', formatversion: '2', maxlag: '10', ...params}).toString();
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {headers: {'User-Agent': UA, 'Accept-Encoding': 'gzip'}});
      if (res.ok) { const j = await res.json(); if (!(j.error && /maxlag|ratelimit/i.test(j.error.code || ''))) { await sleep(DELAY); return j; } }
      else if (![429, 500, 502, 503, 504].includes(res.status)) throw new Error(`HTTP ${res.status} for ${url.slice(0, 150)}`);
    } catch (e) { if (/^HTTP/.test(e.message) || attempt >= 6) throw e; }
    if (attempt >= 6) throw new Error('Gave up after repeated rate limits: ' + url.slice(0, 150));
    await sleep(Math.min(60000, 2000 * 2 ** attempt));
  }
}
async function categoryMembers(cat) {
  const out = []; let cont = {};
  for (;;) {
    const j = await api({action: 'query', list: 'categorymembers', cmtitle: 'Category:' + cat, cmnamespace: '0', cmlimit: '500', cmtype: 'page', ...cont});
    ((j.query || {}).categorymembers || []).forEach(m => out.push(m.title));
    if (!j.continue) return out; cont = j.continue;
  }
}
async function eachArticle(titles, fn) {
  for (let i = 0; i < titles.length; i += BATCH) {
    let cont = {};
    for (;;) {
      const j = await api({action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: titles.slice(i, i + BATCH).join('|'), ...cont});
      ((j.query || {}).pages || []).forEach(p => { const r = p.revisions && p.revisions[0]; const text = r && r.slots && r.slots.main && r.slots.main.content; if (text) fn(p.title, text); });
      if (!j.continue) break; cont = j.continue;
    }
  }
}

(async () => {
  // The deck as it stands: who the cards are, and the films we already know for each (they anchor the matching)
  const D = Engine.loadData(['people.txt', 'films1.txt', 'films2.txt', 'films3.txt'].map(f => fs.readFileSync(path.join(DECK, f), 'utf8')));
  const names = D.people.map(p => p.name), roster = new Set(names);
  const deckFilms = D.films.map(f => ({t: f.t, y: +f.y, names: f.m.map(i => names[i]), keys: [...new Set([f.t, ...(f.alt || [])].flatMap(titleKeys))]}));
  const byKey = new Map(); deckFilms.forEach(f => f.keys.forEach(k => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(f); }));
  say(`Deck: ${names.length} cards, ${deckFilms.length} films. Reading Wikipedia ${LANGS.join('/')} film categories for ${Y0}-${Y1}.`);

  // 1. Which articles
  const articles = new Map(), langsOf = new Map();           // langsOf: article -> the languages whose "<year> <lang>-language films" category lists it
  for (let y = Y0; y <= Y1; y++) for (const lang of LANGS) {
    const list = await categoryMembers(`${y} ${lang}-language films`);
    list.forEach(t => { if (!articles.has(t)) articles.set(t, y); if (!langsOf.has(t)) langsOf.set(t, new Set()); langsOf.get(t).add(lang); });
    if (y % 5 === 0 || y === Y1) say(`  ${y} ${lang}: ${list.length} articles (${articles.size} so far)`);
  }
  if (articles.size < (process.env.WIKI_MIN_ARTICLES ? +process.env.WIKI_MIN_ARTICLES : 500)) throw new Error(`Only ${articles.size} film articles found; the category names may have changed.`);

  // 2. Their casts
  const parsed = []; let withCast = 0, plainOnly = 0;
  await eachArticle([...articles.keys()], (title, text) => {
    const c = parseCast(text), k = parseCrew(text);       // k: the infobox director and music lines, so directors and music directors can be cards too
    if (c.links.length || c.names.length) withCast++; if (!c.links.length && c.names.length) plainOnly++;
    parsed.push({title, ft: filmTitle(title), year: articles.get(title), links: [...new Set([...c.links, ...k.links].map(l => l.target))], names: [...new Set([...c.names, ...k.names])]});
    if (parsed.length % 1000 === 0) say(`  ${parsed.length} articles read`);
  });
  say(`${parsed.length} articles read; ${withCast} have a readable cast (${plainOnly} with plain names only).`);
  if (parsed.length < 0.8 * articles.size) throw new Error(`Only ${parsed.length} of ${articles.size} articles could be read.`);

  // 3. Anchor deck films to their articles, then vote: which link targets belong to which card
  const anchors = [];
  for (const a of parsed) {
    let best = null, bd = 9;
    for (const k of titleKeys(a.ft)) for (const f of byKey.get(k) || []) { const dy = Math.abs(f.y - a.year); if (dy <= 1 && dy < bd) { bd = dy; best = f; } }
    if (best) anchors.push([a, best]);
  }
  say(`${anchors.length} deck films found among the articles.`);
  const compatCache = new Map(), compat = (n, t) => { const k = n + '|' + t; if (!compatCache.has(k)) compatCache.set(k, nameCompat(n, bareName(t))); return compatCache.get(k); };
  const votes = new Map();                                   // card -> Map(target -> count)
  for (const [a, f] of anchors) for (const n of f.names) {
    if (!roster.has(n)) continue;
    for (const t of a.links) if (compat(n, t)) { if (!votes.has(n)) votes.set(n, new Map()); const m = votes.get(n); m.set(t, (m.get(t) || 0) + 1); }
  }
  // How often each link target shows up in an anchored article at all. A name that fits a card but mostly appears in films the card is NOT in
  // is another person ("Prabhas Sreenu" is not "Prabhas"), so such a target needs most of its appearances to be in films the card is in.
  const seen = new Map(); for (const [a] of anchors) a.links.forEach(t => seen.set(t, (seen.get(t) || 0) + 1));
  const cand = [], rejected = [];
  for (const [n, m] of votes) for (const [t, v] of m) {
    const exact = clean(bareName(t)) === clean(n) || (ALIAS[n] || []).some(x => clean(x) === clean(bareName(t))), one = clean(n).split(' ').length === 1;
    if (DENY.has(t)) { rejected.push(`${n} <- ${t} (${v}): on the deny list`); continue; }
    if (!((exact && v >= 1) || v >= (one ? 3 : 2))) continue;
    const precision = v / (seen.get(t) || v);
    if (!exact && precision < MIN_PRECISION) { rejected.push(`${n} <- ${t} (${v} of ${seen.get(t)} appearances): a different person?`); continue; }
    cand.push({n, t, v, exact, tok: clean(n).split(' ').length});
  }
  cand.sort((x, y) => y.v - x.v || y.tok - x.tok);
  const owner = new Map();                                   // link target -> card (the card that votes for it most; the more specific name wins a tie)
  cand.forEach(c => { if (!owner.has(c.t)) owner.set(c.t, c); });
  const accepted = new Map(); owner.forEach(c => { if (!accepted.has(c.n)) accepted.set(c.n, []); accepted.get(c.n).push(`${c.t} (${c.v})`); });
  const plainName = new Map(names.filter(n => clean(n).split(' ').length >= 2).flatMap(n => [[clean(n), n], ...(ALIAS[n] || []).map(x => [clean(x), n])]));
  say(`${accepted.size} of ${names.length} cards matched to Wikipedia link names.`);
  // The live check on the site (lib/webcheck.js) reads this: card name -> the Wikipedia link names it was matched to
  fs.mkdirSync(path.dirname(NAMES), {recursive: true});
  const byCard = new Map(); owner.forEach(c => { if (!byCard.has(c.n)) byCard.set(c.n, []); byCard.get(c.n).push(c.t.replace(/[|;]/g, ' ')); });
  fs.writeFileSync(NAMES, [...byCard].map(([n, ts]) => `${n}|${ts.join(';')}`).join('\n') + '\n');

  // 4. Casts -> deck films
  const lines = [], tamil = [];
  for (const a of parsed) {
    if (a.year < Y0 || a.year > Y1) continue;
    const who = new Set();
    a.links.forEach(t => { const c = owner.get(t); if (c) who.add(c.n); });
    a.names.forEach(n => { const c = plainName.get(clean(n)); if (c) who.add(c); });
    const line = `${a.ft.replace(/[|\n]/g, ' ')}|${a.year}|${[...who].join(';')}`;
    if (who.size >= 2) lines.push(line);
    const L = langsOf.get(a.title);                          // a film in a Tamil category and in no Telugu one is a Tamil film (both = made in both languages, which stays)
    if (who.size >= 1 && L && L.has('Tamil') && !L.has('Telugu')) tamil.push(line);
  }
  lines.sort(); tamil.sort();
  fs.writeFileSync(OUT, lines.join('\n') + (lines.length ? '\n' : ''));
  say(`${lines.length} films with two or more deck actors written to ${path.basename(OUT)}.`);
  if (LANGS.includes('Tamil') && LANGS.includes('Telugu')) {  // tools/trim-deck.js takes these films out of the deck (the owner wants Telugu cinema only)
    fs.writeFileSync(TAMIL_OUT, tamil.join('\n') + (tamil.length ? '\n' : ''));
    say(`${tamil.length} Tamil-only films (with at least one deck card in the cast) written to ${path.basename(TAMIL_OUT)}.`);
  }

  // 5. Report
  const unmatched = names.filter(n => !accepted.has(n));
  const known = ['Srimanthudu', 'Baahubali: The Beginning', 'Magadheera', 'RRR (film)', 'Pushpa: The Rise', 'Arjun Reddy', 'Eega', 'Rangasthalam', 'Vikram (2022 film)', 'Mersal'];
  const sample = known.map(k => { const a = parsed.find(p => p.title === k || p.ft === k); if (!a) return `  ${k}: article not found`; const w = new Set(); a.links.forEach(t => { const c = owner.get(t); if (c) w.add(c.n); }); return `  ${a.title} (${a.year}): ${w.size ? [...w].join(', ') : 'no deck cards'} [${a.links.length} cast links]`; });
  writeReport(['Cards matched (Wikipedia link names, votes):', ...[...accepted].map(([n, ts]) => `  ${n}: ${ts.slice(0, 3).join('; ')}`), '', 'Names that fit a card but were left out:', ...(rejected.length ? rejected.map(r => '  ' + r) : ['  none']), '', 'Cards not matched (Wikipedia-only data is missing for these): ' + (unmatched.join(', ') || 'none'), '', 'Sample casts as read:', ...sample]);
})().catch(e => { say('FAILED: ' + e.message); try { writeReport(['The import did not finish, so the deck was left as it was.']); } catch (_) {} process.exit(1); });
