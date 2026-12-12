/* Title and name matching, plus the autocomplete widget. Forgiving about spelling: "magadhira", "bahubali" and "rrr" all find their films. */
(function () {
'use strict';
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clean = s => fold(s).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const squeeze = s => clean(s).split(' ').map(w => w.replace(/(.)\1+/g, '$1').replace(/([bcdgjkpt])h/g, '$1').replace(/w/g, 'v')).join(' ');
/* A looser key for the way Telugu names get romanised: i/e and u/o are interchangeable, f is p, z is s, c is k, "ay" is "ai". "Magadhira" and "Magadheera" meet here. */
const loose = sk => sk.replace(/ay/g, 'ai').replace(/[iy]/g, 'e').replace(/u/g, 'o').replace(/f/g, 'p').replace(/z/g, 's').replace(/c/g, 'k').replace(/(.)\1+/g, '$1');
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
/* "O.M" and "D.J." are typed as one word: single letters that follow each other are joined ("o m operation mole" -> "om operation mole"). */
const initials = t => clean(t).split(' ').reduce((a, w) => { if (w.length === 1 && a.length && a[a.length - 1].one) a[a.length - 1].w += w; else a.push({w, one: w.length === 1}); return a; }, []).map(x => x.w).join(' ');
const D = Engine.D;
function index() {
  D.people.forEach(p => { p.ck = clean(p.name); p.sk = squeeze(p.name); p.skw = p.sk.split(' '); p.lk = loose(p.sk); });
  D.films.forEach(f => { f.ck = clean(f.t); f.sk = squeeze(f.t); f.skw = f.sk.split(' '); f.lk = loose(f.sk); f.ak = (f.alt || []).map(a => ({ck: clean(a), sk: squeeze(a), lk: loose(squeeze(a))}));   // alt = other titles of the same film
    const dotless = initials(f.t); if (dotless !== f.ck) f.ak.push({ck: dotless, sk: squeeze(dotless), lk: loose(squeeze(dotless))});   // "O.M: Operation Mole" is also typed "om operation mole"
  });
}
function scoreFilm(qc, qs, qt, ck, sk, skw, ql, lk) {
  if (ck === qc) return 1000;
  if (ck.startsWith(qc)) return 950;
  if (qs.length < 2) return -1;
  if (sk === qs) return 920;
  if (sk.startsWith(qs)) return 900;
  if (qt.every(t => skw.some(w => w.startsWith(t)))) return 700;
  if (qs.length >= 3 && sk.includes(qs)) return 600;
  if (ql && ql.length >= 3) {                                                    // spelled a little differently: Magadhira / Magadheera
    if (lk === ql) return 560;
    if (lk.startsWith(ql)) return 540;
    if (ql.length >= 4 && lk.includes(ql)) return 480;
  }
  if (qt.length > 1 && qt.every(t => skw.some(w => w.startsWith(t) || (t.length >= 4 && prefixDist(t, w.slice(0, t.length + 1)) <= 1)))) return 450;   // every word, each allowed one slip
  if (qs.length >= 4) { const d = prefixDist(qs, sk.slice(0, qs.length + 3)); if (d <= Math.floor(qs.length / 4)) return 400 - d * 50; }
  if (ql && ql.length >= 4) { const d = prefixDist(ql, lk.slice(0, ql.length + 3)); if (d <= Math.max(1, Math.floor(ql.length / 4))) return 300 - d * 40; }
  return -1;
}
function searchFilms(q, limit = 7) {
  const qc = clean(q); if (qc.length < 2) return [];
  const qs = squeeze(q), qt = qs.split(' '), ql = loose(qs), out = [];
  for (const f of D.films) {
    let s = scoreFilm(qc, qs, qt, f.ck, f.sk, f.skw, ql, f.lk);
    for (const a of f.ak || []) s = Math.max(s, scoreFilm(qc, qs, qt, a.ck, a.sk, a.sk.split(' '), ql, a.lk) - 5);   // found by another title, a shade lower
    if (s >= 0) out.push([s + Math.min(f.m.length, 40) / 100 + (+f.y - 2000) / 10000, f, s]);   // films with the same title: the better-known one (more cast) first, then the newer
  }
  out.sort((a, b) => b[0] - a[0] || a[1].i - b[1].i);
  return out.slice(0, limit).map(x => ({f: x[1], s: x[2], label: Engine.filmLabel(x[1])}));
}
function searchPeople(q, limit = 6) {
  const qc = clean(q); if (qc.length < 2) return [];
  const qs = squeeze(q), qt = qs.split(' '), ql = loose(qs), out = [];
  for (const p of D.people) {
    let s = -1;
    if (p.ck.startsWith(qc)) s = 950;
    else if (qs.length < 2) s = -1;
    else if (p.sk.startsWith(qs)) s = 900;
    else if (qt.every(t => p.skw.some(w => w.startsWith(t)))) s = 700;
    else if (qs.length >= 3 && p.sk.includes(qs)) s = 500;
    else if (qs.length >= 4) { const d = prefixDist(qs, p.sk.slice(0, qs.length + 3)); if (d <= Math.floor(qs.length / 4)) s = 300 - d * 40; }
    if (s < 0 && ql.length >= 4) { if (p.lk.startsWith(ql) || p.lk.includes(ql)) s = 280; else { const d = prefixDist(ql, p.lk.slice(0, ql.length + 3)); if (d <= Math.max(1, Math.floor(ql.length / 4))) s = 260 - d * 40; } }
    if (s >= 0) out.push([s + Math.min(p.films.length, 99) / 100, p]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.slice(0, limit).map(x => ({p: x[1], label: x[1].name}));
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const renderFilmOpt = it => `<span>${esc(it.f.t)}${it.f.tel && it.f.tel.length ? ` <em class="tel">Telugu: ${esc(it.f.tel[0])}</em>` : ''}</span><small>${esc(it.f.y)}</small>`;
const renderPersonOpt = it => `<span>${esc(it.p.name)}</span><small>${Engine.ROLE[it.p.role][0]}</small>`;

/* Autocomplete: wires an input and a <ul> into a combobox. */
function makeAC({input, list, search, render, onPick, onInput, exact, header}) {
  let items = [], act = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const draw = () => {
    const h = header && items.length ? header(items) : '';
    list.innerHTML = (h ? `<li class="lh" role="presentation">${h}</li>` : '') + items.map((it, i) => `<li role="option" id="${list.id}-${i}" data-i="${i}" aria-selected="${i === act}">${render(it)}</li>`).join('');
    list.hidden = !items.length; input.setAttribute('aria-expanded', String(!!items.length));
    if (act >= 0 && items.length) input.setAttribute('aria-activedescendant', `${list.id}-${act}`); else input.removeAttribute('aria-activedescendant');
  };
  const pick = it => { input.value = it.label; items = []; close(); onPick(it); };
  input.addEventListener('input', () => { items = search(input.value); act = -1; draw(); if (onInput) onInput(input.value, items); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); act = (act + 1) % items.length; draw(); }
    else if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); act = (act - 1 + items.length) % items.length; draw(); }
    else if (e.key === 'Enter' && items.length) {
      /* Enter only picks what is clearly the film that was typed: one strong match, or something the player moved to. Otherwise it highlights the best guess, so a different film is never sent by accident. */
      e.preventDefault();
      if (act >= 0 && items[act]) pick(items[act]);
      else if (!exact || exact(items)) pick(items[0]);
      else { act = 0; draw(); }
    }
    else if (e.key === 'Escape') close();
  });
  list.addEventListener('pointerdown', e => { const li = e.target.closest('li'); if (!li || li.dataset.i === undefined) return; e.preventDefault(); pick(items[+li.dataset.i]); });
  input.addEventListener('blur', () => setTimeout(close, 150));
}
window.Search = {fold, clean, squeeze, index, searchFilms, searchPeople, makeAC, renderFilmOpt, renderPersonOpt, esc};
})();
