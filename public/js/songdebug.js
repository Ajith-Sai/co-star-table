(async () => {
  const out = document.getElementById('out'), log = t => { out.textContent += '\n' + t; };
  const texts = await Promise.all(['people', 'films1', 'films2', 'films3'].map(n => fetch('/data/' + n + '.txt').then(r => r.text())));
  Engine.loadData(texts);
  const q = new URLSearchParams(location.search), names = (q.get('t') || 'Dil,Devara').split(',');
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
