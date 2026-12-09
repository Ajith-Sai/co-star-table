/* Co-Star Table game engine.
   One file, two homes: the Node server runs it for online tables, the browser runs it for same-phone games.
   No DOM, no network. State in, state out. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const HAND = 6, MAXP = 10, REVIEW_MS = 10000, VOTE_MS = 25000, PTS = [10, 5, 2], WIN_BONUS = 15, HINT2_DRAW = 2;
const ROLE = {H:['Hero','h'],E:['Heroine','e'],C:['Comedian','c'],V:['Villain','v'],S:['Side actress','s'],K:['Character actor','k'],D:['Director','d'],M:['Music director','m'],X:['Actor','x'],Y:['Actress','y']};
const D = {people: [], films: []};
const hooks = {};   // the server sets hooks.wrong / hooks.dispute to log verdicts the players may disagree with

/* ---------- data ---------- */
function loadData(texts) {
  const people = [], films = [];
  texts[0].split('\n').filter(Boolean).forEach((l, k) => {
    const [id, name, role] = l.split('|');
    if (parseInt(id, 36) !== k) throw new Error('people index mismatch at ' + id);
    people.push({i: k, name, role, films: []});
  });
  for (const t of texts.slice(1)) for (const l of t.split('\n')) {
    if (!l) continue;
    const [title, y, m, alt] = l.split('|'), ids = [];
    for (let k = 0; k < m.length; k += 2) ids.push(parseInt(m.slice(k, k + 2), 36));
    films.push({i: films.length, t: title, y: y || '', m: ids, set: new Set(ids), alt: alt ? alt.split(';') : []});
  }
  films.forEach(f => f.m.forEach(p => people[p].films.push(f.i)));
  D.people = people; D.films = films;
  return D;
}
const filmLabel = f => f.y ? `${f.t} (${f.y})` : f.t;
function shared(a, b) {
  const A = D.people[a].films, B = D.people[b].films, out = []; let i = 0, j = 0;
  while (i < A.length && j < B.length) { if (A[i] === B[j]) { out.push(A[i]); i++; j++; } else if (A[i] < B[j]) i++; else j++; }
  return out;
}
function verdict(a, b, fi) {
  const f = D.films[fi], miss = [];
  if (!f.set.has(a)) miss.push(a);
  if (!f.set.has(b)) miss.push(b);
  return {ok: !miss.length, f, miss};
}

/* ---------- helpers ---------- */
const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const rid = n => { let s = ''; const c = 'abcdefghjkmnpqrstuvwxyz23456789'; for (let i = 0; i < n; i++) s += c[Math.floor(Math.random() * c.length)]; return s; };

/* ================= state ================= */
function newState(code, mode) {
  return {v: 3, code, mode, ph: 'lobby', rd: 0, rev: 0, pl: [], draw: [], disc: [], face: -1, tn: 0, hl: 0, ha: null, hd: [], cl: null, vt: null, rv: null, lg: [], note: '', w: -1, lf: -1, dl: 0, ev: null, evn: 0};
}
const lg = (S, t) => { S.lg.unshift(t); S.lg.length = Math.min(S.lg.length, 10); };
function addPlayer(S, name, pid) {
  if (S.pl.length >= MAXP) return -1;
  S.pl.push({pid: pid || '', uid: rid(6), name: cleanName(name) || 'Player', hand: [], pts: 0, on: 1, off: 0, left: 0, vc: 0});
  return S.pl.length - 1;
}
const hostSeat = S => { const k = S.pl.findIndex(p => p.on && !p.left); return k < 0 ? 0 : k; };
function deal(S) {
  const deck = shuffle(D.people.map(p => p.i));
  S.pl.forEach(p => { p.hand = deck.splice(0, HAND); });
  S.face = deck.shift(); S.draw = deck; S.disc = []; S.tn = S.rd % S.pl.length; S.rd++;
  S.ph = 'turn'; S.hl = 0; S.ha = null; S.hd = []; S.cl = null; S.vt = null; S.rv = null; S.w = -1; S.note = ''; S.lf = -1; S.dl = 0; S.ev = null;
}
function drawN(S, pi, n) {
  const got = [];
  for (let k = 0; k < n; k++) {
    if (!S.draw.length) { if (!S.disc.length) break; S.draw = shuffle(S.disc); S.disc = []; }
    const c = S.draw.pop(); S.pl[pi].hand.push(c); got.push(c);
  }
  return got;
}
const playableOf = (S, pi) => S.pl[pi].hand.map(c => ({c, f: shared(c, S.face)})).filter(x => x.f.length);
function advance(S) {
  const n = S.pl.length; let k = 0;
  do { S.tn = (S.tn + 1) % n; k++; } while (k < n && S.mode !== 'local' && S.pl[S.tn].left);
  S.ph = 'turn'; S.hl = 0; S.ha = null; S.hd = []; S.cl = null; S.vt = null; S.rv = null; S.dl = 0;
}
function emitSong(S, f) { S.evn++; S.ev = {id: S.evn, f}; }
function finalizeOk(S) {
  const cl = S.cl, me = S.pl[cl.p], face = S.face;
  me.hand.splice(me.hand.indexOf(cl.c), 1); S.disc.push(face); S.face = cl.c;
  const pts = PTS[cl.tier] || PTS[0]; me.pts += pts; S.lf = cl.f;
  if (cl.f >= 0 && !cl.sg) emitSong(S, cl.f);
  lg(S, `${me.name} played ${D.people[cl.c].name} on ${D.people[face].name} (+${pts}).`);
  S.note = `${me.name} scored +${pts} with ${D.people[cl.c].name}.` + (S.note ? ' ' + S.note : '');
  S.vt = null; S.rv = null;
  if (!me.hand.length) { me.pts += WIN_BONUS; S.ph = 'over'; S.w = cl.p; S.dl = 0; lg(S, `${me.name} emptied their hand (+${WIN_BONUS}).`); }
  else advance(S);
}
function finalizeBad(S) {
  const cl = S.cl, me = S.pl[cl.p];
  S.note = `${me.name} took the card back and drew 1.` + (S.note ? ' ' + S.note : '');
  lg(S, `${me.name} claimed ${D.people[cl.c].name} on ${D.people[S.face].name}: not accepted, drew 1.`);
  advance(S);
}
const allVoted = S => S.pl.every((p, i) => !p.on || p.left || S.vt.v[i]);
function startVote(S, k, claimIdx, chIdx) {
  S.ph = 'vote'; S.vt = {k, ch: chIdx, v: {}}; S.rv = null; S.vt.v[claimIdx] = 'y'; if (chIdx >= 0) S.vt.v[chIdx] = 'n';
  if (S.mode !== 'local' && allVoted(S)) resolveVote(S);
}
function resolveVote(S, decideYes) {
  const cl = S.cl, vt = S.vt, who = S.pl[cl.p]; let y = 0, n = 0, accept;
  if (decideYes !== undefined) accept = decideYes;
  else { for (const k in vt.v) if (S.pl[k] && S.pl[k].on && !S.pl[k].left) vt.v[k] === 'y' ? y++ : n++; accept = vt.k === 'challenge' ? n <= y : y > n; }
  S.note = '';
  if (accept) {
    if (vt.k === 'dispute') for (const c of cl.drew) { const k = who.hand.lastIndexOf(c); if (k >= 0) who.hand.splice(k, 1); S.draw.push(c); }
    if (vt.k === 'challenge' && decideYes === undefined && y > n && vt.ch >= 0) { drawN(S, vt.ch, 1); S.note = `${S.pl[vt.ch].name}'s challenge failed and they drew 1.`; }
    else if (vt.k === 'challenge' && decideYes === undefined) S.note = 'Tie: the film data wins.';
    if (vt.k === 'dispute' && hooks.dispute) hooks.dispute(S, cl);
    cl.drew = []; finalizeOk(S);
  } else {
    if (vt.k !== 'dispute') cl.drew = drawN(S, cl.p, 1);
    S.note = vt.k === 'challenge' ? 'The challenge succeeded.' : 'The table rejected the play.';
    finalizeBad(S);
  }
}
function checkAcks(S) {
  const others = S.pl.map((p, i) => i).filter(i => i !== S.cl.p && S.pl[i].on && !S.pl[i].left);
  if (others.every(i => S.rv && S.rv[i] === 'y')) finalizeOk(S);
}

/* pi = seat index of the actor (-1 for the server timer). Returns true when the state changed. */
function act(S, pi, a) {
  if (!a || typeof a.t !== 'string') return false;
  const loc = S.mode === 'local', P = S.pl, cl = S.cl, t = a.t;
  const turnOk = S.ph === 'turn' && (loc || (pi >= 0 && pi === S.tn));
  const who = loc ? S.tn : pi;
  const isHost = loc || (pi >= 0 && pi === hostSeat(S));
  if (t === 'start') { if (S.ph !== 'lobby' || !isHost || P.length < 2) return false; deal(S); lg(S, 'Round 1 started.'); return true; }
  if (t === 'again') {
    if (S.ph !== 'over' || !isHost) return false;
    if (!loc) { const keep = P.filter(p => !p.left && (p.on || Date.now() - (p.off || 0) < 300000)); P.length = 0; keep.forEach(p => P.push(p)); }
    if (P.length < 2) { S.ph = 'lobby'; S.note = ''; return true; }
    deal(S); lg(S, `Round ${S.rd} started.`); return true;
  }
  if (t === 'timeout') {
    if (pi !== -1) return false;
    if (S.ph === 'review') { cl.k === 'ok' ? finalizeOk(S) : finalizeBad(S); return true; }
    if (S.ph === 'vote') { resolveVote(S); return true; }
    return false;
  }
  if (t === 'claim') {
    if (!turnOk) return false;
    if (!Number.isInteger(a.c) || !P[who].hand.includes(a.c) || !Number.isInteger(a.f) || a.f < -1 || a.f >= D.films.length) return false;
    const ok = a.f >= 0 ? D.films[a.f].set.has(a.c) && D.films[a.f].set.has(S.face) : null;
    S.note = ''; S.hd = [];
    S.cl = {p: who, c: a.c, f: a.f, ok, k: a.f < 0 ? 'unl' : ok ? 'ok' : 'bad', tier: S.hl, drew: [], sg: false};
    if (a.f < 0) startVote(S, 'unl', who, -1);
    else if (ok) { S.ph = 'review'; S.rv = {}; emitSong(S, a.f); S.cl.sg = true; if (!loc) checkAcks(S); }
    else { S.cl.drew = drawN(S, who, 1); S.ph = 'review'; S.rv = {}; if (hooks.wrong) hooks.wrong(S, a.c, a.f); }
    return true;
  }
  if (t === 'nomatch') {
    if (!turnOk) return false;
    drawN(S, who, 1); S.note = `${P[who].name} had no match and drew 1.`; lg(S, S.note); advance(S); return true;
  }
  if (t === 'hint') {
    if (!turnOk) return false;
    const pl = playableOf(S, who);
    if (a.k === 1) { if (pl.length) S.hl = Math.max(S.hl, 1); return true; }
    if (a.k === 2) {
      if (S.ha) return false;
      if (pl.length) {
        pl.sort((x, y) => x.f[0] - y.f[0]);
        S.ha = {c: pl[0].c, f: pl[0].f[0]}; S.hl = 2;
        S.hd = drawN(S, who, HINT2_DRAW);
        S.note = `${P[who].name} asked for the answer and drew ${S.hd.length}.`; lg(S, S.note);
      } else S.ha = {c: -1, f: -1};
      return true;
    }
    return false;
  }
  if (t === 'ack') {
    if (S.ph !== 'review' || cl.k !== 'ok' || loc || pi < 0 || pi === cl.p) return false;
    S.rv[pi] = 'y'; checkAcks(S); return true;
  }
  if (t === 'challenge') {
    if (S.ph !== 'review' || cl.k !== 'ok' || (!loc && (pi < 0 || pi === cl.p))) return false;
    lg(S, `${loc ? 'The table' : P[pi].name} challenged ${P[cl.p].name}.`); startVote(S, 'challenge', cl.p, loc ? -1 : pi); return true;
  }
  if (t === 'dispute') {
    if (S.ph !== 'review' || cl.k !== 'bad' || cl.disputed || (!loc && pi !== cl.p)) return false;
    cl.disputed = true; startVote(S, 'dispute', cl.p, -1); return true;
  }
  if (t === 'next') {
    if (S.ph !== 'review' || (!loc && !(pi === cl.p && cl.k === 'bad'))) return false;
    cl.k === 'ok' ? finalizeOk(S) : finalizeBad(S); return true;
  }
  if (t === 'vote') {
    if (S.ph !== 'vote' || loc || pi < 0 || S.vt.v[pi] || (a.v !== 'y' && a.v !== 'n')) return false;
    S.vt.v[pi] = a.v; if (allVoted(S)) resolveVote(S); return true;
  }
  if (t === 'decide') { if (S.ph !== 'vote' || !loc) return false; resolveVote(S, !!a.y); return true; }
  return false;
}

/* What one seat is allowed to see. Other players' hands never leave the server. */
function view(S, seat) {
  const loc = S.mode === 'local';
  const V = {r: S.rev, ph: S.ph, code: S.code, rd: S.rd, tn: S.tn, f: S.face, dn: S.draw.length, hl: S.hl, w: S.w, lf: S.lf, note: S.note || '', lg: S.lg.slice(0, 8),
    seat: loc ? -1 : seat, host: hostSeat(S), dl: S.dl ? Math.max(0, S.dl - Date.now()) : 0, ev: S.ev, vt: S.vt, rv: S.rv, local: loc,
    players: S.pl.map((p, i) => { const q = {uid: p.uid, name: p.name, pts: p.pts, on: p.on && !p.left ? 1 : 0, n: p.hand.length, vc: p.vc ? 1 : 0}; if (loc || i === seat) q.hand = p.hand.slice(); return q; }),
    ha: (loc || seat === S.tn) ? S.ha : null, hd: (loc || seat === S.tn) ? S.hd : []};
  if (S.cl) {
    const c = S.cl, mine = loc || seat === c.p;
    V.cl = {p: c.p, c: c.c, f: c.f, ok: c.ok === null ? -1 : +c.ok, k: c.k, tier: c.tier, disputed: c.disputed ? 1 : 0, nd: c.drew.length, drew: mine ? c.drew.slice() : []};
  }
  return V;
}

return {hooks, HAND, MAXP, REVIEW_MS, VOTE_MS, PTS, WIN_BONUS, HINT2_DRAW, ROLE, D, loadData, filmLabel, shared, verdict, cleanName, shuffle, rid, newState, addPlayer, hostSeat, deal, drawN, playableOf, act, view, lg};
});
