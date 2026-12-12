/* A tiny stand-in for the English Wikipedia API, for tests. It knows a list of film articles and answers the two calls the web check makes:
   list=search (with a "did you mean" table) and prop=revisions (wikitext). mock.down = true makes every call fail. */
const http = require('http');

function wikitext({title, year, cast = [], director = '', music = ''}) {
  return `{{Infobox film\n| name = ${title}\n| director = ${director ? `[[${director}]]` : ''}\n| starring = ${cast.slice(0, 2).map(n => `[[${n}]]`).join('<br>')}\n| music = ${music ? `[[${music}]]` : ''}\n| released = ${year}\n}}\n'''${title}''' is a ${year} Indian Telugu-language film.\n\n== Plot ==\nSomebody is mentioned here: [[Not In Cast]].\n\n== Cast ==\n${cast.map(n => `* [[${n}]] as Someone`).join('\n')}\n\n== Crew ==\n* [[Some Producer]]\n\n== Reception ==\nPlain text.\n`;
}
function start(port, cb) {
  const mock = {pages: [], typos: {}, down: false, delay: 0, calls: [], wikitext};
  const srv = http.createServer((req, res0) => {
    const res = {setHeader: (...a) => res0.setHeader(...a), writeHead: (...a) => res0.writeHead(...a), end: b => setTimeout(() => res0.end(b), mock.delay || 0)};
    const u = new URL(req.url, 'http://x'), q = u.searchParams;
    mock.calls.push(q.get('action') + ':' + (q.get('srsearch') || q.get('titles')));
    if (mock.down) { res.writeHead(503); return res.end('down'); }
    res.setHeader('Content-Type', 'application/json');
    if (q.get('list') === 'search') {
      const raw = String(q.get('srsearch') || '').toLowerCase().replace(/\bfilm\b/g, '').replace(/\b(19|20)\d\d\b/g, '').replace(/[^a-z0-9 ]+/g, ' ').trim().replace(/\s+/g, ' ');
      const fix = mock.typos[raw];
      const hits = fix ? [] : mock.pages.filter(p => p.title.toLowerCase().replace(/\(.*\)/, '').replace(/[^a-z0-9 ]+/g, ' ').trim().replace(/\s+/g, ' ').startsWith(raw.split(' ')[0].slice(0, 4)) || (p.aka || []).some(a => a.toLowerCase() === raw)).map(p => ({title: p.title, snippet: (p.aka || []).some(a => a.toLowerCase() === raw) ? `${p.year} Indian Tamil-language film, dubbed in Telugu as <span class="searchmatch">${raw}</span>` : `<span>${p.title}</span> is a ${p.year} Indian Telugu-language film`}));
      return res.end(JSON.stringify({query: {search: hits, searchinfo: fix ? {suggestion: fix} : {}}}));
    }
    const want = String(q.get('titles') || '').split('|');
    return res.end(JSON.stringify({query: {pages: want.map(t => { const p = mock.pages.find(x => x.title === t); return p ? {title: p.title, revisions: [{slots: {main: {content: wikitext(p)}}}]} : {title: t, missing: true}; })}}));
  });
  srv.listen(port, '127.0.0.1', () => cb && cb(mock));
  mock.close = () => srv.close();
  return mock;
}
module.exports = {start, wikitext};
