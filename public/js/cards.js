/* Card faces. A card shows a real photo when one is available, and a clean poster-style tile with initials when not.
   Photos come from two places only, both supplied by the site owner or the player, never fetched from the web by the site:
   1. the server's public/photos folder (everyone sees these), named like  mahesh-babu.jpg
   2. a photo someone adds on their own device from the deck page (stored in that browser only). */
(function () {
'use strict';
const {esc, clean} = Search;
const D = Engine.D, ROLE = Engine.ROLE;
const slug = name => clean(name).replace(/ /g, '-');
let server = {}, local = {}, db = null;

function idb() {
  if (db) return db;
  db = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('costar-photos', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('p');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return db;
}
const tx = (mode, fn) => idb().then(d => new Promise((res, rej) => { const t = d.transaction('p', mode), s = t.objectStore('p'), q = fn(s); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));

async function load() {
  try { const r = await fetch('/api/photos'); const j = await r.json(); server = {}; for (const k in j.files || {}) server[k] = '/photos/' + encodeURIComponent(j.files[k]); } catch (e) {}
  try {
    const d = await idb();
    await new Promise(res => {
      const t = d.transaction('p', 'readonly'), s = t.objectStore('p'), q = s.openCursor();
      q.onsuccess = () => { const c = q.result; if (c) { try { local[c.key] = URL.createObjectURL(c.value); } catch (e) {} c.continue(); } };
      t.oncomplete = res; t.onerror = res;
    });
  } catch (e) {}
}
const photoOf = p => local[slug(p.name)] || server[slug(p.name)] || '';
const hasLocal = p => !!local[slug(p.name)];
const hasServer = p => !!server[slug(p.name)];

function resize(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const W = 360, H = 450, c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'), k = Math.max(W / img.width, H / img.height), w = img.width * k, h = img.height * k;
      g.drawImage(img, (W - w) / 2, Math.min(0, (H - h) * 0.18), w, h);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? res(b) : rej(new Error('Could not read that image.')), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That file is not an image the browser can open.')); };
    img.src = url;
  });
}
async function addPhoto(i, file) {
  const p = D.people[i], blob = await resize(file);
  await tx('readwrite', s => s.put(blob, slug(p.name)));
  if (local[slug(p.name)]) URL.revokeObjectURL(local[slug(p.name)]);
  local[slug(p.name)] = URL.createObjectURL(blob);
}
async function removePhoto(i) {
  const k = slug(D.people[i].name);
  await tx('readwrite', s => s.delete(k));
  if (local[k]) URL.revokeObjectURL(local[k]); delete local[k];
}
function initials(name) {
  const w = name.replace(/\(.*?\)/g, ' ').split(/[\s.]+/).filter(Boolean);
  if (!w.length) return '?';
  return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
}
/* o: {size, btn, act, sel, hl, dim, fresh} */
function html(i, o = {}) {
  const p = D.people[i], [label, cls] = ROLE[p.role], tag = o.btn ? 'button' : 'div', url = photoOf(p);
  const attrs = o.btn ? ` type="button" data-act="${o.act || 'pick'}" data-card="${i}" aria-pressed="${!!o.sel}" aria-label="${esc(p.name)}, ${label}${o.hl ? ', can play' : ''}"` : '';
  return `<${tag} class="card r-${cls}${o.size ? ' ' + o.size : ''}${o.sel ? ' sel' : ''}${o.hl ? ' hl' : ''}${o.dim ? ' dim' : ''}${o.fresh ? ' fresh' : ''}"${attrs}><span class="pic"><span class="ph" aria-hidden="true"><span class="ini">${esc(initials(p.name))}</span></span>${url ? `<img class="face" src="${esc(url)}" alt="" loading="lazy" decoding="async" draggable="false">` : ''}<span class="band">${label}</span>${o.hl ? '<span class="tag">Can play</span>' : ''}</span><span class="nm">${esc(p.name)}</span><span class="ct">${p.films.length} films</span></${tag}>`;
}
/* a photo that fails to load just disappears and the initials tile shows instead */
document.addEventListener('error', e => { const t = e.target; if (t && t.tagName === 'IMG' && t.classList.contains('face')) t.remove(); }, true);
window.Cards = {slug, load, photoOf, hasLocal, hasServer, addPhoto, removePhoto, html};
})();
