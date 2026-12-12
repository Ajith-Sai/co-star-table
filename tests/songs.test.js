/* Which album is the film, and where the hook is. Fixtures copy the shape of Apple's search results. */
const S = require('../public/js/songmatch.js');
let fails = 0; const ck = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const D = {people: [{name: 'Devi Sri Prasad', role: 'M'}, {name: 'Allu Arjun', role: 'H'}, {name: 'Mani Sharma', role: 'M'}]};
const film = (t, y, m = [0], alt = []) => ({i: 1, t, y, m, alt});
const alb = (name, o = {}) => Object.assign({wrapperType: 'collection', collectionType: 'Album', collectionId: Math.floor(Math.random() * 1e9), collectionName: name, artistName: 'Various Artists', primaryGenreName: 'Telugu', releaseDate: '2024-01-01T08:00:00Z'}, o);
const trk = (name, album, o = {}) => Object.assign({wrapperType: 'track', kind: 'song', trackName: name, collectionName: album, collectionId: 7, artistName: 'Singer', primaryGenreName: 'Telugu', releaseDate: '2024-01-01T08:00:00Z', previewUrl: 'https://a/p.m4a', trackNumber: 1}, o);
const accepts = (f, results) => { const r = S.rank(S.context(D, f), results); return r.albums.length + r.singles.length > 0; };

ck(!accepts(film('Dil', '2003'), [alb('Dil Chahta Hai', {primaryGenreName: 'Bollywood', releaseDate: '2001-01-01T00:00:00Z'})]), '"Dil" is not "Dil Chahta Hai"');
ck(!accepts(film('Dil', '2003'), [trk('Dil Chahta Hai', 'Dil Chahta Hai (Original Motion Picture Soundtrack)', {primaryGenreName: 'Bollywood'})]), 'nor is a song from it');
ck(!accepts(film('Dil', '2003'), [alb('Dil', {primaryGenreName: 'Bollywood', releaseDate: '1990-01-01T00:00:00Z'})]), 'a Hindi film with the same title and another year is not the Telugu film');
ck(accepts(film('Dil', '2003'), [alb('Dil (Original Motion Picture Soundtrack)', {releaseDate: '2003-06-01T00:00:00Z'})]), 'the Telugu "Dil" is found');
ck(!accepts(film('Arya', '2004'), [alb('Arya 2', {releaseDate: '2009-01-01T00:00:00Z'})]), '"Arya" is not "Arya 2"');
ck(accepts(film('Arya 2', '2009'), [alb('Arya 2 (Original Motion Picture Soundtrack)', {releaseDate: '2009-01-01T00:00:00Z'})]), '"Arya 2" is');
ck(accepts(film('The RajaSaab', '2026'), [alb('The Raja Saab (Telugu)', {releaseDate: '2026-01-01T00:00:00Z'})]), 'spacing differences: RajaSaab and Raja Saab');
ck(accepts(film('Hanu Man', '2024'), [alb('HanuMan (Telugu)', {releaseDate: '2024-01-01T00:00:00Z'})]), 'Hanu Man and HanuMan');
ck(accepts(film('Devara', '2024'), [alb('Devara Part 1 (Telugu)')]), '"Devara" finds "Devara Part 1"');
ck(!accepts(film('Devara', '2024'), [alb('Devara Part 1 (Hindi)', {primaryGenreName: 'Bollywood'})]), 'but not the Hindi release');
ck(accepts(film('Pushpa 2: The Rule', '2024'), [alb('Pushpa 2 - The Rule (Telugu)')]) && accepts(film('Pushpa 2: The Rule', '2024'), [alb('Pushpa 2 (Telugu)')]), 'a subtitle may be left out');
ck(!accepts(film('Pushpa', '2021'), [alb('Pushpa 2 - The Rule (Telugu)')]), '"Pushpa" is not "Pushpa 2"');
ck(accepts(film('Singam II', '2013'), [alb('Singam 2 (Original Motion Picture Soundtrack)', {primaryGenreName: 'Tamil', releaseDate: '2013-01-01T00:00:00Z'})]), 'Roman numerals: Singam II is Singam 2');
ck(accepts(film('Anniyan', '2005', [0], ['Aparichitudu']), [alb('Aparichitudu (Original Motion Picture Soundtrack)', {releaseDate: '2005-01-01T00:00:00Z'})]), 'a Telugu dubbed title finds its album');
{ const r = S.rank(S.context(D, film('Leo', '2023')), [trk('Naa Ready', 'Naa Ready (From "Leo") - Single', {primaryGenreName: 'Tamil', releaseDate: '2023-06-01T00:00:00Z'}), trk('Leo Das Entry', 'Leo Das Entry - Single')]);
  ck(r.albums.length === 0 && r.singles.length === 1 && r.singles[0].track.trackName === 'Naa Ready', 'a single named for the film counts, a song that merely has the word does not'); }
{ const r = S.rank(S.context(D, film('Devara', '2024')), [alb('Devara Part 1 (Telugu)', {collectionId: 11}), alb('Devara Part 1 (Tamil)', {collectionId: 12, primaryGenreName: 'Tamil'}), alb('Devara Part 1', {collectionId: 13, primaryGenreName: 'Telugu', artistName: 'Anirudh Ravichander'})]);
  ck(r.albums.length >= 2 && r.albums[0].id !== 12 && r.albums[0].tier === 2, 'a Telugu album comes before the Tamil one (a bare Tamil dub is dropped)'); }
{ const r = S.rank(S.context(D, film('Pushpa', '2021')), [alb('Pushpa (Original Motion Picture Soundtrack)', {collectionId: 21, artistName: 'Devi Sri Prasad', releaseDate: '2021-12-01T00:00:00Z'}), alb('Pushpa (Original Motion Picture Soundtrack)', {collectionId: 22, artistName: 'Someone Else', releaseDate: '1999-01-01T00:00:00Z', primaryGenreName: 'Telugu'})]);
  ck(r.albums[0].id === 21, 'music director and year pick between two albums of the same name'); }
{ const t = S.playable([trk('Pushpa Theme BGM', 'A', {trackNumber: 1}), trk('Srivalli', 'A', {trackNumber: 2}), trk('Silent', 'A', {trackNumber: 3, previewUrl: ''}), trk('Oo Antava', 'A', {trackNumber: 4}), {wrapperType: 'collection', collectionName: 'A'}]);
  ck(t.map(x => x.trackName).join() === 'Srivalli,Oo Antava,Pushpa Theme BGM', 'songs come before score pieces, tracks without a preview and the album row are dropped'); }
/* the hook: a quiet intro then a loud chorus */
{ const rate = 8000, sec = 30, ch = new Float32Array(rate * sec); for (let i = 0; i < ch.length; i++) { const t = i / rate, amp = t < 9 ? 0.05 : t < 21 ? 0.6 : 0.2; ch[i] = amp * Math.sin(2 * Math.PI * 220 * t); }
  const at = S.hookStart(ch, rate, 10); ck(at >= 8.5 && at <= 12, 'the clip starts where it gets loud, not at the intro (' + at + 's)'); }
{ const rate = 8000, ch = new Float32Array(rate * 30).fill(0.3); const at = S.hookStart(ch, rate, 10); ck(at >= 1.5 && at <= 20, 'an even song is not started at second zero (' + at + 's)'); }
{ const at = S.hookStart(new Float32Array(8000 * 8).fill(0.3), 8000, 10); ck(at === 0, 'a preview shorter than the clip starts at zero'); }
/* Hari Hara Veera Mallu on Apple: Telugu only as singles, plus a full Kannada album. The Telugu singles must win. */
{ const f = film('Hari Hara Veera Mallu', '2025'), ctx = S.context(D, f);
  const r = S.rank(ctx, [alb('Hari Hara Veera Mallu (Kannada) [Original Motion Picture Soundtrack]', {collectionId: 5, primaryGenreName: 'Kannada', releaseDate: '2025-07-24T00:00:00Z'}),
    trk('Taara Taara', 'Taara Taara (From "Hari Hara Veera Mallu") [Telugu] - Single', {primaryGenreName: 'Soundtrack', releaseDate: '2025-05-28T00:00:00Z'}),
    trk('Taara Taara', 'Taara Taara (From "Hari Hara Veera Mallu") [Kannada] - Single', {primaryGenreName: 'Kannada', releaseDate: '2025-05-28T00:00:00Z', previewUrl: 'https://a/k.m4a'}),
    trk('Taara Taara', 'Hari Hara Veera Mallu (Hindi) [Original Motion Picture Soundtrack]', {primaryGenreName: 'Bollywood', releaseDate: '2025-05-28T00:00:00Z'})]);
  const src = S.sources(r);
  ck(src[0].type === 'singles' && src[0].tracks.length === 1 && /Telugu/.test(src[0].tracks[0].collectionName), 'Telugu singles come before a Kannada album (' + JSON.stringify(src.map(x => x.type)) + ')');
  ck(S.topTier(r) === 2, 'top language tier is Telugu'); }
{ const r = S.rank(S.context(D, film('Kaithi', '2019')), [alb('Kaithi (Original Motion Picture Soundtrack)', {primaryGenreName: 'Tamil', releaseDate: '2019-01-01T00:00:00Z'})]);
  ck(S.topTier(r) === 0 && S.sources(r)[0].type === 'album', 'a Tamil original is still used when nothing else exists, and flagged as another language'); }
{ const r = S.rank(S.context(D, film('Thandel', '2025')), [alb('Thandel (Original Motion Picture Soundtrack)', {primaryGenreName: 'Soundtrack', releaseDate: '2025-01-01T00:00:00Z'})]);
  ck(S.topTier(r) === 1, 'an unlabelled soundtrack is accepted without asking again'); }
/* Mirai on Apple: unrelated music with the same name, and the real Telugu singles */
{ const f = film('Mirai', '2025', []), r = S.rank(S.context(D, f), [
    alb('Mirai - Single', {artistName: 'Bibas Music', primaryGenreName: 'Pop', releaseDate: '2024-03-07T00:00:00Z'}),
    alb('MIRAI - EP', {artistName: 'ME:I', primaryGenreName: 'J-Pop', releaseDate: '2024-04-15T00:00:00Z'}),
    alb('Mirai (Original Motion Picture Soundtrack)', {artistName: 'Masakatsu Takagi', primaryGenreName: 'Soundtrack', releaseDate: '2020-01-31T00:00:00Z'}),
    trk('Vibe Undi', 'Vibe Undi (From "Mirai") [Telugu] - Single', {primaryGenreName: 'Soundtrack', releaseDate: '2025-07-26T00:00:00Z'})]);
  ck(r.albums.length === 0 && r.singles.length === 1 && r.singles[0].tier === 2, 'Mirai: pop single, J-Pop EP and the anime score are out, the Telugu single is in (' + r.albums.length + ' albums, ' + r.singles.length + ' singles)'); }
{ const r = S.rank(S.context(D, film('Thandel', '2025', [])), [alb('Thandel (Original Motion Picture Soundtrack)', {primaryGenreName: 'Soundtrack', artistName: 'Devi Sri Prasad'})]);
  ck(r.albums.length === 1, 'an unlabelled soundtrack from the right year is kept'); }
/* Apple spells it Aarya, Baahubali: spelling differences between the deck and the catalogue */
ck(accepts(film('Arya', '2004'), [alb('Aarya (Original Motion Picture Soundtrack)', {releaseDate: '2004-01-01T00:00:00Z'})]), 'Arya is Aarya');
ck(!accepts(film('Arya', '2004'), [alb('Aarya - 2 (Original Motion Picture Soundtrack)', {releaseDate: '2009-11-01T00:00:00Z'})]), 'but Arya is not Aarya - 2');
ck(accepts(film('Arya 2', '2009'), [alb('Aarya - 2 (Original Motion Picture Soundtrack)', {releaseDate: '2009-11-01T00:00:00Z'})]), 'and Arya 2 is');
ck(accepts(film('Bahubali: The Beginning', '2015'), [alb('Baahubali - The Beginning (Original Motion Picture Soundtrack)', {releaseDate: '2015-06-01T00:00:00Z'})]), 'Bahubali is Baahubali');
{ const r = S.rank(S.context(D, film('Arya', '2004')), [alb('Aarya (Original Motion Picture Soundtrack)', {collectionId: 1, primaryGenreName: 'Malayalam', releaseDate: '2004-04-16T00:00:00Z'}), alb('Aarya (Original Motion Picture Soundtrack)', {collectionId: 2, primaryGenreName: 'Telugu', releaseDate: '2004-01-01T00:00:00Z'})]);
  ck(r.albums[0].id === 2, 'the Telugu Aarya, not the Malayalam dub'); }
/* A Tamil film released in Telugu: names in brackets are names of the film, and only the Telugu release plays */
const dub = (t, y, tel = [], alt = tel) => ({i: 1, t, y, m: [0], alt, tel});
ck(accepts(film('Paiyaa (Awara)', '2010'), [alb('Awara (Original Motion Picture Soundtrack)', {releaseDate: '2010-04-01T00:00:00Z'})]), 'Paiyaa (Awara) finds the Telugu album Awara');
{ const f = film('Paiyaa (Awara)', '2010'), r = S.rank(S.context(D, f), [alb('Paiyaa (Original Motion Picture Soundtrack)', {collectionId: 31, primaryGenreName: 'Tamil', releaseDate: '2010-04-01T00:00:00Z'}), alb('Paiyaa (Original Motion Picture Soundtrack)', {collectionId: 32, primaryGenreName: 'Soundtrack', releaseDate: '2010-04-01T00:00:00Z'}), alb('Awara (Original Motion Picture Soundtrack)', {collectionId: 33, releaseDate: '2010-04-01T00:00:00Z'})]);
  ck(r.albums.length === 1 && r.albums[0].id === 33, 'a bracketed Telugu name means Telugu only: the Tamil Paiyaa albums are dropped'); }
{ const c = S.context(D, film('Singam (Yamudu)', '2010')); ck(c.dubbed && c.local[0] === 'Yamudu' && c.title === 'Singam', 'the name in brackets is the Telugu name, the rest is the title'); }
{ const f = dub('Theri', '2016', ['Policeodu']);
  ck(!accepts(f, [alb('Theri (Original Motion Picture Soundtrack)', {primaryGenreName: 'Tamil', releaseDate: '2016-01-01T00:00:00Z'})]), 'Theri: the Tamil album does not play');
  ck(!accepts(f, [alb('Theri (Original Motion Picture Soundtrack)', {primaryGenreName: 'Soundtrack', releaseDate: '2016-01-01T00:00:00Z'})]), 'Theri: nor an unlabelled album under the Tamil title');
  ck(accepts(f, [alb('Policeodu (Original Motion Picture Soundtrack)', {primaryGenreName: 'Soundtrack', releaseDate: '2016-04-01T00:00:00Z'})]), 'Theri: the album under its Telugu name plays');
  ck(accepts(f, [alb('Theri (Telugu)', {releaseDate: '2016-01-01T00:00:00Z'})]), 'Theri: a release labelled Telugu plays');
  ck(!accepts(f, [alb('Policeodu (Original Motion Picture Soundtrack)', {primaryGenreName: 'Tamil', releaseDate: '2016-04-01T00:00:00Z'})]), 'Theri: a Tamil-labelled album never plays, whatever its name');
  const t = S.terms(S.context(D, f)); ck(t[0] === 'Theri' && t.includes('Policeodu'), 'the Telugu name is one of the search words'); }
ck(!accepts(dub('Kaithi', '2019', ['Khaidi']), [alb('Khaidi (Original Motion Picture Soundtrack) - EP', {releaseDate: '1983-01-01T00:00:00Z', artistName: 'S. P. Balasubrahmanyam & S. Janaki'})]), 'Kaithi: the 1983 Telugu Khaidi is another film');
ck(accepts(dub('Kaithi', '2019', ['Khaidi']), [alb('Khaidi (Original Motion Picture Soundtrack) - EP', {releaseDate: '2019-10-25T00:00:00Z'})]), 'Kaithi: a Khaidi album from the same year is');
{ const f = dub('Dasavathaaram', '2008', ['Dasavatharam']);
  ck(!accepts(f, [alb('Dasavatharam (Original Motion Picture Soundtrack)', {primaryGenreName: 'Soundtrack', releaseDate: '2008-06-01T00:00:00Z'})]), 'same title in both languages: an unlabelled album is not taken for the Telugu one');
  ck(accepts(f, [alb('Dasavatharam (Telugu)', {releaseDate: '2008-06-01T00:00:00Z'})]), 'but the one labelled Telugu is'); }
ck(accepts(film('Kaithi', '2019', [0], ['Khaidi']), [alb('Kaithi (Original Motion Picture Soundtrack)', {primaryGenreName: 'Tamil', releaseDate: '2019-10-01T00:00:00Z'})]), 'a film with no Telugu name listed keeps the old behaviour (Tamil as last resort)');

console.log(fails ? 'FAILURES ' + fails : 'SONGS OK'); process.exit(fails ? 1 : 0);
