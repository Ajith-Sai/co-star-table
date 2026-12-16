#!/usr/bin/env node
/* Builds the playing deck in public/data from the full Wikidata export kept in tools/full-deck,
   plus the hand-written supplement in tools/dubbed-hits.txt, the IMDb casts in tools/imdb-films.txt and the Wikipedia casts in tools/wiki-films.txt.
     node tools/trim-deck.js
   Rules (set by the owner): only films released in 2000 or later, only actors who are in at least MIN of those films
   (so the faces are the ones everybody knows), directors and music directors only from the CREW list below (the famous ones who worked with the
   most actors), and a film stays only if two or more deck cards are in it (otherwise it can never settle a play).
   Telugu cinema only (Dec 2026): the cards in tools/tamil-people.txt and the Tamil films (tools/wiki-tamil.txt, tools/telugu-titles.txt) are taken out after the merge (step 2d).
   Edit KEEP / DROP below, or tools/dubbed-hits.txt, to add or remove a person. */
const fs = require('fs'), path = require('path');
const Engine = require('../public/js/engine.js');
const SRC = path.join(__dirname, 'full-deck'), OUT = path.join(__dirname, '..', 'public', 'data');
const FILES = ['people.txt', 'films1.txt', 'films2.txt', 'films3.txt'];
const D = Engine.loadData(FILES.map(f => fs.readFileSync(path.join(SRC, f), 'utf8')));
const FROM_YEAR = 2000, MIN = 8, ACTOR_ROLES = 'HECVSKXY';
/* The famous directors and music directors, chosen by how many different deck actors they worked with. Names are as in the Wikidata export.
   More come from tools/dubbed-hits.txt ("@Name|D" or "@Name|M"). */
const CREW = ['S. S. Rajamouli', 'Trivikram Srinivas', 'Sukumar', 'Puri Jagannadh', 'Koratala Siva', 'Boyapati Srinu', 'V. V. Vinayak', 'Srinu Vaitla', 'Anil Ravipudi',
  'Harish Shankar', 'Surender Reddy', 'Gopichand Malineni', 'Sekhar Kammula', 'Krishna Vamsi', 'K. Raghavendra Rao',                          // directors
  'Devi Sri Prasad', 'Mani Sharma', 'M. M. Keeravani', 'Thaman S', 'Chakri', 'Anoop Rubens', 'Mickey J. Meyer', 'R. P. Patnaik', 'Saluri Koteswara Rao',
  'Ilaiyaraaja', 'A. R. Rahman', 'Harris Jayaraj', 'Yuvan Shankar Raja'];                                                                   // music directors
const KEEP = ['Keerthy Suresh', 'Sai Pallavi', 'Nithya Menen',                          // famous, just under MIN
  'Rajinikanth', 'Kamal Haasan', 'Simran'];                                             // Tamil stars already in the export; their Telugu hits are dubs
const DROP = ['Kona Venkat', 'Benarjee', 'Tammareddy Chalapathi Rao', 'Raja Abel', 'Srinivas Avasarala', 'Ravi Prakash', 'Jeeva', 'Rahul Ravindran',
  'Anish Kuruvilla', 'Uttej', 'Sivannarayana Naripeddi', 'Srikanth Iyengar', 'Nagineedu', 'Shafi', 'Sivaji Raja', 'Ananth Babu', 'Chatrapathi Sekhar',
  'Kamal Kamaraju', 'Supreeth', 'Chaitanya Krishna', 'Sameer Hasan', 'Sachin Khedekar', 'Mahesh Manjrekar', 'Raja Ravindra', 'Suman Setty', 'Mime Gopi',
  'Duvvasi Mohan', 'Narsing Yadav',                                                       // writers, producers and little-known names
  'Surya',
  'Nara Rohit', 'Sai Dharam Tej'];                                                        // no photo supplied yet: the deck stays the 138 cards the owner has pictures for                                                                               // this card was linked to a different Telugu actor; the Tamil star is "Suriya"
const THIS_YEAR = new Date().getFullYear();
const modern = f => +f.y >= FROM_YEAR && +f.y <= THIS_YEAR;   // announced films from next year on can't settle a play
const MIN_PLAYABLE = 5, MIN_PLAYABLE_STAR = 3;   // a card needs this many usable films, or it would sit dead in a hand
const {titleKeys, alikeKeys} = require('./titlekey.js');
const cleanTitle = (t, y) => { let c = t.replace(/\s*\(\d{4}( film)?\)/gi, '').trim(); if (y && c.endsWith(' ' + y) && c.length > String(y).length + 2) c = c.slice(0, -String(y).length - 1).trim(); return c; };     // "Mirai (2025 film)" -> "Mirai", "Sri Krishna 2006" -> "Sri Krishna"

// 1. People and films from the export, by name
const nameOf = new Map(D.people.map(p => [p.i, p.name]));
const roster = new Map();            // name -> role, in deck order
const stars = new Set(KEEP);         // names allowed a smaller playable minimum
D.people.filter(p => !DROP.includes(p.name) && (ACTOR_ROLES.includes(p.role)
  ? (KEEP.includes(p.name) || p.films.filter(i => modern(D.films[i])).length >= MIN)
  : CREW.includes(p.name))).forEach(p => roster.set(p.name, p.role));
// The film store: one entry per film, found again by spelling-forgiving title keys, so the same film from Wikidata, IMDb and the supplement becomes one entry.
const store = [], byKey = new Map();
function addFilm(t, y) { const f = { t: cleanTitle(t, y), y: +y, names: new Set(), keys: titleKeys(t) }; store.push(f); f.keys.forEach(k => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(f); }); return f; }
function findFilm(t, y, who) {
  const keys = titleKeys(t); let best = null, bs = 1e9;
  for (const k of keys) for (const f of byKey.get(k) || []) {
    const dy = Math.abs(f.y - y), sh = who.filter(n => f.names.has(n)).length;
    if (dy <= 1 || (dy <= 3 && sh >= 2)) { const sc = dy * 10 - sh; if (sc < bs) { bs = sc; best = f; } }   // Billa (2007) and Billa (2009) have no actors in common, so they stay two films
  }
  if (best || who.length < 2) return best;
  for (const f of store) {                                       // a spelling slip in the title: same year, two or more actors in common
    if (Math.abs(f.y - y) > 1 || who.filter(n => f.names.has(n)).length < 2) continue;
    if (keys.some(k => f.keys.some(g => alikeKeys(k, g)))) return f;
  }
  return null;
}
D.films.filter(modern).forEach(f => { const x = addFilm(f.t, f.y); f.m.forEach(i => x.names.add(nameOf.get(i))); });
const merged = { supp: 0, suppNew: 0, imdb: 0, imdbNew: 0 };

// 2. Tamil-star supplement
const supp = path.join(__dirname, 'dubbed-hits.txt');
if (fs.existsSync(supp)) {
  const warn = [];
  fs.readFileSync(supp, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).forEach(l => {
    if (l[0] === '@') { const [n, r] = l.slice(1).split('|'); if (!roster.has(n)) roster.set(n, r); stars.add(n); return; }
    const [t, y, who] = l.split('|'), names = who.split(';').map(s => s.trim()).filter(Boolean);
    const known = names.filter(n => roster.has(n));
    names.filter(n => !roster.has(n)).forEach(n => warn.push(`${t}: no card for ${n}`));
    let f = findFilm(t, +y, known); if (!f) { f = addFilm(t, +y); merged.suppNew++; } else merged.supp++;
    known.forEach(n => f.names.add(n));
  });
  if (warn.length) console.log('Supplement names without a card (skipped):\n  ' + warn.join('\n  '));
}

// 2b. IMDb casts (tools/imdb-films.txt, written by tools/imdb-import.js): "Title|year|Name;Name". IMDb's release year wins when a film matches.
const imdbFile = path.join(__dirname, 'imdb-films.txt');
if (fs.existsSync(imdbFile)) {
  fs.readFileSync(imdbFile, 'utf8').split('\n').filter(Boolean).forEach(l => {
    const [t, y, who] = l.split('|'), known = (who || '').split(';').filter(n => roster.has(n));
    if (known.length < 2 || !+y) return;
    let f = findFilm(t, +y, known);
    if (!f) { f = addFilm(t, +y); merged.imdbNew++; } else { f.y = +y; merged.imdb++; }
    known.forEach(n => f.names.add(n));
  });
  console.log(`IMDb: ${merged.imdb} films matched to existing ones, ${merged.imdbNew} new films added.`);
}

// 2b2. Wikipedia casts (tools/wiki-films.txt, written by tools/wiki-import.js): "Title|year|Name;Name". A film already known keeps its year; a new one takes Wikipedia's.
const wikiFile = path.join(__dirname, 'wiki-films.txt');
if (fs.existsSync(wikiFile)) {
  let hit = 0, add = 0;
  fs.readFileSync(wikiFile, 'utf8').split('\n').filter(Boolean).forEach(l => {
    const [t, y, who] = l.split('|'), known = (who || '').split(';').filter(n => roster.has(n));
    if (known.length < 2 || !+y) return;
    let f = findFilm(t, +y, known);
    if (!f) { f = addFilm(t, +y); add++; } else hit++;
    known.forEach(n => f.names.add(n));
  });
  console.log(`Wikipedia: ${hit} films matched to existing ones, ${add} new films added.`);
}

// 2c. One film, one entry. The same film often arrives under two titles ("Pushpa: The Rise" and "Pushpa: The Rise - Part 1", "MCA" and
// "MCA Middle Class Abbayi"). Left apart, a pair that sits in the other entry would be called wrong, so such entries are merged and the
// other titles are kept as alternative names the search box also finds. Sequels never merge: their numbers differ ("Baahubali" / "Baahubali 2").
const {squeeze, lev} = require('./titlekey.js');
const NUMW = {one: '1', two: '2', three: '3', four: '4', five: '5'};
const parts = t => {
  const w = squeeze(t.replace(/\b(one|two|three|four|five)\b/gi, m => NUMW[m.toLowerCase()])).split(' ').filter(Boolean);
  return {num: w.filter(x => /^\d+$/.test(x)).join(','), main: w.filter(x => !/^\d+$/.test(x) && x !== 'the' && x !== 'part' && x !== 'chapter')};
};
const sameWord = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && lev(a, b, 1) <= 1);
const SUBTITLE = /[:\-–—(]/;
function sameFilm(a, b) {
  const dy = Math.abs(a.y - b.y); if (dy > 1) return false;
  const shared = [...a.names].filter(n => b.names.has(n) && roster.has(n)).length; if (shared < 2) return false;
  const pa = parts(a.t), pb = parts(b.t);
  if (pa.num !== pb.num && !((pa.num === '' && pb.num === '1') || (pa.num === '1' && pb.num === ''))) return false;
  if (pa.main.join('') === pb.main.join('')) return true;                                             // "R.M.P" and "RMP"
  const [sh, lg, lgFilm] = pa.main.length <= pb.main.length ? [pa, pb, b] : [pb, pa, a];
  const near = lg.main.length < 3 ? (x, y) => x === y : sameWord;                       // a short title must match letter for letter: "Loukyam" is not "Soukhyam"
  if (!sh.main.length || !sh.main.every(x => lg.main.some(y => near(x, y)))) return false;
  if (lg.main.every(y => sh.main.some(x => near(x, y)))) return true;                                  // the very same words, just "Part I" against "I"
  const inDeck = f => [...f.names].filter(n => roster.has(n)).length, small = Math.min(inDeck(a), inDeck(b)), strong = shared >= 3 && shared >= 0.6 * small;
  return strong ? dy <= 1 : (dy === 0 && SUBTITLE.test(lgFilm.t));                                      // two names alone need a clear subtitle ("Rakhi: Highly Inflammable")
}
{
  const live = store.filter(f => f.y <= THIS_YEAR), up = live.map((_, i) => i);
  const find = i => up[i] === i ? i : (up[i] = find(up[i]));
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) if (sameFilm(live[i], live[j])) up[find(j)] = find(i);
  const groups = new Map(); live.forEach((f, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(f); });
  let merges = 0; store.length = 0;
  for (const g of groups.values()) {
    if (g.length === 1) { store.push(g[0]); continue; }
    g.sort((a, b) => b.names.size - a.names.size);
    const main = {...g[0], names: new Set(g.flatMap(f => [...f.names])), alt: []};                      // the year of the fullest entry wins
    main.t = g.map(f => f.t).sort((a, b) => a.length - b.length)[0];
    main.alt = [...new Set(g.map(f => f.t).filter(t => t !== main.t))].map(t => t.replace(/[|;]/g, ' '));
    store.push(main); merges += g.length - 1;
  }
  console.log(`Merged ${merges} duplicate film entries; dropped films announced for after ${THIS_YEAR}.`);
}

// 2d. Telugu cinema only (the owner's rule, Dec 2026): no Tamil cards and no Tamil films.
//     Cards: tools/tamil-people.txt. Films: the Tamil-only films of Wikipedia (tools/wiki-tamil.txt, written by tools/wiki-import.js: in a "Tamil-language films"
//     category and in no Telugu one) and the Tamil films that have a Telugu release name (tools/telugu-titles.txt). Two Telugu actors who share a dubbed
//     Tamil film no longer have that film in the deck; the live Wikipedia check on the site settles such a claim.
const listFile = f => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8').split('\n').map(l => l.trim()).filter(l => l && l[0] !== '#'); } catch (e) { return []; } };
const tamilPeople = listFile('tamil-people.txt'), tamilFilms = [];
listFile('wiki-tamil.txt').forEach(l => { const [t, y, who] = l.split('|'); tamilFilms.push({keys: titleKeys(t), y: +y, names: new Set((who || '').split(';').filter(Boolean))}); });
listFile('telugu-titles.txt').forEach(l => { const [t, y] = l.split('|'); tamilFilms.push({keys: titleKeys(t), y: +y, names: null}); });
const byTamilKey = new Map(); tamilFilms.forEach(tf => tf.keys.forEach(k => { if (!byTamilKey.has(k)) byTamilKey.set(k, []); byTamilKey.get(k).push(tf); }));
{
  const dropped = [], keep = [];
  for (const f of store) {
    const keys = new Set([f.t, ...(f.alt || [])].flatMap(titleKeys)), mine = [...f.names].filter(n => roster.has(n));
    // The same title (a year either side) is not enough for a film from Wikipedia: "Pokiri" (Telugu, 2006) and its Tamil remake "Pokkiri" (2007) share a title key, and the sources have
    // already put the remake's cast into the Telugu film. So look at the people who are NOT Tamil cards: a film is the Tamil one only when most of them are in the
    // Tamil article too ("Mersal": Samantha and Kajal both are). A film from the Telugu-name list is Tamil by definition and is matched on its exact title and year.
    const telugu = mine.filter(n => !tamilPeople.includes(n)), hasTamilCard = mine.some(n => tamilPeople.includes(n) && 'HEVSKC'.includes(roster.get(n)));   // a Tamil actor in it (not just a composer, who often works on Telugu films)
    const tamil = [...keys].some(k => (byTamilKey.get(k) || []).some(tf => Math.abs(tf.y - f.y) <= 1 && (tf.names
      ? (sh => telugu.length === 0 || (sh >= 1 && (telugu.length <= 2 || sh >= 0.6 * telugu.length || (hasTamilCard && telugu.length <= 5))))(telugu.filter(n => tf.names.has(n)).length)
      : tf.y === f.y)));                      // the Telugu-name list gives the exact title and year of a Tamil film
    if (tamil) dropped.push(f); else keep.push(f);
  }
  store.length = 0; keep.forEach(f => store.push(f));
  tamilPeople.forEach(n => roster.delete(n));
  fs.writeFileSync(path.join(__dirname, 'tamil-dropped.txt'), '# Tamil films taken out of the deck by tools/trim-deck.js (for a look by eye): title|year|deck cards\n' + dropped.map(f => `${f.t}|${f.y}|${[...f.names].filter(n => roster.has(n) || tamilPeople.includes(n)).join(';')}`).sort().join('\n') + '\n');
  /* The server still needs these films: a claim by two Telugu cards through a dubbed Tamil film is checked against this list (and Wikipedia). Telugu cards only, so every line is a possible claim. */
  const other = dropped.map(f => ({f, who: [...f.names].filter(n => roster.has(n))})).filter(x => x.who.length >= 2)
    .map(x => `${x.f.t}|${x.f.y}|${x.who.join(';')}|${(x.f.alt || []).join(';')}`).sort();
  fs.writeFileSync(path.join(__dirname, '..', 'lib', 'other-films.txt'), '# Tamil films with two or more Telugu cards (IMDb, Wikidata and Wikipedia data), written by tools/trim-deck.js: title|year|cards|other titles\n' + other.join('\n') + '\n');
  console.log(`Telugu only: ${dropped.length} Tamil films and ${tamilPeople.length} Tamil cards taken out (the films are listed in tools/tamil-dropped.txt).`);
}

// 3. Keep films with two or more deck actors; drop cards with too few usable films
let films;
for (;;) {
  films = store.map(f => ({ ...f, in: [...f.names].filter(n => roster.has(n)) })).filter(f => f.in.length >= 2);
  const use = new Map([...roster.keys()].map(n => [n, 0]));
  films.forEach(f => f.in.forEach(n => use.set(n, use.get(n) + 1)));
  const thin = [...roster.keys()].filter(n => use.get(n) < (stars.has(n) ? MIN_PLAYABLE_STAR : MIN_PLAYABLE));
  if (!thin.length) break;
  console.log('Dropping (too few playable films): ' + thin.join(', '));
  thin.forEach(n => roster.delete(n));
}
const names = [...roster.keys()], newId = new Map(names.map((n, k) => [n, k]));
const b36 = k => k.toString(36).padStart(2, '0');
const peopleTxt = names.map((n, k) => `${b36(k)}|${n}|${roster.get(n)}`).join('\n') + '\n';
const lines = films.map(f => `${f.t}|${f.y}|${f.in.map(n => b36(newId.get(n))).join('')}` + (f.alt && f.alt.length ? '|' + f.alt.join(';') : ''));
const per = Math.ceil(lines.length / 3);
fs.writeFileSync(path.join(OUT, 'people.txt'), peopleTxt);
[1, 2, 3].forEach(n => fs.writeFileSync(path.join(OUT, `films${n}.txt`), lines.slice((n - 1) * per, n * per).join('\n') + '\n'));
console.log(`Deck: ${names.length} actors, ${films.length} films from ${FROM_YEAR} on.`);
