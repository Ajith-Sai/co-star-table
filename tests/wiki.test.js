/* Checks the Wikipedia cast reader (tools/wikiparse.js) and the importer (tools/wiki-import.js) against a small fake Wikipedia.
     node tests/wiki.test.js
   No network needed: the importer is pointed at a local server that answers like the real API. */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), {spawnSync, spawn} = require('child_process');
const P = require('../tools/wikiparse.js');
let fails = 0; const ck = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

// ---- parser
const srimanthudu = `{{Infobox film
| name = Srimanthudu
| starring = {{plainlist|
* [[Mahesh Babu]]
* [[Shruti Haasan]]
}}
| released = {{Film date|2015|08|07}}
}}
'''Srimanthudu''' is a 2015 film. [[Prabhas]] is only mentioned in the plot.
== Plot ==
Harsha meets [[Prabhas]] in a village.
== Cast ==
{{div col|colwidth=30em}}
* [[Mahesh Babu]] as Harsha<ref>note</ref>
* [[Shruti Haasan]] as Charulatha
* [[Jagapathi Babu]] as Ravikanth
* [[Samantha Ruth Prabhu|Samantha]] in a special appearance
* Rajendra Prasad – Father
* Rana Daggubati, [[Nani (actor)|Nani]] and [[Vijay Sethupathi]] in cameos
{{div col end}}
=== Crew ===
* [[Koratala Siva]] as director
== Reception ==
* [[Allu Arjun]] praised it.
`;
const c = P.parseCast(srimanthudu), tg = c.links.map(l => l.target);
ck(['Mahesh Babu', 'Shruti Haasan', 'Jagapathi Babu', 'Samantha Ruth Prabhu', 'Nani (actor)', 'Vijay Sethupathi'].every(t => tg.includes(t)), 'reads starring and Cast links, with the shown text separated from the link target');
ck(!tg.includes('Prabhas') && !tg.includes('Allu Arjun') && !tg.includes('Koratala Siva'), 'ignores the plot, reception and crew (a name only mentioned there does not count)');
ck(c.names.includes('Rajendra Prasad') && c.names.includes('Rana Daggubati'), 'keeps plain unlinked names from bullets');
ck(!c.links.some(l => /Harsha|Charulatha/.test(l.target)) && !c.names.some(n => /Harsha|Father/.test(n)), 'does not take character names');
const table = P.parseCast('== Cast ==\n{| class="wikitable"\n| [[A B]] || Role\n|}\n');
ck(table.links.length === 0, 'tables are skipped on purpose');
const inline = P.parseCast('{{Infobox film\n| starring = [[Ram Charan]]<br>[[Kajal Aggarwal]]<br/>[[Srihari]]\n| music = [[M. M. Keeravani]]\n}}\n');
ck(['Ram Charan', 'Kajal Aggarwal', 'Srihari'].every(t => inline.links.some(l => l.target === t)) && !inline.links.some(l => l.target === 'M. M. Keeravani'), 'starring with <br> separators, stops at the next infobox field');
const ubl = P.parseCast('{{Infobox film\n| starring = {{ubl|[[Prabhas]]|[[Anushka Shetty|Anushka]]}}\n}}');
ck(ubl.links.map(l => l.target).join() === 'Prabhas,Anushka Shetty', 'unbulleted list template keeps the pipes inside links');
ck(P.filmTitle('Mirai (2025 film)') === 'Mirai' && P.filmTitle('Eega (Telugu film)') === 'Eega' && P.filmTitle('Vikram (2022 Tamil film)') === 'Vikram' && P.filmTitle('Pushpa: The Rise') === 'Pushpa: The Rise', 'film titles lose their disambiguation');
const crew = P.parseCrew('{{Infobox film\n| director = [[S. S. Rajamouli]]\n| starring = [[Prabhas]]\n| music = [[M. M. Keeravani]]\n| cinematography = [[K. K. Senthil Kumar]]\n}}\n');
ck(crew.links.map(l => l.target).join() === 'S. S. Rajamouli,M. M. Keeravani', 'reads the infobox director and music lines, nothing else');
ck(P.bareName('Nani (actor)') === 'Nani' && P.bareName('Vijay') === 'Vijay', 'person names lose their disambiguation');

// ---- importer against a fake Wikipedia
const art = {
  'Srimanthudu': srimanthudu,
  'Baahubali: The Beginning': '{{Infobox film\n| starring = [[Prabhas]]<br>[[Rana Daggubati]]\n}}\n== Cast ==\n* [[Prabhas]] as Shivudu\n* [[Rana Daggubati]] as Bhallaladeva\n* [[Samantha Ruth Prabhu]] as Cameo\n',
  'Master (2021 film)': '== Cast ==\n* [[Vijay (actor)|Vijay]] as JD\n* [[Vijay Sethupathi]] as Bhavani\n',
  'Kaththi (film)': '== Cast ==\n* [[Vijay (actor)|Vijay]] as Kathiresan\n* [[Samantha Ruth Prabhu|Samantha]] as Ankita\n',
  'Eega (film)': '== Cast ==\n* [[Nani (actor)|Nani]] as Nani\n* [[Samantha Ruth Prabhu]] as Bindu\n',
  'Theri': '== Cast ==\n* [[Vijay (actor)|Vijay]] as Vijayakumar\n* [[Samantha Ruth Prabhu]] as Mithra\n',
  'Mersal': '== Cast ==\n* [[Vijay (actor)|Vijay]] as Vetrimaaran\n* [[Samantha Ruth Prabhu]] as Tara\n',
  'Oka Cinema': '== Cast ==\n* [[Prabhas]] as Hero\n',                                       // one deck actor only: not written
  'Wrong Vijay': '== Cast ==\n* [[Vijay (director)|Vijay]] as himself\n* [[Prabhas]] as Raju\n',   // the other Vijay must not become the card
};
for (let i = 0; i < 3; i++) art['Prabhas Film ' + i] = '== Cast ==\n* [[Prabhas]] as Hero\n* [[Prabhas Sreenu]] as Friend\n* [[Mahesh Babu]] as Villain\n';
art['Bilingual Film'] = '== Cast ==\n* [[Nani]] as Hero\n* [[Samantha Ruth Prabhu|Samantha]] as Heroine\n';          // made in both languages: in a Telugu and a Tamil category
for (let i = 0; i < 6; i++) art['Comedy Film ' + i] = '== Cast ==\n* [[Mahesh Babu]] as A\n* [[Jagapathi Babu]] as B\n* [[Prabhas Sreenu]] as Comedian\n';   // Prabhas Sreenu, a different actor, mostly in films without Prabhas
const cats = {'Category:2015 Tamil-language films': ['Bilingual Film'], 'Category:2015 Telugu-language films': ['Bilingual Film', 'Srimanthudu', 'Baahubali: The Beginning', 'Eega (film)', 'Oka Cinema', ...Array.from({length: 3}, (_, i) => 'Prabhas Film ' + i), ...Array.from({length: 6}, (_, i) => 'Comedy Film ' + i)], 'Category:2021 Tamil-language films': ['Master (2021 film)'], 'Category:2014 Tamil-language films': ['Kaththi (film)', 'Wrong Vijay'], 'Category:2016 Tamil-language films': ['Theri'], 'Category:2017 Tamil-language films': ['Mersal']};
const srv = http.createServer((req, res) => {
  const q = new URL(req.url, 'http://x').searchParams; res.setHeader('content-type', 'application/json');
  if (q.get('list') === 'categorymembers') return res.end(JSON.stringify({batchcomplete: true, query: {categorymembers: (cats[q.get('cmtitle')] || []).map(title => ({title}))}}));
  const pages = (q.get('titles') || '').split('|').map(t => art[t] ? {title: t, revisions: [{slots: {main: {content: art[t]}}}]} : {title: t, missing: true});
  res.end(JSON.stringify({batchcomplete: true, query: {pages}}));
});
srv.listen(0, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wikitest-')), deck = path.join(dir, 'deck'); fs.mkdirSync(deck);
  const people = ['Mahesh Babu', 'Jagapathi Babu', 'Prabhas', 'Rana Daggubati', 'Samantha', 'Nani', 'Vijay', 'Vijay Sethupathi'];
  const b36 = k => k.toString(36).padStart(2, '0'), id = n => b36(people.indexOf(n));
  fs.writeFileSync(path.join(deck, 'people.txt'), people.map((n, k) => `${b36(k)}|${n}|H`).join('\n') + '\n');
  const known = [['Srimanthudu', 2015, ['Mahesh Babu', 'Jagapathi Babu']], ['Baahubali: The Beginning', 2015, ['Prabhas', 'Rana Daggubati']], ['Eega', 2015, ['Nani', 'Samantha']],
    ['Master', 2021, ['Vijay', 'Vijay Sethupathi']], ['Kaththi', 2014, ['Vijay', 'Samantha']], ['Theri', 2016, ['Vijay', 'Samantha']], ['Mersal', 2017, ['Vijay', 'Samantha']],
    ...Array.from({length: 3}, (_, i) => ['Prabhas Film ' + i, 2015, ['Prabhas', 'Mahesh Babu']]), ...Array.from({length: 6}, (_, i) => ['Comedy Film ' + i, 2015, ['Mahesh Babu', 'Jagapathi Babu']])];
  const lines = known.map(([t, y, who]) => `${t}|${y}|${who.map(id).join('')}`);
  ['films1.txt', 'films2.txt', 'films3.txt'].forEach((f, k) => fs.writeFileSync(path.join(deck, f), (k === 0 ? lines.join('\n') + '\n' : '')));
  const out = path.join(dir, 'wiki-films.txt'), rep = path.join(dir, 'wiki-report.txt');
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'tools', 'wiki-import.js')], {env: {...process.env, WIKI_API: `http://127.0.0.1:${srv.address().port}/w/api.php`, DECK_DIR: deck, WIKI_OUT: out, WIKI_TAMIL: path.join(dir, 'wiki-tamil.txt'), WIKI_REPORT: rep, WIKI_NAMES: path.join(dir, 'wiki-names.txt'),
    WIKI_YEARS: '2012-2021', WIKI_LANGS: 'Telugu,Tamil', WIKI_DELAY_MS: '0', WIKI_MIN_ARTICLES: '1'}});
  let log = ''; child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  child.on('exit', code => {
    ck(code === 0, 'importer finishes (' + code + ')'); if (code) console.log(log);
    const got = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').trim().split('\n').filter(Boolean) : [];
    const find = t => got.find(l => l.startsWith(t + '|'));
    ck(/Mahesh Babu/.test(find('Srimanthudu') || '') && /Jagapathi Babu/.test(find('Srimanthudu') || '') && /Samantha/.test(find('Srimanthudu') || '') && /Rana Daggubati/.test(find('Srimanthudu') || ''), 'plain and linked names both found (Rana Daggubati was plain text)');
    ck(!/Prabhas/.test(find('Srimanthudu') || ''), 'a name only in the plot is not added');
    ck(/Prabhas/.test(find('Baahubali: The Beginning') || '') && /Samantha/.test(find('Baahubali: The Beginning') || ''), 'a film gets its extra actor from Wikipedia (Samantha in Baahubali): ' + find('Baahubali: The Beginning'));
    ck(find('Master') && /Vijay/.test(find('Master')) && /Vijay Sethupathi/.test(find('Master')), 'Vijay and Vijay Sethupathi are both found in Master: ' + find('Master'));
    ck(find('Kaththi') && /Vijay;Samantha|Samantha;Vijay/.test(find('Kaththi')), '"(film)" is dropped from the title and the card name is used: ' + find('Kaththi'));
    ck(find('Comedy Film 0') === 'Comedy Film 0|2015|Mahesh Babu;Jagapathi Babu', 'a look-alike name (Prabhas Sreenu) does not turn into the Prabhas card: ' + find('Comedy Film 0'));
    ck(!find('Oka Cinema'), 'a film with one deck actor is not written');
    ck(!find('Wrong Vijay'), 'the other Vijay ("Vijay (director)") does not become the card');
    ck(/Information|CC BY-SA/.test(fs.readFileSync(rep, 'utf8')), 'report carries the license line');
    const tm = fs.existsSync(path.join(dir, 'wiki-tamil.txt')) ? fs.readFileSync(path.join(dir, 'wiki-tamil.txt'), 'utf8').trim().split('\n').filter(Boolean) : [];
    const tfind = t => tm.find(l => l.startsWith(t + '|'));
    ck(tfind('Master') && tfind('Kaththi') && tfind('Theri') && tfind('Mersal'), 'Tamil-language films are listed in the Tamil file: ' + tm.join(' / '));
    ck(!tfind('Srimanthudu') && !tfind('Baahubali: The Beginning'), 'Telugu films are not in the Tamil file');
    ck(!tfind('Bilingual Film'), 'a film in both a Telugu and a Tamil category is not called Tamil');
    ck(tfind('Kaththi') === 'Kaththi|2014|Vijay;Samantha' || tfind('Kaththi') === 'Kaththi|2014|Samantha;Vijay', 'the Tamil file carries the deck cards in the cast: ' + tfind('Kaththi'));
    const nm = fs.existsSync(path.join(dir, 'wiki-names.txt')) ? fs.readFileSync(path.join(dir, 'wiki-names.txt'), 'utf8') : '';
    ck(/^Samantha\|Samantha Ruth Prabhu/m.test(nm) && /^Vijay\|Vijay \(actor\)/m.test(nm) && !/Prabhas Sreenu/.test(nm), 'writes the card -> Wikipedia link names file for the live check');
    srv.close(); process.exit(fails ? 1 : 0);
  });
});
