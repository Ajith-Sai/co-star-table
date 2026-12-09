#!/usr/bin/env node
/* Adds IMDb cast data to the deck.

     node tools/imdb-import.js <folder with title.basics.tsv.gz, title.principals.tsv.gz, name.basics.tsv.gz>

   The three files are IMDb's free datasets (https://datasets.imdbws.com/), for personal and non-commercial use.
   Nothing here scrapes imdb.com. The files are big (about 1.3 GB), so the GitHub workflow in .github/workflows/imdb.yml runs this.

   What it does:
   1. Finds each deck card's IMDb person. It matches the films we already know for that card (from Wikidata) to IMDb films,
      counts who appears in those films on IMDb, and takes the most frequent person whose name fits the card.
      So "Vijay" and "Vijay Sethupathi" cannot be mixed up, and a frequent co-star cannot be mistaken for the actor.
   2. Writes tools/imdb-films.txt: every film from 2000 on that has two or more deck actors on IMDb. Lines are
      "Title|year|Name;Name;...". tools/trim-deck.js merges it into the deck.
   3. Writes tools/imdb-report.txt: which cards were matched and which were not.
   IMDb lists only the top-billed people of each film, so this adds links but it does not make every cast complete. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const {StringDecoder} = require('string_decoder');
const Engine = require('../public/js/engine.js');
const {titleKeys, nameCompat, clean} = require('./titlekey.js');

const DIR = process.argv[2] || process.env.IMDB_DIR || '/tmp/imdb';
const DECK = process.env.DECK_DIR || path.join(__dirname, '..', 'public', 'data');
const OUT = process.env.IMDB_OUT || path.join(__dirname, 'imdb-films.txt'), REP = process.env.IMDB_REPORT || path.join(__dirname, 'imdb-report.txt');
const FROM_YEAR = 2000, ANCHOR_SLACK = 3, TOP = 10;
const T0 = Date.now(), log = [];
const say = m => { const s = `[${((Date.now() - T0) / 1000).toFixed(0)}s] ${m}`; console.log(s); log.push(s); };
const writeReport = extra => fs.writeFileSync(REP, ['IMDb import report (' + new Date().toISOString().slice(0, 10) + ')', 'Information courtesy of IMDb (https://www.imdb.com). Used with permission.', '', ...log, ...(extra || [])].join('\n') + '\n');

async function eachLine(file, fn) {
  const dec = new StringDecoder('utf8'); let rest = '', first = true;
  const src = fs.createReadStream(file); const stream = /\.gz$/.test(file) ? src.pipe(zlib.createGunzip()) : src;
  for await (const chunk of stream) {
    const s = rest + dec.write(chunk); let a = 0, b;
    while ((b = s.indexOf('\n', a)) >= 0) { if (first) first = false; else fn(s.slice(a, b)); a = b + 1; }
    rest = s.slice(a);
  }
  rest += dec.end(); if (rest && !first) fn(rest);
}
const find = base => { for (const ext of ['.tsv.gz', '.tsv']) { const p = path.join(DIR, base + ext); if (fs.existsSync(p)) return p; } throw new Error(`Missing ${base}.tsv.gz in ${DIR}`); };

async function main() {
  const D = Engine.loadData(['people.txt', 'films1.txt', 'films2.txt', 'films3.txt'].map(f => fs.readFileSync(path.join(DECK, f), 'utf8')));
  say(`Deck: ${D.people.length} cards, ${D.films.length} films.`);

  // deck film keys, to find the same films on IMDb
  const deckKeys = new Map();
  D.films.forEach(f => titleKeys(f.t).forEach(k => { if (!deckKeys.has(k)) deckKeys.set(k, []); deckKeys.get(k).push(f); }));

  // 1. title.basics: movies from 2000 on, and which of them are deck films
  const movies = new Map();            // tconst -> {t, y}
  const anchor = new Map();            // deck film index -> [tconst, gap]
  await eachLine(find('title.basics'), line => {
    const f = line.split('\t'), type = f[1];
    if (type !== 'movie' && type !== 'tvMovie') return;
    const y = +f[5]; if (!(y >= FROM_YEAR - ANCHOR_SLACK) || f[4] === '1') return;
    movies.set(f[0], {t: f[2], y});
    if (y < FROM_YEAR - 1) return;
    const keys = new Set([...titleKeys(f[2]), ...(f[3] !== f[2] ? titleKeys(f[3]) : [])]);
    for (const k of keys) for (const df of deckKeys.get(k) || []) {
      const gap = Math.abs(df.y - y); if (gap > ANCHOR_SLACK) continue;
      const cur = anchor.get(df.i);
      if (!cur) anchor.set(df.i, [[f[0], gap]]);
      else if (gap < cur[0][1]) anchor.set(df.i, [[f[0], gap]]);
      else if (gap === cur[0][1] && !cur.some(x => x[0] === f[0])) cur.push([f[0], gap]);
    }
  });
  say(`IMDb movies from ${FROM_YEAR - ANCHOR_SLACK} on: ${movies.size}. Deck films found on IMDb: ${anchor.size} of ${D.films.length}.`);

  // 2. title.principals: who is credited in each of those movies (actors, directors, composers)
  const cast = new Map();              // tconst -> [nconst numbers]
  await eachLine(find('title.principals'), line => {
    const a = line.indexOf('\t'); if (a < 0) return;
    const tc = line.slice(0, a); if (!movies.has(tc)) return;
    const f = line.split('\t'), cat = f[3]; if (cat !== 'actor' && cat !== 'actress' && cat !== 'director' && cat !== 'composer') return;   // directors and music directors are cards too
    const n = +f[2].slice(2); if (!(n > 0)) return;
    const arr = cast.get(tc); if (arr) arr.push(n); else cast.set(tc, [n]);
  });
  say(`Movies with actors listed: ${cast.size}.`);

  // 3. count, for each deck card, who appears in the card's known films
  const tally = D.people.map(p => {
    const t = new Map(); let n = 0;
    for (const fi of p.films) {
      const an = anchor.get(fi); if (!an) continue; n++;
      for (const [tc] of an) for (const nc of cast.get(tc) || []) t.set(nc, (t.get(nc) || 0) + 1);
    }
    return {n, top: [...t.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP)};
  });
  const need = new Set(); tally.forEach(t => t.top.forEach(([nc]) => need.add(nc)));

  // 4. name.basics: names of those candidates
  const names = new Map();
  await eachLine(find('name.basics'), line => {
    const a = line.indexOf('\t'); if (a < 0) return;
    const n = +line.slice(2, a); if (!need.has(n)) return;
    names.set(n, line.slice(a + 1, line.indexOf('\t', a + 1)));
  });
  say(`Candidate people: ${need.size}, names read: ${names.size}.`);

  // 5. choose the IMDb person for each card (cards with the most evidence first, so nobody is taken twice)
  const taken = new Map(), pick = new Array(D.people.length).fill(null), why = new Array(D.people.length).fill('');
  const order = D.people.map(p => p.i).sort((a, b) => tally[b].n - tally[a].n);
  for (const i of order) {
    const p = D.people[i], t = tally[i];
    if (t.n < 1) { why[i] = 'none of its films were found on IMDb'; continue; }
    const ok = t.top.filter(([nc, c]) => !taken.has(nc) && names.has(nc) && nameCompat(p.name, names.get(nc)));
    if (!ok.length) { why[i] = 'no name that fits among the people in its films'; continue; }
    const [nc, c] = ok[0], second = ok[1];
    const exact = clean(p.name) === clean(names.get(nc));
    if (c < 2 && !(exact && c >= t.n)) { why[i] = `only ${c} film in common (${names.get(nc)})`; continue; }
    if (second && second[1] >= c && !exact) { why[i] = `could be ${names.get(nc)} or ${names.get(second[0])}`; continue; }
    pick[i] = nc; taken.set(nc, i); why[i] = `${names.get(nc)} (nm${String(nc).padStart(7, '0')}), ${c} of ${t.n} known films`;
  }
  const matched = pick.filter(x => x !== null).length;
  say(`Cards matched to an IMDb person: ${matched} of ${D.people.length}.`);

  // 6. every movie with two or more matched deck cards
  const lines = [];
  for (const [tc, arr] of cast) {
    const who = new Set(); for (const nc of arr) { const i = taken.get(nc); if (i !== undefined) who.add(i); }
    if (who.size < 2) continue;
    const m = movies.get(tc); if (m.y < FROM_YEAR) continue;
    lines.push([m.y, m.t.replace(/\|/g, '/'), [...who].map(i => D.people[i].name).join(';')]);
  }
  lines.sort((a, b) => b[0] - a[0] || (a[1] < b[1] ? -1 : 1));
  fs.writeFileSync(OUT, lines.map(l => `${l[1]}|${l[0]}|${l[2]}`).join('\n') + '\n');
  say(`Films with two or more deck actors on IMDb: ${lines.length}. Written to ${path.basename(OUT)}.`);

  writeReport(['', 'Matched cards:', ...D.people.filter(p => pick[p.i] !== null).map(p => `  ${p.name} -> ${why[p.i]}`),
    '', 'Cards not matched (they keep their Wikidata films):', ...D.people.filter(p => pick[p.i] === null).map(p => `  ${p.name}: ${why[p.i]}`)]);
}
main().catch(e => { say('FAILED: ' + (e && e.stack || e)); writeReport(); process.exit(1); });
