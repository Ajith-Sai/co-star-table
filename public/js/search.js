/* Title and name matching, plus the autocomplete widget. Forgiving about spelling: "magadhira", "bahubali" and "rrr" all find their films. */
(function () {
'use strict';
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clean = s => fold(s).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const squeeze = s => clean(s).split(' ').map(w => w.replace(/(.)\1+/g, '$1').replace(/([bcdgjkpt])h/g, '$1').replace(/w/g, 'v')).join(' ');
function prefixDist(q, t) {
  const m = q.length; let prev = Array.from({length: m + 1}, (_, i) => i), best = m;
  for (let j = 1; j <= t.length; j++) {
    const cur = [j];
    for (let i = 1; i <= m; i++) cur[i] = Math.min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + (q[i - 1] === t[j - 1] ? 0 : 1));
    if (cur[m] < best) best = cur[m];
    prev = cur;
  }
  return best;
}
const D = Engine.D;
function index() {
  D.people.forEach(p => { p.ck = clean(p.name); p.sk = squeeze(p.name); p.skw = p.sk.split(' '); });
  D.films.forEach(f => { f.ck = clean(f.t); f.sk = squeeze(f.t); f.skw = f.sk.split(' '); f.ak = (f.alt || []).map(a => ({ck: clean(a), sk: squeeze(a)})); });   // alt = other titles of the same film
}
function scoreFilm(qc, qs, qt, ck, sk, skw) {
  if (ck === qc) return 1000;
  if (ck.startsWith(qc)) return 950;
  if (qs.length < 2) return -1;
  if (sk === qs) return 920;
  if (sk.startsWith(qs)) return 900;
  if (qt.every(t => skw.some(w => w.startsWith(t)))) return 700;
  if (qs.length >= 3 && sk.includes(qs)) return 600;
  if (qs.length >= 4) { const d = prefixDist(qs, sk.slice(0, qs.length + 3)); if (d <= Math.floor(qs.length / 4)) return 400 - d * 50; }
  return -1;
}
function searchFilms(q, limit = 7) {
  const qc = clean(q); if (qc.length < 2) return [];
  const qs = squeeze(q), qt = qs.split(' '), out = [];
  for (const f of D.films) {
    let s = scoreFilm(qc, qs, qt, f.ck, f.sk, f.skw);
    for (const a of f.ak || []) s = Math.max(s, scoreFilm(qc, qs, qt, a.ck, a.sk, a.sk.split(' ')) - 5);   // found by another title, a shade lower
    if (s >= 0) out.push([s + Math.min(f.m.length, 40) / 100 + (+f.y - 2000) / 10000, f]);   // films with the same title: the better-known one (more cast) first, then the newer
  }
  out.sort((a, b) => b[0] - a[0] || a[1].i - b[1].i);
  return out.slice(0, limit).map(x => ({f: x[1], label: Engine.filmLabel(x[1])}));
}
function searchPeople(q, limit = 6) {
  const qc = clean(q); if (qc.length < 2) return [];
  const qs = squeeze(q), qt = qs.split(' '), out = [];
  for (const p of D.people) {
    let s = -1;
    if (p.ck.startsWith(qc)) s = 950;
    else if (qs.length < 2) s = -1;
    else if (p.sk.startsWith(qs)) s = 900;
    else if (qt.every(t => p.skw.some(w => w.startsWith(t)))) s = 700;
    else if (qs.length >= 3 && p.sk.includes(qs)) s = 500;
    else if (qs.length >= 4) { const d = prefixDist(qs, p.sk.slice(0, qs.length + 3)); if (d <= Math.floor(qs.length / 4)) s = 300 - d * 40; }
    if (s >= 0) out.push([s + Math.min(p.films.length, 99) / 100, p]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.slice(0, limit).map(x => ({p: x[1], label: x[1].name}));
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const renderFilmOpt = it => `<span>${esc(it.f.t)}</span><small>${esc(it.f.y)}</small>`;
const renderPersonOpt = it => `<span>${esc(it.p.name)}</span><small>${Engine.ROLE[it.p.role][0]}</small>`;

/* Autocomplete: wires an input and a <ul> into a combobox. */
function makeAC({input, list, search, render, onPick, onInput}) {
  let items = [], act = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const draw = () => {
    list.innerHTML = items.map((it, i) => `<li role="option" id="${list.id}-${i}" data-i="${i}" aria-selected="${i === act}">${render(it)}</li>`).join('');
    list.hidden = !items.length; input.setAttribute('aria-expanded', String(!!items.length));
    if (act >= 0 && items.length) input.setAttribute('aria-activedescendant', `${list.id}-${act}`);
  };
  const pick = it => { input.value = it.label; items = []; close(); onPick(it); };
  input.addEventListener('input', () => { items = search(input.value); act = items.length ? 0 : -1; draw(); if (onInput) onInput(input.value, items); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); act = (act + 1) % items.length; draw(); }
    else if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); act = (act - 1 + items.length) % items.length; draw(); }
    else if (e.key === 'Enter' && act >= 0 && items[act]) { e.preventDefault(); pick(items[act]); }
    else if (e.key === 'Escape') close();
  });
  list.addEventListener('pointerdown', e => { const li = e.target.closest('li'); if (!li) return; e.preventDefault(); pick(items[+li.dataset.i]); });
  input.addEventListener('blur', () => setTimeout(close, 150));
}
window.Search = {fold, clean, squeeze, index, searchFilms, searchPeople, makeAC, renderFilmOpt, renderPersonOpt, esc};
})();
