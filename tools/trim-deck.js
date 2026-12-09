#!/usr/bin/env node
/* Builds the playing deck in public/data from the full Wikidata export kept in tools/full-deck.
     node tools/trim-deck.js
   Rules (set by the owner): only films released in 2000 or later, only actors who are in at least MIN of those films
   (so the faces are the ones everybody knows), no directors or music directors, and a film stays only if two or more
   deck actors are in it (otherwise it can never settle a play). Edit KEEP / DROP below to add or remove a person. */
const fs = require('fs'), path = require('path');
const Engine = require('../public/js/engine.js');
const SRC = path.join(__dirname, 'full-deck'), OUT = path.join(__dirname, '..', 'public', 'data');
const FILES = ['people.txt', 'films1.txt', 'films2.txt', 'films3.txt'];
const D = Engine.loadData(FILES.map(f => fs.readFileSync(path.join(SRC, f), 'utf8')));
const FROM_YEAR = 2000, MIN = 8, ACTOR_ROLES = 'HECVSKXY';
const KEEP = ['Keerthy Suresh', 'Sai Pallavi', 'Nithya Menen'];                       // famous, just under MIN
const DROP = ['Kona Venkat', 'Benarjee', 'Tammareddy Chalapathi Rao', 'Raja Abel', 'Srinivas Avasarala', 'Ravi Prakash', 'Jeeva', 'Rahul Ravindran',
  'Anish Kuruvilla', 'Uttej', 'Sivannarayana Naripeddi', 'Srikanth Iyengar', 'Nagineedu', 'Shafi', 'Sivaji Raja', 'Ananth Babu', 'Chatrapathi Sekhar',
  'Kamal Kamaraju', 'Supreeth', 'Chaitanya Krishna', 'Sameer Hasan', 'Sachin Khedekar', 'Mahesh Manjrekar', 'Raja Ravindra', 'Suman Setty', 'Mime Gopi',
  'Duvvasi Mohan', 'Narsing Yadav'];                                                      // writers, producers and little-known names
const modern = f => +f.y >= FROM_YEAR;
const MIN_PLAYABLE = 5;   // a card needs at least this many usable films, or it would sit dead in a hand
let people = D.people.filter(p => !DROP.includes(p.name) && ACTOR_ROLES.includes(p.role) &&
  (KEEP.includes(p.name) || p.films.filter(i => modern(D.films[i])).length >= MIN));
let newId, films;
for (;;) {
  const ids = new Set(people.map(p => p.i));
  films = D.films.filter(f => modern(f) && f.m.filter(x => ids.has(x)).length >= 2);
  const use = new Map(people.map(p => [p.i, 0]));
  films.forEach(f => f.m.forEach(x => ids.has(x) && use.set(x, use.get(x) + 1)));
  const thin = people.filter(p => use.get(p.i) < MIN_PLAYABLE);
  if (!thin.length) break;
  console.log('Dropping (too few playable films): ' + thin.map(p => p.name).join(', '));
  people = people.filter(p => !thin.includes(p));
}
newId = new Map(people.map((p, k) => [p.i, k]));
const b36 = k => k.toString(36).padStart(2, '0');
const peopleTxt = people.map((p, k) => `${b36(k)}|${p.name}|${p.role}`).join('\n') + '\n';
const lines = films.map(f => `${f.t}|${f.y}|${f.m.filter(x => newId.has(x)).map(x => b36(newId.get(x))).join('')}`);
const per = Math.ceil(lines.length / 3);
fs.writeFileSync(path.join(OUT, 'people.txt'), peopleTxt);
[1, 2, 3].forEach(n => fs.writeFileSync(path.join(OUT, `films${n}.txt`), lines.slice((n - 1) * per, n * per).join('\n') + '\n'));
console.log(`Deck: ${people.length} actors, ${films.length} films from ${FROM_YEAR} on.`);
