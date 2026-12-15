#!/usr/bin/env node
/* Two touch-ups of the deck data in public/data, safe to run again:

     node tools/deck-extras.js

   1. Billing order. Each film line lists its cast as card numbers. They are put in billing order (lead first), taken from the IMDb
      list (tools/imdb-films.txt), then the Wikipedia cast order (tools/wiki-films.txt), then the hand-made list (tools/dubbed-hits.txt).
      The game uses the order to give clues about the real lead of a film and to show the cast with the lead first.
   2. Telugu names. tools/telugu-titles.txt gives the Telugu release names of Tamil films, added as other names of the film (so the search finds them)
      and kept in a fifth column (so the screens show them next to the title).
   The set of people in a film never changes, only their order and the film's other names. */
const fs = require('fs'), path = require('path');
const {titleKeys} = require('./titlekey.js');
const DATA = path.join(__dirname, '..', 'public', 'data');

const people = fs.readFileSync(path.join(DATA, 'people.txt'), 'utf8').split('\n').filter(Boolean).map(l => { const [id, name, role] = l.split('|'); return {id, name, role}; });
const idOf = new Map(people.map((p, i) => [p.name, i]));
const b36 = n => n.toString(36).padStart(2, '0');

/* "Title|year|Name;Name" lines -> [{keys, y, ids}] */
function readSource(file) {
  const out = [];
  let text = ''; try { text = fs.readFileSync(path.join(__dirname, file), 'utf8'); } catch (e) { return out; }
  for (const l of text.split('\n')) {
    if (!l || l[0] === '#' || l[0] === '@') continue;
    const [t, y, names] = l.split('|'); if (!t || !names) continue;
    out.push({t, y: +y || 0, keys: titleKeys(t), ids: names.split(';').map(n => idOf.get(n)).filter(i => i !== undefined)});
  }
  return out;
}
function indexByKey(lines) { const m = new Map(); for (const s of lines) for (const k of s.keys) { if (!m.has(k)) m.set(k, []); m.get(k).push(s); } return m; }
const SOURCES = ['imdb-films.txt', 'wiki-films.txt', 'dubbed-hits.txt'].map(f => { const lines = readSource(f); return {f, by: indexByKey(lines)}; });

/* the other-name list */
const telugu = new Map(), titleCase = new Map();
for (const l of fs.readFileSync(path.join(__dirname, 'telugu-titles.txt'), 'utf8').split('\n')) {
  if (!l || l[0] === '#') continue;
  const [t, y, names] = l.split('|'); telugu.set(t.toLowerCase() + '|' + y, names.split(';').filter(Boolean)); titleCase.set(t.toLowerCase() + '|' + y, t);
}
const usedTelugu = new Set();

const stats = {films: 0, imdb: 0, wiki: 0, hand: 0, none: 0, reordered: 0, alt: 0};
for (const fn of ['films1.txt', 'films2.txt', 'films3.txt']) {
  const file = path.join(DATA, fn), lines = fs.readFileSync(file, 'utf8').split('\n');
  const out = lines.map(l => {
    if (!l) return l;
    const parts = l.split('|'), title = parts[0], year = +parts[1] || 0, m = parts[2] || '', alt = parts[3] ? parts[3].split(';') : [];
    const ids = []; for (let k = 0; k < m.length; k += 2) ids.push(parseInt(m.slice(k, k + 2), 36));
    const members = new Set(ids), keys = new Set([title, ...alt].flatMap(titleKeys));
    stats.films++;
    const order = []; const seen = new Set(); let used = 0;
    for (const src of SOURCES) {
      let best = null, bestN = 0;
      for (const k of keys) for (const s of src.by.get(k) || []) {
        if (s.y && year && Math.abs(s.y - year) > 1) continue;
        const n = s.ids.filter(i => members.has(i)).length;
        if (n > bestN) { best = s; bestN = n; }
      }
      if (best) { used++; for (const i of best.ids) if (members.has(i) && !seen.has(i)) { seen.add(i); order.push(i); } if (used === 1) stats[src.f.startsWith('imdb') ? 'imdb' : src.f.startsWith('wiki') ? 'wiki' : 'hand']++; }
    }
    if (!used) stats.none++;
    for (const i of ids) if (!seen.has(i)) { seen.add(i); order.push(i); }       // anyone no source ranks keeps their place after the ranked ones
    if (order.join() !== ids.join()) stats.reordered++;
    const extra = telugu.get(title.toLowerCase() + '|' + year);
    let newAlt = alt;
    if (extra) {
      usedTelugu.add(title.toLowerCase() + '|' + year);
      const have = new Set([title, ...alt].flatMap(titleKeys));
      const add = extra.filter(t => !titleKeys(t).some(k => have.has(k)));
      if (add.length) { newAlt = [...alt, ...add]; stats.alt += add.length; }
    }
    const tel = extra ? extra : (parts[4] ? parts[4].split(';') : []);            // the Telugu release names, kept in their own column so the screens can show them
    return [title, parts[1], order.map(b36).join(''), ...(newAlt.length || tel.length ? [newAlt.join(';')] : []), ...(tel.length ? [tel.join(';')] : [])].join('|');
  });
  fs.writeFileSync(file, out.join('\n'));
}
/* The Tamil films are no longer in the deck (the site is Telugu cinema only), but a player may still name one by its Telugu release name when two
   Telugu actors shared it. The live Wikipedia check (lib/webcheck.js) reads lib/dubbed-names.txt, "Telugu name|English title|year", to find the right article. */
const dubbed = [];
for (const [k, names] of telugu) { const [t, y] = [k.slice(0, k.lastIndexOf('|')), k.slice(k.lastIndexOf('|') + 1)]; const title = titleCase.get(k) || t; names.forEach(n => dubbed.push(`${n}|${title}|${y}`)); }
dubbed.sort(); fs.writeFileSync(path.join(__dirname, '..', 'lib', 'dubbed-names.txt'), dubbed.join('\n') + '\n');
const gone = [...telugu.keys()].filter(k => !usedTelugu.has(k)).length;
console.log(`Telugu-name list: ${telugu.size - gone} films in the deck, ${gone} not in the deck (Tamil films are left to the live Wikipedia check). lib/dubbed-names.txt: ${dubbed.length} names.`);
console.log(JSON.stringify(stats));
