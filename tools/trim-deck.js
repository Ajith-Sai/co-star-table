#!/usr/bin/env node
/* Builds the playing deck in public/data from the full Wikidata export kept in tools/full-deck,
   plus the hand-written Tamil-star supplement in tools/dubbed-hits.txt.
     node tools/trim-deck.js
   Rules (set by the owner): only films released in 2000 or later, only actors who are in at least MIN of those films
   (so the faces are the ones everybody knows), no directors or music directors, and a film stays only if two or more
   deck actors are in it (otherwise it can never settle a play). Popular Tamil heroes and heroines whose dubbed films were
   big hits in Telugu are added from the supplement (leads only, no side actors).
   Edit KEEP / DROP below, or tools/dubbed-hits.txt, to add or remove a person. */
const fs = require('fs'), path = require('path');
const Engine = require('../public/js/engine.js');
const SRC = path.join(__dirname, 'full-deck'), OUT = path.join(__dirname, '..', 'public', 'data');
const FILES = ['people.txt', 'films1.txt', 'films2.txt', 'films3.txt'];
const D = Engine.loadData(FILES.map(f => fs.readFileSync(path.join(SRC, f), 'utf8')));
const FROM_YEAR = 2000, MIN = 8, ACTOR_ROLES = 'HECVSKXY';
const KEEP = ['Keerthy Suresh', 'Sai Pallavi', 'Nithya Menen',                          // famous, just under MIN
  'Rajinikanth', 'Kamal Haasan', 'Simran'];                                             // Tamil stars already in the export; their Telugu hits are dubs
const DROP = ['Kona Venkat', 'Benarjee', 'Tammareddy Chalapathi Rao', 'Raja Abel', 'Srinivas Avasarala', 'Ravi Prakash', 'Jeeva', 'Rahul Ravindran',
  'Anish Kuruvilla', 'Uttej', 'Sivannarayana Naripeddi', 'Srikanth Iyengar', 'Nagineedu', 'Shafi', 'Sivaji Raja', 'Ananth Babu', 'Chatrapathi Sekhar',
  'Kamal Kamaraju', 'Supreeth', 'Chaitanya Krishna', 'Sameer Hasan', 'Sachin Khedekar', 'Mahesh Manjrekar', 'Raja Ravindra', 'Suman Setty', 'Mime Gopi',
  'Duvvasi Mohan', 'Narsing Yadav',                                                       // writers, producers and little-known names
  'Surya'];                                                                               // this card was linked to a different Telugu actor; the Tamil star is "Suriya"
const modern = f => +f.y >= FROM_YEAR;
const MIN_PLAYABLE = 5, MIN_PLAYABLE_STAR = 3;   // a card needs this many usable films, or it would sit dead in a hand
const key = (t, y) => t.toLowerCase().replace(/[^a-z0-9]+/g, '') + '|' + y;

// 1. People and films from the export, by name
const nameOf = new Map(D.people.map(p => [p.i, p.name]));
const roster = new Map();            // name -> role, in deck order
const stars = new Set(KEEP);         // names allowed a smaller playable minimum
D.people.filter(p => !DROP.includes(p.name) && ACTOR_ROLES.includes(p.role) &&
  (KEEP.includes(p.name) || p.films.filter(i => modern(D.films[i])).length >= MIN)).forEach(p => roster.set(p.name, p.role));
const filmMap = new Map();           // key -> {t, y, names:Set}
D.films.filter(modern).forEach(f => filmMap.set(key(f.t, f.y), { t: f.t, y: +f.y, names: new Set(f.m.map(x => nameOf.get(x))) }));

// 2. Tamil-star supplement
const supp = path.join(__dirname, 'dubbed-hits.txt');
if (fs.existsSync(supp)) {
  const warn = [];
  fs.readFileSync(supp, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).forEach(l => {
    if (l[0] === '@') { const [n, r] = l.slice(1).split('|'); if (!roster.has(n)) roster.set(n, r); stars.add(n); return; }
    const [t, y, who] = l.split('|'), names = who.split(';').map(s => s.trim()).filter(Boolean);
    const known = names.filter(n => roster.has(n));
    names.filter(n => !roster.has(n)).forEach(n => warn.push(`${t}: no card for ${n}`));
    const k = key(t, y);
    if (!filmMap.has(k)) filmMap.set(k, { t, y: +y, names: new Set() });
    known.forEach(n => filmMap.get(k).names.add(n));
  });
  if (warn.length) console.log('Supplement names without a card (skipped):\n  ' + warn.join('\n  '));
}

// 3. Keep films with two or more deck actors; drop cards with too few usable films
let films;
for (;;) {
  films = [...filmMap.values()].map(f => ({ ...f, in: [...f.names].filter(n => roster.has(n)) })).filter(f => f.in.length >= 2);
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
const lines = films.map(f => `${f.t}|${f.y}|${f.in.map(n => b36(newId.get(n))).join('')}`);
const per = Math.ceil(lines.length / 3);
fs.writeFileSync(path.join(OUT, 'people.txt'), peopleTxt);
[1, 2, 3].forEach(n => fs.writeFileSync(path.join(OUT, `films${n}.txt`), lines.slice((n - 1) * per, n * per).join('\n') + '\n'));
console.log(`Deck: ${names.length} actors, ${films.length} films from ${FROM_YEAR} on.`);
