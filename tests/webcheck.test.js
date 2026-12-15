/* The live Wikipedia check, against a fake Wikipedia (tests/mockwiki.js). */
const W = require('../lib/webcheck.js'), M = require('./mockwiki.js');
let fails = 0; const ck = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const P = (name, targets) => ({name, targets: targets || []});
const PORT = 4710;
const mock = M.start(PORT, async () => {
  const wc = W.create({api: `http://127.0.0.1:${PORT}/w/api.php`, timeout: 1500, total: 3000});
  mock.pages = [
    {title: 'Eega (film)', year: 2012, cast: ['Nani (actor)', 'Samantha Ruth Prabhu', 'Sudeep', 'Not Our Card'], director: 'S. S. Rajamouli', music: 'M. M. Keeravani'},
    {title: 'Vikram (2022 film)', year: 2022, cast: ['Kamal Haasan', 'Vijay Sethupathi', 'Fahadh Faasil']},
    {title: 'Vikram (1986 film)', year: 1986, cast: ['Kamal Haasan', 'Dimple Kapadia']},
    {title: 'Magadheera', year: 2009, cast: ['Ram Charan', 'Kajal Aggarwal', 'Dev Gill'], director: 'S. S. Rajamouli'},
    {title: 'Stub (film)', year: 2015, cast: []}
  ];
  mock.typos = {'magadhira': 'magadheera'};

  let r = await wc.run({title: 'Eega', year: 2012, people: [P('Nani'), P('Samantha', ['Samantha Ruth Prabhu'])]});
  ck(r.st === 'yes' && r.a === 1 && r.b === 1 && r.pg === 'Eega (film)' && r.url === 'https://en.wikipedia.org/wiki/Eega_(film)', 'both in the cast: yes, with the article link (' + JSON.stringify(r) + ')');
  r = await wc.run({title: 'Eega', year: 2012, people: [P('Nani'), P('Prabhas')]});
  ck(r.st === 'no' && r.a === 1 && r.b === 0, 'one missing: no, and it says which');
  r = await wc.run({title: 'Eega', year: 2012, people: [P('S. S. Rajamouli'), P('M. M. Keeravani')]});
  ck(r.st === 'yes', 'director and music director count as being in the film');
  r = await wc.run({title: 'Eega', year: 2012, people: [P('Not In Cast'), P('Nani')]});
  ck(r.st === 'no' && r.a === 0, 'a name only mentioned in the plot does not count');
  r = await wc.run({title: 'Eega', year: 2012, people: [P('Vijay'), P('Nani')]});
  ck(r.st === 'no', 'a one-word card name does not match a longer name (Vijay is not Vijay Sethupathi)');
  r = await wc.run({title: 'Vikram', year: 2022, people: [P('Vijay'), P('Kamal Haasan')]});
  ck(r.st === 'no' && r.pg === 'Vikram (2022 film)', 'the article for the right year is the one used, Vijay is not Vijay Sethupathi');
  r = await wc.run({title: 'Vikram', year: 2022, people: [P('Vijay Sethupathi'), P('Kamal Haasan')]});
  ck(r.st === 'yes' && r.pg === 'Vikram (2022 film)', 'Vikram 2022: both found in the 2022 article');
  r = await wc.run({title: 'Vikram', year: 1986, people: [P('Vijay Sethupathi'), P('Kamal Haasan')]});
  ck(r.st === 'no' && r.pg === 'Vikram (1986 film)', 'Vikram 1986: no');
  r = await wc.run({title: 'Stub', year: 2015, people: [P('Nani'), P('Sudeep')]});
  ck(r.st === 'unk' && /no readable cast/i.test(r.n), 'an article with no cast list is not a "no"');
  r = await wc.run({title: 'Nonexistent Movie', year: 2015, people: [P('Nani'), P('Sudeep')]});
  ck(r.st === 'unk' && !r.url, 'no article found: unknown');
  r = await wc.run({title: '', year: '', q: 'Magadhira', people: [P('Ram Charan'), P('Kajal Aggarwal')]});
  ck(r.st === 'yes' && r.pg === 'Magadheera', 'a typed title with a spelling slip is found through the search suggestion');
  r = await wc.run({title: '', year: '', q: 'eega', people: [P('Nani'), P('Sudeep')]});
  ck(r.st === 'yes', 'a typed title that our list does not have is looked up on its own');
  r = await wc.run({title: '', year: '', q: 'x', people: [P('Nani'), P('Sudeep')]});
  ck(r.st === 'unk', 'a one-letter title is not searched');
  const n0 = mock.calls.length; await wc.run({title: 'Eega', year: 2012, people: [P('Nani'), P('Sudeep')]}); ck(mock.calls.length === n0, 'answers are cached, so Wikipedia is not asked twice');
  mock.down = true; r = await wc.run({title: 'Magadheera', year: 2009, people: [P('Ram Charan'), P('Kajal Aggarwal')]});
  ck(r.st === 'unk' && /reach/i.test(r.n), 'Wikipedia down: unknown, never an exception'); mock.down = false;
  ck(W.personIn(P('Jr. NTR'), {links: [{target: 'N. T. Rama Rao Jr.', text: 'Jr NTR'}], names: []}), 'known alias matches (Jr. NTR)');
  ck(W.personIn(P('Nani', ['Nani (actor)']), {links: [{target: 'Nani (actor)', text: 'Nani'}], names: []}), 'link name recorded by the importer matches');
  /* the Telugu name of a Tamil film, and the deck cast of an article */
  mock.pages.push({title: 'Anniyan', year: 2005, cast: ['Vikram (actor)', 'Prakash Raj', 'Sadha'], director: 'S. Shankar', aka: ['Aparichitudu']});
  const ALL = [{id: 0, name: 'Vikram', targets: ['Vikram (actor)']}, {id: 1, name: 'Prakash Raj', targets: []}, {id: 2, name: 'Nani', targets: ['Nani (actor)']}, {id: 3, name: 'Sadha', targets: []}];
  r = await wc.run({q: 'Aparichitudu', people: [P('Vikram', ['Vikram (actor)']), P('Prakash Raj')], all: ALL});
  ck(r.st === 'yes' && r.pg === 'Anniyan', 'typed by its Telugu name, the Tamil film is found through its article text (' + JSON.stringify(r) + ')');
  ck(JSON.stringify(r.cast) === '[0,1,3]', 'the deck cards in the article come back, in the order the article lists them (' + JSON.stringify(r.cast) + ')');
  r = await wc.run({q: 'Aparichitudu', people: [P('Nani'), P('Prakash Raj')], all: ALL});
  ck(r.st === 'no' && r.pg === 'Anniyan', 'and a wrong pair for that film is still a no, naming the article');
  r = await wc.run({title: 'Eega', year: 2012, people: [P('Nani', ['Nani (actor)']), P('Sadha')], all: ALL});
  ck(r.cast.includes(2) && !r.cast.includes(0), 'a listed film also returns its cast cards');
  /* a Telugu release name from lib/dubbed-names.txt: the Tamil film is found even when its article never says that name, and a film with the same name is not mistaken for it */
  const {titleKeys} = require('../tools/titlekey.js');
  mock.pages.push({title: 'Theri (film)', year: 2016, cast: ['Vijay (actor)', 'Samantha Ruth Prabhu', 'Amy Jackson', 'Prabhu (actor)']}, {title: 'Policeodu (2016 film)', year: 2016, cast: ['Nani (actor)']});
  const wd = W.create({api: `http://127.0.0.1:${PORT}/w/api.php`, timeout: 1500, total: 3000, dubbed: [{keys: titleKeys('Policeodu'), title: 'Theri', year: 2016}]});
  r = await wd.run({title: '', year: '', q: 'Policeodu', people: [P('Samantha', ['Samantha Ruth Prabhu']), P('Amy Jackson')]});
  ck(r.st === 'yes' && r.pg === 'Theri (film)', 'the Telugu release name finds the Tamil film (' + JSON.stringify(r) + ')');
  r = await wd.run({title: '', year: '', q: 'policeodu', people: [P('Samantha', ['Samantha Ruth Prabhu']), P('Nani', ['Nani (actor)'])]});
  ck(r.st === 'no' && r.pg === 'Theri (film)', 'and a pair that is not in that film is a no, naming the article (' + JSON.stringify(r) + ')');
  mock.close(); console.log(fails ? 'FAILURES ' + fails : 'WEBCHECK OK'); process.exit(fails ? 1 : 0);
});
