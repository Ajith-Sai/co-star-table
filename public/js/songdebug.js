(async () => {
  const out = document.getElementById('out'), log = t => { out.textContent += '\n' + t; };
  const texts = await Promise.all(['people', 'films1', 'films2', 'films3'].map(n => fetch('/data/' + n + '.txt').then(r => r.text())));
  Engine.loadData(texts);
  const q = new URLSearchParams(location.search), names = (q.get('t') || 'Dil,Devara').split(',');
  if (q.get('raw')) {
    const f = Engine.D.films.find(x => x.t.toLowerCase() === q.get('raw').toLowerCase()) || Engine.D.films.find(x => x.t.toLowerCase().startsWith(q.get('raw').toLowerCase())), ctx = SongMatch.context(Engine.D, f);
    log('film ' + f.t + ' ' + f.y + ' md=' + ctx.mdName + ' forms=' + ctx.forms.map(x => x.key).join(','));
    for (const [e, term] of [['album', q.get('term') || f.t], ['song', q.get('term') || f.t]]) {
      const u = new URL('https://itunes.apple.com/search'); u.searchParams.set('term', term); u.searchParams.set('country', q.get('c') || 'IN'); u.searchParams.set('media', 'music'); u.searchParams.set('entity', e); u.searchParams.set('limit', e === 'song' ? '40' : '25');
      const res = (await (await fetch(u)).json()).results || []; log('== ' + e + ' ' + term + ': ' + res.length);
      res.forEach(r => { const j = SongMatch.judge(ctx, r); if (q.get('ok') && !j) return; log((j ? 't' + j.tier + ' ' : '') + ((j ? '[' + j.kind + ' ' + j.s + '] ' : '[x] ') + (r.collectionName || '') + ' | ' + (r.trackName || '') + ' | ' + r.artistName + ' | ' + r.primaryGenreName + ' | ' + String(r.releaseDate).slice(0, 10))); });
    }
    log('done'); return;
  }
  const prep = q.get('prep') !== '0';
  out.textContent = 'films ' + Engine.D.films.length;
  for (const n of names) {
    const f = Engine.D.films.find(x => x.t.toLowerCase() === n.trim().toLowerCase()) || Engine.D.films.find(x => x.t.toLowerCase().startsWith(n.trim().toLowerCase()));
    if (!f) { log(n + ': not in deck'); continue; }
    const t0 = Date.now();
    try {
      const list = await Songs.lookup(f);
      let line = f.t + ' (' + f.y + '): ' + list.length + ' songs in ' + (Date.now() - t0) + 'ms';
      if (list.length) { const tr = list[0]; line += ' | ' + tr.title + ' | ' + tr.album + ' | ' + tr.artist; if (prep) { const t1 = Date.now(); await Songs.prepare(tr); line += ' | at=' + (tr.at || 0).toFixed(1) + 's ' + (tr.src && tr.src.startsWith('blob') ? 'BLOB' : 'REMOTE') + ' ' + (Date.now() - t1) + 'ms'; } }
      log(line);
    } catch (e) { log(f.t + ': ERROR ' + e.message); }
    if (names.length > 3) await new Promise(r => setTimeout(r, 2500));
  }
  log('done');
})();
