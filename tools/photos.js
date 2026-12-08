#!/usr/bin/env node
/* Helper for card photos.
     node tools/photos.js list    writes public/photos/names.txt (the file name each card expects)
     node tools/photos.js check   shows which cards already have a photo and which do not
   Photos are plain image files in public/photos, named exactly as listed, for example  mahesh-babu.jpg  (.jpg .jpeg .png .webp .avif). */
const fs = require('fs'), path = require('path');
const Engine = require('../public/js/engine.js');
const pub = path.join(__dirname, '..', 'public');
Engine.loadData(['people.txt', 'films1.txt', 'films2.txt', 'films3.txt'].map(f => fs.readFileSync(path.join(pub, 'data', f), 'utf8')));
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = n => fold(n).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/ /g, '-');
const have = {};
try { for (const f of fs.readdirSync(path.join(pub, 'photos'))) { const m = /^(.+)\.(jpe?g|png|webp|avif)$/i.exec(f); if (m) have[m[1].toLowerCase()] = f; } } catch (e) {}
const rows = Engine.D.people.map(p => ({slug: slug(p.name), name: p.name, role: Engine.ROLE[p.role][0], films: p.films.length}));
const cmd = process.argv[2] || 'check';
if (cmd === 'list') {
  const out = ['file name (use .jpg, .jpeg, .png, .webp or .avif)\tcard\trole\tfilms in the deck'].concat(rows.slice().sort((a, b) => b.films - a.films).map(r => `${r.slug}.jpg\t${r.name}\t${r.role}\t${r.films}`));
  fs.writeFileSync(path.join(pub, 'photos', 'names.txt'), out.join('\n') + '\n');
  console.log(`Wrote public/photos/names.txt (${rows.length} cards, most-played first).`);
} else {
  const missing = rows.filter(r => !have[r.slug]).sort((a, b) => b.films - a.films), found = rows.length - missing.length;
  console.log(`${found} of ${rows.length} cards have a photo.`);
  const orphans = Object.keys(have).filter(k => !rows.some(r => r.slug === k));
  if (orphans.length) console.log('Files that do not match any card name (check the spelling):\n  ' + orphans.map(k => have[k]).join('\n  '));
  if (missing.length) console.log('Still missing, most-played cards first:\n  ' + missing.slice(0, 40).map(r => `${r.slug}.jpg  (${r.name})`).join('\n  ') + (missing.length > 40 ? `\n  ... and ${missing.length - 40} more. Run "node tools/photos.js list" for the full list.` : ''));
}
