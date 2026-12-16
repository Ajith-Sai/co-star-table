/* Cast-a-Trophy game engine.
   One file, two homes: the Node server runs it for online tables, the browser runs it for same-phone games.
   No DOM, no network. State in, state out. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const HAND = 6, MAXP = 10, REVIEW_MS = 10000, VOTE_MS = 25000, CHECK_MS = 12000, PTS = [10, 5, 2, -3], WIN_BONUS = 15;   // points for a correct play: no hint, 1 highlight, 2 clue, 3 film name
const ROLE = {H:['Hero','h'],E:['Heroine','e'],C:['Comedian','c'],V:['Villain','v'],S:['Side actress','s'],K:['Character actor','k'],D:['Director','d'],M:['Music director','m'],X:['Actor','x'],Y:['Actress','y']};
const D = {people: [], films: []};
const hooks = {};   // hooks.wrong / hooks.dispute / hooks.webok log verdicts the players may disagree with; hooks.check starts the Wikipedia lookup (server, or the page in same-phone mode)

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
    const [title, y, m, alt, tel] = l.split('|'), ids = [];
    for (let k = 0; k < m.length; k += 2) ids.push(parseInt(m.slice(k, k + 2), 36));
    films.push({i: films.length, t: title, y: y || '', m: ids, set: new Set(ids), alt: alt ? alt.split(';') : [], tel: tel ? tel.split(';') : []});
  }
  films.forEach(f => f.m.forEach(p => people[p].films.push(f.i)));
  D.people = people; D.films = films;
  return D;
}
const sg = n => (n > 0 ? '+' : '') + n;
const ACTING = 'HECVKSXY';   // roles that act. A director or music director is only a clue when no actor is left.
/* A third person from the film, to hint at it without naming it. A film's cast is kept in billing order, lead first, so the clue is the lead:
   the first-billed hero or heroine (among the top five) who is neither card in play; failing that the next actor in billing order, then a director or music director. */
function clueFor(S, fi, c) {
  const rest = D.films[fi].m.map((i, rank) => ({i, rank, role: D.people[i].role})).filter(x => x.i !== c && x.i !== S.face);
  const lead = rest.find(x => x.rank < 5 && (x.role === 'H' || x.role === 'E'));
  if (lead) return lead.i;
  const actor = rest.find(x => ACTING.includes(x.role));
  return actor ? actor.i : rest.length ? rest[0].i : -1;
}
const filmLabel = f => f.y ? `${f.t} (${f.y})` : f.t;
/* The name to show a player: the Telugu release name goes beside the title, for Tamil films that were dubbed (Theri, Telugu: Policeodu). */
const filmShow = f => filmLabel(f) + (f.tel && f.tel.length ? ` · Telugu: ${f.tel[0]}` : '');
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
  return {v: 3, code, mode, ph: 'lobby', rd: 0, rev: 0, pl: [], draw: [], disc: [], face: -1, tn: 0, hl: 0, ha: null, hd: [], cl: null, vt: null, rv: null, lg: [], cn: 0, vs: 1, note: '', w: -1, lf: -1, dl: 0, ev: null, evn: 0};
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
  const pts = PTS[cl.tier] === undefined ? PTS[0] : PTS[cl.tier]; me.pts += pts; S.lf = cl.f;
  if (cl.f >= 0 && !cl.sg) emitSong(S, cl.f);
  lg(S, `${me.name} played ${D.people[cl.c].name} on ${D.people[face].name} (${sg(pts)}).`);
  S.note = `${me.name} scored ${sg(pts)} with ${D.people[cl.c].name}.` + (S.note ? ' ' + S.note : '');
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
function startCheck(S) {
  S.ph = 'check'; S.rv = null; S.vt = null;
  if (hooks.check) hooks.check(S, S.cl);
}
/* Who was in the film the player named, for the result screen: from Wikipedia when it settled the question, else from our film list. Lead first. */
function castOf(cl) {
  const w = cl.web && cl.web.cast && cl.web.cast.length ? cl.web.cast : null;
  const list = cl.f >= 0 ? D.films[cl.f].m : [];
  return ((w && (cl.f < 0 || cl.web.st === 'yes')) ? w : list.length ? list : w || []).slice(0, 14);
}
const webFlag = v => v === 1 ? 1 : v === 0 ? 0 : -1;
const webText = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, '').slice(0, n);
function cleanWeb(r) {
  r = r && typeof r === 'object' ? r : {};
  const url = typeof r.url === 'string' && /^https:\/\/en\.wikipedia\.org\/wiki\/[^\s"'<>]{1,200}$/.test(r.url) ? r.url : '';
  const cast = Array.isArray(r.cast) ? r.cast.filter(i => Number.isInteger(i) && i >= 0 && i < D.people.length).slice(0, 14) : [];
  const im = typeof r.im === 'string' && /^https:\/\/www\.imdb\.com\/find\/\?s=tt&q=[A-Za-z0-9%._~-]{2,240}$/.test(r.im) ? r.im : '';      // a search link on IMDb, for the table to look at the full cast and crew
  return {st: r.st === 'yes' || r.st === 'no' ? r.st : 'unk', pg: webText(r.pg, 90), url, a: webFlag(r.a), b: webFlag(r.b), n: webText(r.n, 120), cast, im, src: r.src === 'list' ? 'list' : 'wiki'};
}
/* The lookup is done (or timed out). Both found: the play counts. Otherwise it is the old verdict: a listed film we say no to is "wrong", an unlisted film goes to the table. */
function finishCheck(S, r) {
  const cl = S.cl, loc = S.mode === 'local'; cl.web = cleanWeb(r);
  if (cl.web.st === 'yes') {
    cl.ok = true; cl.k = 'ok'; cl.wk = 1; S.ph = 'review'; S.rv = {}; S.note = cl.web.src === 'list' ? 'Confirmed by the film list.' : 'Confirmed on Wikipedia.';
    if (cl.f >= 0) { emitSong(S, cl.f); cl.sg = true; }
    if (hooks.webok) hooks.webok(S, cl);
    if (!loc) checkAcks(S);
  } else if (cl.k === 'bad') {
    cl.drew = drawN(S, cl.p, 1); S.ph = 'review'; S.rv = {}; if (hooks.wrong) hooks.wrong(S, cl.c, cl.f);
  } else startVote(S, 'unl', cl.p, -1);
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
  if (t === 'vsize') { if (!isHost || ![0, 1, 2].includes(a.n) || (S.vs === undefined ? 1 : S.vs) === a.n) return false; S.vs = a.n; return true; }   // the table creator sets how big the video window is, for everyone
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
    if (S.ph === 'check') { finishCheck(S, {st: 'unk', n: 'Wikipedia did not answer in time.'}); return true; }
    return false;
  }
  if (t === 'webres') {      /* the answer of the Wikipedia lookup; only the server (or, in a same-phone game, the page itself) sends it */
    if (pi !== -1 || S.ph !== 'check' || !cl || a.id !== cl.id) return false;
    finishCheck(S, a.r); return true;
  }
  if (t === 'claim') {
    if (!turnOk) return false;
    if (!Number.isInteger(a.c) || !P[who].hand.includes(a.c) || !Number.isInteger(a.f) || a.f < -1 || a.f >= D.films.length) return false;
    const ok = a.f >= 0 ? D.films[a.f].set.has(a.c) && D.films[a.f].set.has(S.face) : null;
    const q = typeof a.q === 'string' ? a.q.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    S.note = ''; S.hd = []; S.cn = (S.cn || 0) + 1;
    S.cl = {id: S.cn, p: who, c: a.c, f: a.f, q, ok, k: a.f < 0 ? 'unl' : ok ? 'ok' : 'bad', tier: S.hl, drew: [], sg: false, web: null, wk: 0};
    if (a.f < 0 && !q) startVote(S, 'unl', who, -1);                      // nothing to look up: the table decides
    else if (a.f < 0 || !ok) startCheck(S);                               // our list says no, or does not know the film: ask Wikipedia before giving the verdict
    else { S.ph = 'review'; S.rv = {}; emitSong(S, a.f); S.cl.sg = true; if (!loc) checkAcks(S); }
    return true;
  }
  if (t === 'nomatch') {
    if (!turnOk) return false;
    drawN(S, who, 1); S.note = `${P[who].name} had no match and drew 1.`; lg(S, S.note); advance(S); return true;
  }
  if (t === 'hint') {       /* 1 highlight the cards that play (5 pts) · 2 a clue: another star from the film (2 pts) · 3 the film's name (costs 3 pts) */
    if (!turnOk || (a.k !== 1 && a.k !== 2 && a.k !== 3) || S.hl >= a.k) return false;
    const pl = playableOf(S, who);
    if (!pl.length) { if (S.ha) return false; S.ha = {c: -1, f: -1, x: -1}; return true; }      // nothing to play: nothing to give away, and no penalty
    if (a.k >= 2 && !S.ha) {                                          // the clue (and the film name) are about one playable card: the one the player picks, else the first
      pl.sort((x, y) => x.f[0] - y.f[0]);
      const pick = a.c === undefined ? pl[0] : pl.find(x => x.c === a.c);
      if (!pick) return false;
      S.ha = {c: pick.c, f: pick.f[0], x: clueFor(S, pick.f[0], pick.c)};
    }
    S.hl = a.k;
    if (a.k >= 2) { S.note = `${P[who].name} asked for ${a.k === 2 ? 'a clue' : 'the film name'}.`; lg(S, S.note); }
    return true;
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
    seat: loc ? -1 : seat, host: hostSeat(S), vs: S.vs === undefined ? 1 : S.vs, dl: S.dl ? Math.max(0, S.dl - Date.now()) : 0, ev: S.ev, vt: S.vt, rv: S.rv, local: loc,
    players: S.pl.map((p, i) => { const q = {uid: p.uid, name: p.name, pts: p.pts, on: p.on && !p.left ? 1 : 0, n: p.hand.length, vc: p.vc ? 1 : 0}; if (loc || i === seat) q.hand = p.hand.slice(); return q; }),
    ha: (loc || seat === S.tn) && S.ha ? {none: S.ha.c < 0 ? 1 : 0, c: S.hl >= 2 ? S.ha.c : -1, x: S.hl >= 2 ? S.ha.x : -1, f: S.hl >= 3 ? S.ha.f : -1, yr: S.hl >= 2 && S.ha.x < 0 && S.ha.f >= 0 ? D.films[S.ha.f].y : ''} : null, hd: []};
  if (S.cl) {
    const c = S.cl, mine = loc || seat === c.p;
    V.cl = {id: c.id, q: c.q || '', cast: castOf(c), web: c.web, wk: c.wk ? 1 : 0, p: c.p, c: c.c, f: c.f, ok: c.ok === null ? -1 : +c.ok, k: c.k, tier: c.tier, disputed: c.disputed ? 1 : 0, nd: c.drew.length, drew: mine ? c.drew.slice() : []};
  }
  return V;
}

return {hooks, HAND, MAXP, REVIEW_MS, VOTE_MS, CHECK_MS, PTS, WIN_BONUS, ROLE, D, loadData, filmLabel, filmShow, shared, verdict, cleanName, shuffle, rid, newState, addPlayer, hostSeat, deal, drawN, playableOf, act, view, lg};
});
