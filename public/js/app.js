/* Cast-a-Trophy: the website. Pages, the table screens, and the glue between the server, songs and video. */
(() => {
'use strict';
const {D, ROLE, PTS, HAND, MAXP, WIN_BONUS, filmLabel, filmShow, shared, verdict, cleanName} = Engine;
const {esc, squeeze} = Search;
let people = [], films = [];
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const lsDel = k => { try { localStorage.removeItem(k); } catch (e) {} };
const nm = i => esc(people[i].name);
const joinAnd = arr => arr.length < 2 ? arr.join('') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
const srcLink = f => 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(f.t + ' ' + f.y + ' Telugu film');

/* ================= network ================= */
const Net = {
  async post(path, body) {
    let r; try { r = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}); }
    catch (e) { throw Object.assign(new Error('Could not reach the server. Check your connection.'), {status: 0}); }
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error(j.err || 'Something went wrong.'), {status: r.status, stale: !!j.stale});
    return j;
  },
  async get(path) {
    const r = await fetch(path); let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error(j.err || 'Something went wrong.'), {status: r.status});
    return j;
  }
};

/* ================= app state ================= */
const A = {mode: null, S: null, V: null, code: '', pid: '', uid: '', es: null, net: 'ok', gotAt: 0, err: '', flash: '', route: {n: 'home'}, ready: false, info: null,
  name: cleanName(lsGet('costar-name')),
  ui: {sel: null, h1: false, warn: false, revealed: false, key: '', names: [], n: 2, code: '', copied: '', deckQ: '', role: 'ALL'}};
const seatSaved = () => { try { const s = JSON.parse(lsGet('costar-seat')); return s && s.code && s.pid ? s : null; } catch (e) { return null; } };

/* ================= card and text builders ================= */
function chipsHTML(f, skip, max = 16) {
  const ids = f.m.filter(i => !skip.includes(i));
  if (!ids.length) return '';
  const shown = ids.slice(0, max).map(i => `<li>${nm(i)}</li>`).join('');
  return `<h3 style="margin-top:14px">Also in this film (from the deck)</h3><ul class="chips">${shown}${ids.length > max ? `<li>+${ids.length - max} more</li>` : ''}</ul>`;
}
function verdictHTML(a, b, fi, forQuick) {
  const v = verdict(a, b, fi), f = v.f;
  const head = v.ok
    ? `<div class="verdict ok" role="status"><span class="vmark">✓ Correct</span><p><b>${nm(a)}</b> and <b>${nm(b)}</b> are both in <b>${esc(filmShow(f))}</b>.${forQuick ? ' Go ahead and play it.' : ''}</p></div>`
    : `<div class="verdict bad" role="status"><span class="vmark">✕ Wrong</span><p>${joinAnd(v.miss.map(i => `<b>${nm(i)}</b>`))} ${v.miss.length > 1 ? 'are' : 'is'} not listed in <b>${esc(filmShow(f))}</b>.${forQuick ? ' Draw a card from the deck.' : ''}</p></div>`;
  return head + (forQuick ? chipsHTML(f, [a, b]) : '') + `<p class="fine" style="margin-top:12px">Data can be incomplete. <a href="${srcLink(f)}" target="_blank" rel="noopener">Look up this film</a> if the table disagrees.</p>`;
}
const worthTxt = n => n < 0 ? `Costs ${-n} pts` : `Worth ${n} pts`;
const songBtn = fi => fi >= 0 ? `<button type="button" class="btn small ghost song-btn" data-act="song" data-f="${fi}">♪ Play a song from ${esc(films[fi].t)}</button>` : '';

/* ================= game screens ================= */
function stripHTML(V, seat) {
  const live = V.ph === 'turn' || V.ph === 'check' || V.ph === 'review' || V.ph === 'vote';
  return V.players.map((p, i) => `<div class="pchip${live && i === V.tn ? ' on' : ''}${p.on ? '' : ' off'}"><span>${esc(p.name)}${i === seat ? ' (you)' : ''}</span>${p.vc ? '<span class="cam" title="In the video call">video</span>' : ''}<small>${p.pts} pts</small><span class="pc" title="Cards in hand">${p.n}</span></div>`).join('');
}
const tableHTML = V => `<div class="table"><div class="pile"><span class="lbl">Draw pile</span><div class="pile-card" aria-hidden="true">${V.dn}</div><span class="pile-l">${V.dn} cards</span></div><div><span class="lbl">On the table</span>${Cards.html(V.f, {size: 'l'})}</div></div>`;
const logHTML = V => V.lg.length ? `<details class="log"><summary>Recent plays</summary><ol>${V.lg.map(l => `<li>${esc(l)}</li>`).join('')}</ol></details>` : '';
const noteHTML = V => V.note ? `<div class="note" role="status"><p>${esc(V.note)}</p></div>` : '';
const countdownHTML = V => V.dl ? ` <span class="cd" id="cd">${Math.max(0, Math.ceil((A.gotAt + V.dl - Date.now()) / 1000))}s</span>` : '';
const shareUrl = () => `${location.origin}/t/${A.code}`;

function tableBarHTML() {
  const V = A.V;
  if (A.mode === 'local') return `<div class="tblbar"><span class="muted">Same phone. Pass it between turns.</span><button type="button" class="btn ghost small" data-act="quit-local">New game</button></div>`;
  const n = V ? V.players.filter(p => p.on).length : 0;
  return `<div class="tblbar"><span>Table <span class="code">${esc(A.code)}</span> <span class="muted">· ${n} here</span></span><span class="row"><button type="button" class="btn small" data-act="share">${A.ui.copied ? 'Link copied' : 'Share invite'}</button><button type="button" class="btn small" data-act="dock">Video call</button><button type="button" class="btn ghost small" data-act="leave">Leave</button></span></div>${A.net !== 'ok' ? '<div class="netbar" role="status">Connection lost. Trying to reconnect…</div>' : ''}${A.flash ? `<div class="note err" role="alert"><p>${esc(A.flash)}</p></div>` : ''}`;
}
function roomHTML(main, V, seat) {
  return `${tableBarHTML()}<div class="room"><div class="plist" aria-label="Players">${stripHTML(V, seat)}</div><div class="room-main">${main}</div><div class="room-log">${logHTML(V)}</div></div>`;
}
function lobbyHTML(V, seat) {
  const host = V.host === seat;
  const roster = V.players.map((p, i) => `<li><span class="dot${p.on ? '' : ' off'}"></span><b>${esc(p.name)}</b>${i === V.host ? ' <span class="muted">· host</span>' : ''}${i === seat ? ' <span class="muted">· you</span>' : ''}</li>`).join('');
  const startBtn = host ? `<button type="button" class="btn primary big" data-act="start" ${V.players.length < 2 ? 'disabled' : ''}>Deal and start (${V.players.length} playing)</button>${V.players.length < 2 ? '<span class="muted">Waiting for at least one more player</span>' : ''}` : `<p class="muted">Waiting for the host to start…</p>`;
  return `${tableBarHTML()}<h2>Table ${esc(A.code)}</h2><p class="lead">Send this link to your friends. Up to ${MAXP} can play. Open the video call box in the corner to talk while you play.</p>
<div class="panel"><h3>Invite link</h3><div class="invite"><span class="link">${esc(shareUrl())}</span><div class="row"><button type="button" class="btn small primary" data-act="share">${A.ui.copied ? 'Link copied' : 'Share or copy link'}</button></div></div></div>
<div class="panel"><h3>At the table</h3><ul class="roster">${roster}</ul><div class="row" style="margin-top:16px">${startBtn}</div></div>`;
}
function handHTML(V, s, mine) {
  const hand = V.players[s].hand || [];
  const choosing = mine && !!A.ui.clueK && !V.ha;                                   // picking which playable card the clue or film name is for
  const showHl = mine && (A.ui.h1 || V.hl >= 1 || choosing);
  const playSet = showHl ? new Set(hand.filter(c => shared(c, V.f).length)) : null;
  const fresh = new Set(mine ? (V.hd || []) : []);
  return `<div class="hand" id="hand">${hand.map(c => mine ? Cards.html(c, {btn: true, act: choosing ? (playSet && playSet.has(c) ? 'cluepick' : 'noop') : undefined, sel: !choosing && c === A.ui.sel, hl: playSet && playSet.has(c), clue: mine && V.hl >= 2 && V.ha && V.ha.c === c, dim: playSet && !playSet.has(c), fresh: fresh.has(c)}) : Cards.html(c, {dim: true})).join('')}</div>`;
}
function turnHTML(V, seat) {
  const cur = V.players[V.tn], local = V.local;
  if (local && !A.ui.revealed) return roomHTML(`${tableHTML(V)}${noteHTML(V)}<div class="panel cover"><h2>Pass the phone to ${esc(cur.name)}</h2><p class="lead" style="margin:0 auto 18px">Your cards stay hidden until you tap.</p><button type="button" class="btn primary big" data-act="reveal">I am ${esc(cur.name)}. Show my cards</button></div>`, V, -1);
  const mine = local || seat === V.tn, s = local ? V.tn : seat;
  if (!mine) {
    return roomHTML(`${tableHTML(V)}${noteHTML(V)}<div class="who"><h2>${esc(cur.name)} is playing</h2><p class="lead" style="margin:0">${cur.on ? 'Waiting for their play.' : 'They seem to be offline. Their turn passes soon.'}</p></div>${seat >= 0 ? `<h3 style="margin-top:14px">Your hand</h3>${handHTML(V, seat, false)}` : ''}`, V, seat);
  }
  const worth = PTS[V.hl], hand = V.players[s].hand;
  const playable = hand.filter(c => shared(c, V.f).length);
  const noPlay = `<div class="note"><p>No card in your hand shares a film with <b>${nm(V.f)}</b>. Skip and draw a card.</p></div>`;
  const bits = V.ha && !V.ha.none ? [V.hl >= 2 ? (V.ha.c >= 0 ? `Clue for your card <b>${nm(V.ha.c)}</b>, which shares a film with ${nm(V.f)}: ` : 'Clue: ') + (V.ha.x >= 0 ? `<b>${nm(V.ha.x)}</b> is in that film.` : `the film came out in <b>${esc(V.ha.yr)}</b>.`) : '', V.hl >= 3 && V.ha.f >= 0 ? `The film is <b>${esc(filmShow(films[V.ha.f]))}</b>.` : ''].filter(Boolean) : [];
  const ans = V.ha && V.ha.none ? noPlay : bits.length ? `<div class="note" role="status">${bits.map(b => `<p style="margin:0 0 4px">${b}</p>`).join('')}</div>` : '';
  const none = (A.ui.h1 || V.hl >= 1) && !V.ha && !playable.length ? noPlay : '';
  const choose = A.ui.clueK && !V.ha ? `<div class="note" role="status"><p style="margin:0"><b>Pick the card you want ${A.ui.clueK === 3 ? 'the film name' : 'a clue'} for.</b> Tap one of the glowing cards.</p></div>` : '';
  const sel = A.ui.sel != null && hand.includes(A.ui.sel);
  const claim = `<div class="claim panel" id="claim" ${sel ? '' : 'hidden'}><div class="field" style="margin-top:0"><label for="film-in">Which film has ${sel ? `${nm(V.f)} and ${nm(A.ui.sel)}` : 'both cards'}? <span class="muted">${worthTxt(worth)}</span></label>
<div class="ac"><input id="film-in" role="combobox" aria-expanded="false" aria-controls="film-list" aria-autocomplete="list" autocomplete="off" placeholder="Type the film, then pick it from the list"><ul id="film-list" role="listbox" hidden></ul></div></div>
<div class="note" id="nofilm" hidden><p style="margin:0 0 10px" id="nofilm-t">No film like that in our list.</p><div class="row"><button type="button" class="btn small" data-act="unlisted" id="nofilm-b">Check the web for it</button></div></div></div>`;
  const warn = A.ui.warn ? `<div class="note"><p style="margin-bottom:10px">Our film data says ${playable.length} of your cards can play on ${nm(V.f)}. Draw anyway?</p><div class="row"><button type="button" class="btn small" data-act="draw1">Draw 1 anyway</button><button type="button" class="btn small ghost" data-act="back">Go back</button></div></div>` : '';
  const h1used = V.hl >= 1 || A.ui.h1, h2used = V.hl >= 2, h3used = V.hl >= 3, noneLeft = !!(V.ha && V.ha.none);
  return roomHTML(`${tableHTML(V)}${noteHTML(V)}<div class="who"><h2>${esc(cur.name)}, your turn</h2><p class="lead" style="margin:0">Pick a card that shares a film with <b>${nm(V.f)}</b>.</p></div>
${handHTML(V, s, true)}${claim}${none}${choose}${ans}${warn}
<div class="actions"><button type="button" class="btn" data-act="hint1" ${h1used || noneLeft ? 'disabled' : ''}>Show my playable cards<small>${h1used ? 'Used' : 'A correct play then scores 5'}</small></button><button type="button" class="btn" data-act="hint2" ${h2used || noneLeft ? 'disabled' : ''}>Give me a clue<small>${h2used ? 'Used' : 'You pick the card, then it names the lead star. A correct play scores 2'}</small></button><button type="button" class="btn" data-act="hint3" ${h3used || noneLeft ? 'disabled' : ''}>Tell me the film<small>${h3used ? 'Used' : 'Shows the film name. A correct play costs 3 points'}</small></button><button type="button" class="btn" data-act="nomatch">Skip: draw 1<small>No points, you draw a card</small></button></div>`, V, local ? -1 : seat);
}
/* What Wikipedia said about the play. Shown to the whole table, under the film list's own verdict. */
function webHTML(V) {
  const cl = V.cl, w = cl && cl.web; if (!w) return '';
  const a = nm(cl.c), b = nm(V.f), page = w.url ? `<a href="${esc(w.url)}" target="_blank" rel="noopener">${esc(w.pg)}</a>` : esc(w.pg);
  const mark = v => v === 1 ? '<b class="wy">✓</b>' : v === 0 ? '<b class="wn">✕</b>' : '<b>?</b>';
  const head = w.st === 'yes' ? (w.src === 'list' ? '✓ The film list agrees' : '✓ Wikipedia agrees') : w.st === 'no' ? '✕ Not on Wikipedia' : 'Wikipedia: no answer';
  const body = w.st === 'yes' ? `<b>${a}</b> and <b>${b}</b> are both in <b>${page}</b>. ${w.src === 'list' ? 'This Tamil film is on our list of dubbed films.' : 'Our film list was missing this pair.'}`
    : w.st === 'no' ? `In ${page}: ${mark(w.a)} ${a} · ${mark(w.b)} ${b}`
    : esc(w.n || 'Wikipedia could not settle it.');
  return `<div class="verdict web ${w.st === 'yes' ? 'ok' : w.st === 'no' ? 'bad' : 'unk'}" role="status" style="margin-top:10px"><span class="vmark">${head}</span><p>${body}<br><small class="muted">${w.src === 'list' ? 'Casts from IMDb, Wikidata and Wikipedia data.' : 'Cast lists from Wikipedia (CC BY-SA 4.0).'} They can be incomplete too.${w.im ? ` <a href="${esc(w.im)}" target="_blank" rel="noopener">Look it up on IMDb</a> for the full cast and crew.` : ''}</small></p></div>`;
}
/* Right or wrong, the table sees the film and who was in it: the deck cards in the film, lead first, with their faces. */
function castHTML(V) {
  const cl = V.cl; if (!cl || !cl.cast || !cl.cast.length) return '';
  const w = cl.web, viaWeb = cl.f < 0 || (w && w.st === 'yes' && w.pg);
  const name = viaWeb ? (w && w.url ? `<a href="${esc(w.url)}" target="_blank" rel="noopener">${esc(w.pg)}</a>` : esc((w && w.pg) || cl.q)) : esc(filmShow(films[cl.f]));
  return `<div class="castbox"><h3>${name}</h3><p class="muted" style="margin:0 0 8px">Cards from the deck who are in this film, lead first</p><div class="castrow">${cl.cast.map(c => Cards.html(c)).join('')}</div></div>`;
}
function checkHTML(V, seat) {
  const cl = V.cl, who = V.players[cl.p];
  const film = cl.f >= 0 ? `<b>${esc(filmShow(films[cl.f]))}</b>` : `“<b>${esc(cl.q)}</b>”`;
  const why = cl.f >= 0 ? `Our film list says one of them is not in ${film}, but the list can be incomplete.` : `${film} is not in our film list.`;
  return roomHTML(`${tableHTML(V)}<div class="panel" role="status" aria-live="polite"><h2 style="font-size:24px">Checking Wikipedia…</h2><p class="lead" style="margin:0 0 10px"><b>${esc(who.name)}</b> played <b>${nm(cl.c)}</b> on <b>${nm(V.f)}</b>.</p><p>${why} Asking Wikipedia whether both are in the film, before the verdict…${countdownHTML(V)}</p><div class="spin" aria-hidden="true"></div></div>`, V, V.local ? -1 : seat);
}
function reviewHTML(V, seat) {
  const cl = V.cl, who = V.players[cl.p], local = V.local, isC = !local && seat === cl.p;
  const head = `<p class="lead" style="margin:0 0 10px"><b>${esc(who.name)}</b> played <b>${nm(cl.c)}</b> on <b>${nm(V.f)}</b>${cl.k === 'ok' ? ` · ${worthTxt(PTS[cl.tier] === undefined ? PTS[0] : PTS[cl.tier]).toLowerCase()}` : ''}</p>`;
  let body = (cl.wk ? webHTML(V) : (cl.f >= 0 ? verdictHTML(cl.c, V.f, cl.f) : '') + webHTML(V)) + castHTML(V), btns = '';
  if (cl.k === 'ok') {
    body += songBtn(cl.f);
    if (local) btns = `<button type="button" class="btn primary" data-act="next">Next player</button><button type="button" class="btn" data-act="challenge">Challenge: table decides</button>`;
    else if (isC) btns = `<p class="muted">Waiting for the table to accept…${countdownHTML(V)}</p>`;
    else if (seat >= 0) btns = V.rv && V.rv[seat] ? `<p class="muted">You accepted. Waiting for the others…${countdownHTML(V)}</p>` : `<button type="button" class="btn primary" data-act="ack">Accept</button><button type="button" class="btn" data-act="challenge">Challenge</button><span class="muted">auto-accepts in${countdownHTML(V)}</span>`;
  } else {
    const drewHTML = cl.drew.length ? `<div class="drew">${cl.drew.map(c => Cards.html(c, {fresh: true})).join('')}</div>` : '';
    body += `<p style="margin:12px 0 0"><b>${esc(who.name)}</b> keeps the card and draws 1.</p>${drewHTML}`;
    if (local) btns = `<button type="button" class="btn primary" data-act="next">Next player</button>${cl.disputed ? '' : '<button type="button" class="btn" data-act="dispute">Table disagrees: vote</button>'}`;
    else if (isC) btns = `<button type="button" class="btn primary" data-act="next">Continue</button>${cl.disputed ? '' : '<button type="button" class="btn" data-act="dispute">Dispute: table vote</button>'}<span class="muted">${countdownHTML(V)}</span>`;
    else btns = `<p class="muted">Moving on…${countdownHTML(V)}</p>`;
  }
  return roomHTML(`${tableHTML(V)}<div class="panel" role="status">${head}${body}<div class="actions">${btns}</div></div>`, V, local ? -1 : seat);
}
function voteHTML(V, seat) {
  const vt = V.vt, cl = V.cl, who = V.players[cl.p], local = V.local, ch = vt.ch >= 0 ? V.players[vt.ch] : null;
  const title = vt.k === 'challenge' ? `${ch ? esc(ch.name) : 'The table'} challenged ${esc(who.name)}'s answer` : vt.k === 'dispute' ? `${esc(who.name)} disputes the film data` : `${esc(who.name)} says the film is not in our list`;
  const data = cl.f >= 0 ? verdictHTML(cl.c, V.f, cl.f) : `<p class="muted">${esc(who.name)} played <b>${nm(cl.c)}</b> on <b>${nm(V.f)}</b> in ${cl.q ? `“<b>${esc(cl.q)}</b>”` : 'a film that is not in our list'}. Our list has nothing to check it against.</p>`;
  const chips = local ? '' : `<div class="votes">${V.players.map((p, i) => p.on ? `<span class="vchip ${vt.v[i] === 'y' ? 'y' : vt.v[i] === 'n' ? 'n' : ''}">${esc(p.name)}: ${vt.v[i] === 'y' ? 'accept' : vt.v[i] === 'n' ? 'reject' : 'thinking'}</span>` : '').join('')}</div>`;
  let btns = '';
  if (local) btns = `<button type="button" class="btn primary" data-act="decide-y">Table says accept</button><button type="button" class="btn" data-act="decide-n">Table says reject</button>`;
  else if (seat >= 0 && !vt.v[seat]) btns = `<button type="button" class="btn primary" data-act="vote-y">Accept the play</button><button type="button" class="btn" data-act="vote-n">Reject the play</button><span class="muted">Closes in${countdownHTML(V)}</span>`;
  else btns = `<p class="muted">${seat >= 0 ? 'Vote cast. ' : ''}Waiting for the others…${countdownHTML(V)}</p>`;
  return roomHTML(`${tableHTML(V)}<div class="panel" role="status"><h2 style="font-size:24px">${title}</h2><p class="lead" style="margin:0 0 10px">Ties go to the film data. If you challenge and lose by a clear majority, you draw 1.</p><p style="margin:0 0 10px"><b>${esc(who.name)}</b> played <b>${nm(cl.c)}</b> on <b>${nm(V.f)}</b>.</p>${data}${webHTML(V)}${castHTML(V)}${chips}<div class="actions">${btns}</div></div>`, V, local ? -1 : seat);
}
function overHTML(V, seat) {
  const w = V.players[V.w >= 0 ? V.w : 0], rank = V.players.map((p, i) => ({p, i})).sort((a, b) => b.p.pts - a.p.pts);
  const score = `<div class="score">${rank.map(r => `<div><span>${esc(r.p.name)}${r.i === V.w ? ' 🏆' : ''}</span><b>${r.p.pts} pts</b></div>`).join('')}</div>`;
  const last = V.cl ? `<p class="lead" style="margin:0 auto 6px">Last card: <b>${nm(V.cl.c)}</b>${V.cl.f >= 0 ? ` with <b>${esc(filmShow(films[V.cl.f]))}</b>` : ''}.</p>` : '';
  const again = V.local || V.host === seat ? `<button type="button" class="btn primary big" data-act="again">Play another round</button>` : `<p class="muted">Waiting for the host to deal the next round…</p>`;
  return roomHTML(`<div class="panel win"><h2>${esc(w.name)} wins the round</h2>${last}${songBtn(V.lf)}${score}<div class="row" style="justify-content:center">${again}</div>${V.local ? '' : '<p class="fine" style="margin-top:12px">Friends with the invite link can still join before the next round.</p>'}</div>`, V, V.local ? -1 : seat);
}
function renderGame() {
  const root = $('#play-root'); if (!root || !A.V) return;
  const V = A.V, seat = V.local ? -1 : V.seat;
  if (V.ph === 'turn') { const key = V.rd + ':' + V.tn; if (A.ui.key !== key) { A.ui.key = key; A.ui.sel = null; A.ui.h1 = false; A.ui.warn = false; A.ui.revealed = false; A.ui.clueK = 0; } }
  const html = V.ph === 'lobby' ? lobbyHTML(V, seat) : V.ph === 'turn' ? turnHTML(V, seat) : V.ph === 'check' ? checkHTML(V, seat) : V.ph === 'review' ? reviewHTML(V, seat) : V.ph === 'vote' ? voteHTML(V, seat) : overHTML(V, seat);
  const ae = document.activeElement, keep = ae && root.contains(ae) && ae.id ? {id: ae.id, s: ae.selectionStart, e: ae.selectionEnd} : null;
  const film = $('#film-in'), fv = film ? film.value : '';
  root.innerHTML = html;
  const f2 = $('#film-in'); if (f2) { f2.value = fv; wireClaim(); }
  if (keep) { const el = document.getElementById(keep.id); if (el && root.contains(el)) { el.focus(); try { el.setSelectionRange(keep.s, keep.e); } catch (e) {} if (el.id === 'film-in' && el.value.length >= 2) el.dispatchEvent(new Event('input')); } }
}
function wireClaim() {
  Search.makeAC({
    input: $('#film-in'), list: $('#film-list'), search: Search.searchFilms, render: Search.renderFilmOpt,
    onPick: it => { $('#film-in').blur(); if (A.ui.sel != null) send({t: 'claim', c: A.ui.sel, f: it.f.i}); },
    exact: items => items[0] && items[0].s >= 900 && !(items[1] && (items[1].s >= items[0].s - 20 || items[1].f.t === items[0].f.t)),
    header: items => items[0] && items[0].s < 900 ? 'Did you mean…' : items.length > 1 && items[0].s >= 900 && items[1].s >= 900 ? 'Which one?' : '',
    onInput: (v, items) => {
      const t = v.trim(); $('#nofilm').hidden = t.length < 3;
      $('#nofilm-t').textContent = items.length ? 'Not the film you meant?' : 'No film like that in our list.';
      $('#nofilm-b').textContent = `Check the web for “${t.slice(0, 40)}”`;
    }
  });
}
function selectCard(i) {
  A.ui.sel = i; A.ui.warn = false;
  $$('#hand .card').forEach(b => { const on = +b.dataset.card === i; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); });
  const claim = $('#claim'); claim.hidden = false;
  const lab = $('label[for=film-in]'); if (lab) lab.innerHTML = `Which film has ${nm(A.V.f)} and ${nm(i)}? <span class="muted">${worthTxt(PTS[A.V.hl])}</span>`;
  const inp = $('#film-in'); inp.value = ''; $('#nofilm').hidden = true; inp.focus(); claim.scrollIntoView({block: 'nearest', behavior: 'smooth'});
}

/* ================= sessions: online ================= */
function flash(msg) { A.flash = msg; renderGame(); clearTimeout(flash.t); flash.t = setTimeout(() => { A.flash = ''; renderGame(); }, 4500); }
async function send(a) {
  if (A.mode === 'local') { if (Engine.act(A.S, A.S.tn, a)) localCommit(); return; }
  if (A.mode !== 'online') return;
  try { await Net.post('/api/act', {code: A.code, pid: A.pid, a, dv: A.dv}); } catch (e) { if (e.stale) return staleReload(); flash(e.message); }
}
/* The deck changed on the server since this page loaded it: cards and films would point at the wrong names, so load the page again. */
function staleReload() {
  if (A.reloading) return; A.reloading = true;
  flash('The film list was just updated, so this page is out of date. Refreshing it now…');
  setTimeout(() => location.reload(), 1500);
}
function openStream() {
  if (A.es) { A.es.close(); A.es = null; }
  const es = new EventSource(`/api/events?code=${encodeURIComponent(A.code)}&pid=${encodeURIComponent(A.pid)}`);
  A.es = es;
  es.addEventListener('state', e => {
    A.V = JSON.parse(e.data); A.gotAt = Date.now(); A.net = 'ok';
    if (A.V.dv && A.dv && A.V.dv !== A.dv) return staleReload();
    Songs.sync(A.V); Video.onView(A.V); onView();
  });
  es.addEventListener('signal', e => { try { Video.onSignal(JSON.parse(e.data)); } catch (err) {} });
  es.addEventListener('closed', () => closeSession('That table has closed.'));
  es.onopen = () => { if (A.net !== 'ok') { A.net = 'ok'; onView(); } };
  es.onerror = () => {
    if (A.es !== es) return;
    if (es.readyState === 2) { reconnectOrDrop(); return; }
    A.net = 'retry'; onView();
  };
}
async function reconnectOrDrop() {
  const s = seatSaved(); if (!s) return closeSession('You are no longer at that table.');
  try { await Net.post('/api/join', {code: s.code, name: A.name || 'Player', pid: s.pid}); openStream(); }
  catch (e) { closeSession(e.status === 404 ? 'That table has closed.' : e.message); }
}
function startSession(j, name) {
  Songs.reset(); Video.reset();
  A.mode = 'online'; A.code = j.code; A.pid = j.pid; A.uid = j.uid; A.V = null; A.net = 'ok'; A.err = ''; A.ui.key = ''; A.ui.sel = null;
  lsSet('costar-seat', JSON.stringify({code: j.code, pid: j.pid, uid: j.uid}));
  if (name) { A.name = name; lsSet('costar-name', name); }
  Video.show(true); openStream(); updatePill();
}
function closeSession(msg) {
  if (A.es) { A.es.close(); A.es = null; }
  lsDel('costar-seat'); Video.reset(); Songs.reset();
  A.mode = null; A.V = null; A.code = ''; A.pid = ''; A.uid = ''; A.err = msg || '';
  updatePill(); if (A.route.n === 'table') go('/play', true); else renderPage();
}
async function createTable(name) {
  name = cleanName(name) || 'Host';
  try { const j = await Net.post('/api/create', {name}); startSession(j, name); go('/t/' + j.code); }
  catch (e) { A.err = e.message; renderPlay(); }
}
async function joinTable(code, name) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  name = cleanName(name) || 'Player';
  if (code.length < 5) { A.err = 'Table codes have 5 characters.'; return A.route.n === 'table' ? renderTablePage(A.route.code) : renderPlay(); }
  try {
    const s = seatSaved(), j = await Net.post('/api/join', {code, name, pid: s && s.code === code ? s.pid : undefined});
    startSession(j, name); go('/t/' + code);
  } catch (e) { A.err = e.message; A.route.n === 'table' ? renderTablePage(A.route.code) : renderPlay(); }
}
async function leaveTable() {
  try { await Net.post('/api/leave', {code: A.code, pid: A.pid}); } catch (e) {}
  closeSession('');
}
/* ================= sessions: same phone ================= */
function localCommit() {
  A.S.rev++; lsSet('costar-local-v3', JSON.stringify(A.S));
  A.V = Engine.view(A.S, -1); A.gotAt = Date.now(); Songs.sync(A.V); onView();
  if (A.V.ph === 'check') localCheck();
}
/* Same-phone game: the page asks the server to look the pair up on Wikipedia, then feeds the answer to its own engine. */
function localCheck() {
  const S = A.S, cl = S.cl, key = S.rd + ':' + cl.id; if (A.chkKey === key) return; A.chkKey = key;
  const id = cl.id; clearTimeout(A.chkTimer);
  const done = r => { if (A.S !== S || S.ph !== 'check' || !S.cl || S.cl.id !== id) return; clearTimeout(A.chkTimer); if (Engine.act(S, -1, {t: 'webres', id, r})) localCommit(); };
  A.chkTimer = setTimeout(() => done({st: 'unk', n: 'Wikipedia did not answer in time.'}), Engine.CHECK_MS);
  Net.post('/api/check', {c: cl.c, face: S.face, f: cl.f, q: cl.q, dv: A.dv}).then(j => done(j.r), e => { if (e.stale) return staleReload(); done({st: 'unk', n: 'Could not reach the web check.'}); });
}
function newLocal(names) {
  const S = Engine.newState('LOCAL', 'local'); S.dv = A.dv; names.forEach(n => Engine.addPlayer(S, n, ''));
  Songs.reset(); Engine.deal(S); Engine.lg(S, 'Round 1 started.');
  A.mode = 'local'; A.S = S; A.ui.key = ''; A.ui.revealed = false; localCommit();
}
function resumeLocal() {
  try { const S = JSON.parse(lsGet('costar-local-v3')); if (S && S.v === 3 && S.mode === 'local') { Songs.reset(); A.mode = 'local'; A.S = S; A.ui.key = ''; A.ui.revealed = false; localCommit(); } } catch (e) {}
}
function onView() { updatePill(); const r = A.route; if ((r.n === 'table' && A.mode === 'online' && A.code === r.code) || (r.n === 'play' && A.mode === 'local')) renderGame(); }

/* ================= pages ================= */
function homePage() {
  const pick = ['Chiranjeevi', 'Brahmanandam', 'Anushka Shetty', 'Mahesh Babu', 'Allu Arjun'].map(n => people.find(p => p.name === n)).filter(Boolean);
  while (pick.length < 5) { const p = people[pick.length * 37 % people.length]; if (!pick.includes(p)) pick.push(p); else break; }
  return `<section class="hero"><div><h1><span class="sr">Cast pattu, Trophy kottu.</span><span aria-hidden="true">Cast pattu,<br><em>Tro<svg class="ph" viewBox="0 0 120 76" focusable="false"><use href="#ph-mark"/></svg>y kottu.</em></span></h1>
<p class="lead">Match the co-stars and prove it. A card game about Telugu cinema with a referee built in. Type the film and get the verdict at once, hear a song from the movie, and talk to your friends on video without leaving the page.</p>
<div class="row"><a class="btn primary big" href="/play" data-link>Start a table</a><a class="btn big" href="/check" data-link>Check an answer</a></div>
<p class="fine" style="margin-top:14px">${people.length} cards · ${films.length} films · up to ${MAXP} players · works on phones</p></div>
<div class="fan" aria-hidden="true">${pick.slice(0, 5).map(p => Cards.html(p.i)).join('')}</div></section>
<section class="feat">
<div class="panel"><h3>Instant fact-check</h3><p>Pick the film from the suggestions. The page checks both cards against the cast list and tells you right away. A wrong answer means you draw a card.</p></div>
<div class="panel"><h3>Hints that cost something</h3><p>Show the cards you can play (5 points), ask for a clue, another star from the film (2 points), or ask for the film's name, which costs 3 points. Skipping scores nothing and you draw a card.</p></div>
<div class="panel"><h3>Challenge anything</h3><p>Not convinced? Challenge an answer and the table votes. Ties go to the film data, and a failed challenge costs a card.</p></div>
<div class="panel"><h3>A song after every win</h3><p>When a play is correct, a clip from that movie's soundtrack starts on its own, for everyone at the table.</p></div>
<div class="panel"><h3>Video call in the room</h3><p>See and hear your friends in a box on the page. No other tab, no other app.</p></div>
<div class="panel"><h3>Any phone, any size</h3><p>Play together online, or pass one phone around the room.</p></div></section>
<section class="band-sec"><h2>How a game goes</h2><ol class="steps">
<li><div><b>Open a table and share the link</b>Everyone joins from the link, on any device. No sign-up.</div></li>
<li><div><b>Get ${HAND} cards, one face up</b>Every card is an actor, comedian, director or musician.</div></li>
<li><div><b>On your turn, play a card that shares a film with the one on the table</b>Type the film. The page checks it.</div></li>
<li><div><b>Be first to empty your hand</b>Scores carry over between rounds, so play as many as you like.</div></li></ol>
<div class="row" style="margin-top:20px"><a class="btn primary" href="/rules" data-link>Read the full rules</a><a class="btn" href="/deck" data-link>Browse the deck</a></div></section>`;
}
function playSetupHTML() {
  const savedLocal = lsGet('costar-local-v3'), s = seatSaved();
  const n = A.ui.n; while (A.ui.names.length < n) A.ui.names.push('');
  const counts = [2, 3, 4, 5, 6].map(k => `<button type="button" class="fchip" data-act="count" data-n="${k}" aria-pressed="${k === n}">${k}</button>`).join('');
  const names = Array.from({length: n}, (_, i) => `<div class="field" style="margin-top:0"><label for="pn-${i}">Player ${i + 1}</label><input class="pn" data-i="${i}" id="pn-${i}" maxlength="14" autocomplete="off" placeholder="Player ${i + 1}" value="${esc(A.ui.names[i] || '')}"></div>`).join('');
  return `<h1>Play</h1><p class="lead">Open a table and send the link, or pass one phone around.</p>
${A.err ? `<div class="note err" role="alert"><p>${esc(A.err)}</p></div>` : ''}
<div class="modes"><section class="panel"><h3>Online with friends</h3>
<form data-form="create"><div class="field" style="margin-top:0"><label for="my-name">Your name</label><input id="my-name" maxlength="14" autocomplete="nickname" placeholder="Your name" value="${esc(A.name)}"></div>
<div class="row" style="margin-top:12px"><button class="btn primary" type="submit">Create a table</button>${s ? `<a class="btn" href="/t/${esc(s.code)}" data-link>Back to table ${esc(s.code)}</a>` : ''}</div></form>
<form data-form="join"><div class="field"><label for="join-code">Or join with a code</label><div class="row"><input class="inp" id="join-code" maxlength="5" autocomplete="off" autocapitalize="characters" placeholder="ABCDE" value="${esc(A.ui.code)}" style="flex:1 1 120px;text-transform:uppercase;letter-spacing:.2em"><button type="submit" class="btn">Join</button></div></div></form>
<p class="fine" style="margin-top:12px">Video call and songs work inside the table. Allow the camera and microphone when your browser asks.</p></section>
<section class="panel"><h3>Same phone</h3><p class="muted" style="margin:0 0 6px">Pass one phone around. Cards stay hidden between turns.</p><div class="count" role="group" aria-label="Number of players">${counts}</div>
<div class="names" style="margin-top:12px">${names}</div>
<div class="row" style="margin-top:16px"><button type="button" class="btn primary" data-act="start-local">Deal ${HAND} cards each</button>${savedLocal ? '<button type="button" class="btn" data-act="resume-local">Resume game</button>' : ''}</div></section></div>
<ul class="rules"><li>Wrong film, or a card that is not in it: you keep the card and draw 1.</li><li>Nothing to play, or you give up: skip, score 0 and draw 1.</li><li>Others can accept an answer or challenge it. A challenge goes to a table vote, and ties go to the film data.</li><li>Points: 10 for a correct play, 5 after the first hint (your playable cards), 2 after a clue, and minus 3 if you ask for the film's name. Emptying your hand wins the round (+${WIN_BONUS}).</li></ul>`;
}
function renderPlay() {
  const root = $('#play-root'); if (!root) return;
  if (A.mode === 'local' && A.V) return renderGame();
  root.innerHTML = playSetupHTML();
}
function renderTablePage(code) {
  const root = $('#play-root'); if (!root) return;
  if (A.mode === 'online' && A.code === code) { if (A.V) return renderGame(); root.innerHTML = `${tableBarHTML()}<div class="panel"><h2>Joining table ${esc(code)}…</h2><p class="lead">Connecting. This takes a few seconds.</p></div>`; return; }
  if (A.mode === 'online') { root.innerHTML = `<div class="panel"><h2>You are already at table ${esc(A.code)}</h2><p class="lead">Leave that one first if you want to join table ${esc(code)}.</p><div class="row"><a class="btn primary" href="/t/${esc(A.code)}" data-link>Back to table ${esc(A.code)}</a><button type="button" class="btn" data-act="leave-then-join" data-code="${esc(code)}">Leave it and join ${esc(code)}</button></div></div>`; return; }
  const info = A.info && A.info.code === code ? A.info : null;
  const body = !info ? '<p class="lead">Looking for that table…</p>' : info.err ? `<div class="note err"><p>${esc(info.err)}</p></div><div class="row" style="margin-top:14px"><a class="btn primary" href="/play" data-link>Open a new table</a></div>` :
    `<p class="lead">${esc(info.host || 'Someone')} is hosting. ${info.n} ${info.n === 1 ? 'person is' : 'people are'} at the table.${info.open ? '' : ' This game is in progress, so you can join between rounds.'}</p>
${A.err ? `<div class="note err" role="alert"><p>${esc(A.err)}</p></div>` : ''}
<form data-form="join-table" data-code="${esc(code)}"><div class="field" style="margin-top:0"><label for="my-name">Your name</label><input id="my-name" maxlength="14" autocomplete="nickname" placeholder="Your name" value="${esc(A.name)}"></div><div class="row" style="margin-top:14px"><button type="submit" class="btn primary big" ${info.open || seatSaved() ? '' : 'disabled'}>Join the table</button></div></form>`;
  root.innerHTML = `<h1>Table ${esc(code)}</h1>${body}`;
  if (!info) Net.get('/api/room/' + code).then(j => { A.info = j; }, e => { A.info = {code, err: e.message}; }).then(() => { if (A.route.n === 'table' && A.route.code === code && A.mode !== 'online') renderTablePage(code); });
}
function checkPage() {
  const ac = (id, label, ph) => `<div class="field"><label for="${id}">${label}</label><div class="ac"><input id="${id}" role="combobox" aria-expanded="false" aria-controls="${id}-list" aria-autocomplete="list" autocomplete="off" placeholder="${ph}"><ul id="${id}-list" role="listbox" hidden></ul></div></div>`;
  return `<h1>Quick check</h1><p class="lead">Playing with a real deck or on another site? Pick the card on the table, your card and the film. You get the answer straight away.</p>
<div class="panel">${ac('qc-a', 'Card on the table', 'Start typing a name, like Mahesh')}${ac('qc-b', 'Your card', 'Start typing a name, like Brahmanandam')}${ac('qc-f', 'Film they share', 'Start typing a film, like Magadheera')}
<div id="qc-result" aria-live="polite"></div><div class="row" style="margin-top:14px"><button type="button" class="btn ghost small" id="qc-reset">Clear all</button></div></div>`;
}
const qc = {a: null, b: null, f: null};
function runQC() {
  const out = $('#qc-result'); if (!out) return;
  if (qc.a == null || qc.b == null || qc.f == null) { out.innerHTML = ''; return; }
  if (qc.a === qc.b) { out.innerHTML = `<div class="note" style="margin-top:16px"><p>Pick two different cards.</p></div>`; return; }
  out.innerHTML = `<div style="margin-top:16px">${verdictHTML(qc.a, qc.b, qc.f, true)}${songBtn(qc.f)}</div>`;
}
function wireCheck() {
  qc.a = qc.b = qc.f = null;
  const mk = (id, key, search, render, pick) => Search.makeAC({input: $(id), list: $(id + '-list'), search, render, onPick: it => { qc[key] = pick(it); runQC(); }, onInput: () => { qc[key] = null; runQC(); }});
  mk('#qc-a', 'a', Search.searchPeople, Search.renderPersonOpt, it => it.p.i);
  mk('#qc-b', 'b', Search.searchPeople, Search.renderPersonOpt, it => it.p.i);
  mk('#qc-f', 'f', Search.searchFilms, Search.renderFilmOpt, it => it.f.i);
  $('#qc-reset').addEventListener('click', () => { ['#qc-a', '#qc-b', '#qc-f'].forEach(i => $(i).value = ''); qc.a = qc.b = qc.f = null; runQC(); });
}
function deckPage() {
  const roles = [['ALL', 'All']].concat(Object.keys(ROLE).map(k => [k, ROLE[k][0]]));
  return `<h1>The deck</h1><p class="lead">${people.length} cards. Every card is a person, and two cards link when they share a film in the data. Tap a card to see its films.</p>
<div class="panel" id="bulk" style="margin-top:0"><div class="row"><label class="btn small">Add many photos<input type="file" id="bulk-photos" accept="image/*" multiple hidden></label><span class="fine" id="bulk-count">${Cards.localCount()} of ${people.length} cards have a photo on this device.</span></div>
<p class="fine" style="margin:8px 0 0">Pick as many pictures as you like. Each one goes on the card whose name matches the file name, for example <code>mahesh-babu.jpg</code> or <code>Jagapati Babu.png</code>. They stay on this device only.</p><div class="fine" id="bulk-out" role="status" aria-live="polite"></div></div>
<div class="field"><label for="cards-q">Find a card</label><input id="cards-q" type="search" autocomplete="off" placeholder="Name" value="${esc(A.ui.deckQ)}"></div>
<div class="chipbar" id="role-bar" role="group" aria-label="Filter by role">${roles.map(([k, l]) => `<button type="button" class="fchip" data-role="${k}" aria-pressed="${k === A.ui.role}">${l}</button>`).join('')}</div>
<div id="card-detail"></div><div class="grid" id="cards-grid"></div>`;
}
function renderCards() {
  const q = squeeze(A.ui.deckQ || ''), g = $('#cards-grid'); if (!g) return;
  const list = people.filter(p => (A.ui.role === 'ALL' || p.role === A.ui.role) && (!q || p.sk.includes(q) || p.skw.some(w => w.startsWith(q))));
  g.innerHTML = list.map(p => Cards.html(p.i, {btn: true, act: 'detail'})).join('') || '<p class="muted">No card matches.</p>';
}
function showDetail(i, scroll = true) {
  const p = people[i], mates = new Set();
  p.films.forEach(fi => films[fi].m.forEach(m => m !== i && mates.add(m)));
  const top = p.films.slice(0, 12).map(fi => `<li>${esc(filmShow(films[fi]))}</li>`).join('');
  const file = Cards.slug(p.name) + '.jpg';
  $('#card-detail').innerHTML = `<div class="panel detail"><div class="row" style="align-items:flex-start;gap:18px"><div style="width:160px">${Cards.html(i, {size: 'l'})}</div><div style="flex:1;min-width:220px"><h2>${esc(p.name)}</h2><p class="muted" style="margin:0">${ROLE[p.role][0]}. In ${p.films.length} films with ${mates.size} other cards.</p>
<h3 style="margin-top:14px">Films in the data</h3><ol>${top}</ol>
<h3 style="margin-top:14px">Card photo</h3><div class="row"><label class="btn small">${Cards.hasLocal(p) ? 'Replace my photo' : 'Add a photo'}<input type="file" accept="image/*" hidden data-photo="${i}"></label>${Cards.hasLocal(p) ? `<button type="button" class="btn small ghost" data-act="photo-remove" data-card="${i}">Remove my photo</button>` : ''}</div>
<p class="fine" style="margin-top:8px">A photo you add is kept on this device only. To show one to everyone at the table, the site owner saves it in the <code>photos</code> folder as <code>${esc(file)}</code>.</p></div></div></div>`;
  if (scroll) $('#card-detail').scrollIntoView({block: 'nearest', behavior: 'smooth'});
}
function rulesPage() {
  return `<div class="prose"><h1>How to play</h1>
<p class="lead">Cast-a-Trophy is a card game about Telugu cinema. Every card is a person. Two cards link when they were in the same film.</p>
<h2>Set up</h2><ul><li>Each player gets ${HAND} cards. One card goes face up on the table, and the rest make the draw pile.</li><li>You can play with ${2}–${MAXP} people online, or pass one phone around.</li></ul>
<h2>Your turn</h2><ol><li>Choose a card from your hand that shares a film with the face-up card.</li><li>Type the film and pick it from the suggestions. The page checks both cards against the cast list.</li><li>If it is correct, your card goes on the table, you score, and a clip from that film's soundtrack plays for everyone.</li><li>If it is wrong, you keep the card and draw 1.</li><li>If you cannot play anything, press <b>No match: draw 1</b> and pass.</li></ol>
<h2>Hints</h2><ul><li><b>Show my playable cards</b> marks the cards in your hand that can play. A correct play then scores <b>5</b> instead of 10.</li><li><b>Give me a clue</b> lets you choose which of your playable cards you want a clue for (it glows), then names the lead hero or heroine of the film that card shares with the card on the table, someone who is not one of the two cards in play. A correct play scores <b>2</b>.</li><li><b>Tell me the film</b> shows the film's name. A correct play then costs <b>3 points</b> (it scores minus 3), but you still get rid of the card.</li><li><b>Skip: draw 1</b> scores nothing and you draw a card. If nothing in your hand can play, the hints just say so and cost nothing.</li></ul>
<h2>Challenges and votes</h2><ul><li>When a play is correct, the other players can accept it or challenge it. If nobody answers, it is accepted after 10 seconds.</li><li>A challenge goes to a table vote. Ties go to the film data. If a challenger loses by a clear majority, they draw 1.</li><li>If you think the film data is wrong about your play, press <b>Dispute</b> and the table votes.</li><li>If a film is not in our list at all, ask the table to vote.</li></ul>
<h2>Winning</h2><ul><li>Play your last card to win the round and earn a bonus of ${WIN_BONUS} points.</li><li>Points: 10 for a plain correct play, 5 with the highlight hint, 2 with the answer hint.</li><li>Scores carry over from round to round.</li></ul>
<h2>Video call and songs</h2><ul><li>Inside a table, use the <b>Video call</b> box to talk. The browser will ask for camera and microphone access. It works best with up to 6 people.</li><li>Songs are 10-second clips taken from Apple's public song previews, starting at the loudest part (the hook). The site only plays a song when it is sure the album is that film, so a few films have none. Turn songs off with the button at the top.</li><li>Phones and browsers only allow sound after you have tapped the page once. Your first tap in the game does that for the whole visit.</li></ul>
<h2>About the data</h2><p>Casts come from Wikidata, Wikipedia and IMDb's free dataset, merged into one list of films, so a film that one source knows only in part is checked against all of them. IMDb lists only the top-billed people of each film, and a real film can still be missing or have an incomplete cast. That is what disputes and table votes are for.</p><p class="fine">Information courtesy of IMDb (https://www.imdb.com). Used with permission. Film cast lists also use facts from <a href="https://en.wikipedia.org" target="_blank" rel="noopener">Wikipedia</a>, whose text is available under CC BY-SA 4.0.</p>
<div class="row" style="margin-top:20px"><a class="btn primary" href="/play" data-link>Start a table</a></div></div>`;
}

/* ================= routing ================= */
function parseRoute() {
  const p = location.pathname.replace(/\/+$/, '') || '/';
  if (p === '/') return {n: 'home'};
  const m = /^\/t\/([A-Za-z0-9]{5})$/.exec(p); if (m) return {n: 'table', code: m[1].toUpperCase()};
  const k = p.slice(1); if (['play', 'deck', 'check', 'rules'].includes(k)) return {n: k};
  return {n: 'home', unknown: true};
}
function go(path, replace) {
  if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState'](null, '', path);
  renderPage(); window.scrollTo(0, 0);
}
const TITLES = {home: 'Cast-a-Trophy: Cast pattu, Trophy kottu. The Telugu cinema card game with a built-in fact-checker', play: 'Play · Cast-a-Trophy', table: 'Table · Cast-a-Trophy', deck: 'The deck · Cast-a-Trophy', check: 'Quick check · Cast-a-Trophy', rules: 'How to play · Cast-a-Trophy'};
function updatePill() {
  const pill = $('#table-pill'), r = A.route;
  const online = A.mode === 'online' && !(r.n === 'table' && r.code === A.code), local = A.mode === 'local' && r.n !== 'play';
  pill.hidden = !(online || local);
  if (online) { pill.href = '/t/' + A.code; pill.textContent = 'Back to table ' + A.code; }
  else if (local) { pill.href = '/play'; pill.textContent = 'Back to your game'; }
}
function renderPage() {
  const R = A.route = parseRoute(), page = $('#page');
  $$('[data-nav]').forEach(a => { const on = a.dataset.nav === (R.n === 'table' ? 'play' : R.n); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = TITLES[R.n];
  A.err = R.n === 'play' || R.n === 'table' ? A.err : '';
  if (R.n === 'home') { page.innerHTML = homePage(); }
  else if (R.n === 'play') { page.innerHTML = '<div id="play-root"></div>'; renderPlay(); }
  else if (R.n === 'table') { page.innerHTML = '<div id="play-root"></div>'; renderTablePage(R.code); }
  else if (R.n === 'check') { page.innerHTML = checkPage(); wireCheck(); }
  else if (R.n === 'deck') { page.innerHTML = deckPage(); renderCards(); }
  else if (R.n === 'rules') { page.innerHTML = rulesPage(); }
  updatePill();
}

/* ================= events ================= */
/* A clue or the film name is about one of your playable cards. With one, it is that card; with several, you choose. */
function askHint(k) {
  const V = A.V, s = V.local ? V.tn : V.seat, playable = V.players[s].hand.filter(c => shared(c, V.f).length);
  if (V.ha || playable.length <= 1) { A.ui.clueK = 0; send({t: 'hint', k}); return; }
  A.ui.clueK = k; A.ui.h1 = true; send({t: 'hint', k: 1}); renderGame();       // choosing shows which cards play, so the first hint is used up
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-link]');
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); A.err = ''; go(a.getAttribute('href')); return; }
  const t = e.target.closest('[data-act],[data-role]'); if (!t || !A.ready) return;
  if (t.dataset.role) { A.ui.role = t.dataset.role; $$('#role-bar .fchip').forEach(x => x.setAttribute('aria-pressed', String(x === t))); renderCards(); return; }
  const V = A.V;
  switch (t.dataset.act) {
    case 'count': A.ui.n = +t.dataset.n; renderPlay(); break;
    case 'start-local': { const names = Array.from({length: A.ui.n}, (_, i) => cleanName(A.ui.names[i]) || 'Player ' + (i + 1)); A.ui.names = names; newLocal(names); updatePill(); break; }
    case 'resume-local': resumeLocal(); break;
    case 'quit-local': if (t.dataset.armed !== '1') { t.dataset.armed = '1'; t.textContent = 'Tap again to quit'; setTimeout(() => { if (t.isConnected) { t.dataset.armed = ''; t.textContent = 'New game'; } }, 3500); } else { lsDel('costar-local-v3'); Songs.reset(); A.mode = null; A.S = null; A.V = null; renderPlay(); updatePill(); } break;
    case 'leave': if (t.dataset.armed !== '1') { t.dataset.armed = '1'; t.textContent = 'Tap again to leave'; setTimeout(() => { if (t.isConnected) { t.dataset.armed = ''; t.textContent = 'Leave'; } }, 3500); } else leaveTable(); break;
    case 'leave-then-join': { const c = t.dataset.code; Net.post('/api/leave', {code: A.code, pid: A.pid}).catch(() => {}).then(() => { if (A.es) A.es.close(); lsDel('costar-seat'); Video.reset(); Songs.reset(); A.mode = null; A.V = null; renderPage(); }); break; }
    case 'share': shareInvite(); break;
    case 'dock': { const d = $('#dock'); if (d) { d.scrollIntoView({block: 'nearest'}); if (!Video.inCall) Video.join(); } break; }
    case 'song': Songs.playFilm(films[+t.dataset.f]); break;
    case 'start': send({t: 'start'}); break;
    case 'reveal': A.ui.revealed = true; renderGame(); break;
    case 'pick': selectCard(+t.dataset.card); break;
    case 'hint1': A.ui.h1 = true; send({t: 'hint', k: 1}); renderGame(); break;
    case 'hint2': askHint(2); break;
    case 'hint3': askHint(3); break;
    case 'cluepick': { const k = A.ui.clueK || 2; A.ui.clueK = 0; send({t: 'hint', k, c: +t.dataset.card}); break; }
    case 'noop': break;
    case 'nomatch': { const s = V.local ? V.tn : V.seat; if (V.players[s].hand.some(c => shared(c, V.f).length)) { A.ui.warn = true; renderGame(); } else send({t: 'nomatch'}); break; }
    case 'draw1': A.ui.warn = false; send({t: 'nomatch'}); break;
    case 'back': A.ui.warn = false; renderGame(); break;
    case 'unlisted': { const q = ($('#film-in') || {value: ''}).value.trim(); if (A.ui.sel != null && q.length >= 2) { $('#film-in').blur(); send({t: 'claim', c: A.ui.sel, f: -1, q}); } break; }
    case 'ack': send({t: 'ack'}); break;
    case 'challenge': send({t: 'challenge'}); break;
    case 'dispute': send({t: 'dispute'}); break;
    case 'next': send({t: 'next'}); break;
    case 'vote-y': send({t: 'vote', v: 'y'}); break;
    case 'vote-n': send({t: 'vote', v: 'n'}); break;
    case 'decide-y': send({t: 'decide', y: true}); break;
    case 'decide-n': send({t: 'decide', y: false}); break;
    case 'again': send({t: 'again'}); break;
    case 'detail': showDetail(+t.dataset.card); break;
    case 'photo-remove': Cards.removePhoto(+t.dataset.card).then(() => { renderCards(); showDetail(+t.dataset.card, false); }); break;
  }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault();
  const kind = f.dataset.form;
  if (kind === 'create') createTable($('#my-name').value);
  else if (kind === 'join') {
    const code = String($('#join-code').value).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); A.ui.code = code;
    const nameEl = $('#my-name'); if (nameEl) A.name = cleanName(nameEl.value);
    if (code.length < 5) { A.err = 'Table codes have 5 characters.'; renderPlay(); } else { A.err = ''; go('/t/' + code); }
  }
  else if (kind === 'join-table') joinTable(f.dataset.code, $('#my-name').value);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'my-name') A.name = t.value;
  else if (t.id === 'join-code') A.ui.code = t.value.toUpperCase();
  else if (t.classList && t.classList.contains('pn')) A.ui.names[+t.dataset.i] = t.value;
  else if (t.id === 'cards-q') { A.ui.deckQ = t.value; renderCards(); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t && t.id === 'bulk-photos') {
    const out = $('#bulk-out'), files = t.files; if (!files || !files.length) return;
    const r = await Cards.addMany(files, (n, tot) => { out.textContent = `Adding ${n} of ${tot}...`; });
    t.value = ''; renderCards();
    const c = $('#bulk-count'); if (c) c.textContent = `${Cards.localCount()} of ${people.length} cards have a photo on this device.`;
    const bad = r.none.concat(r.amb, r.fail);
    out.innerHTML = `Added ${r.ok.length} photo${r.ok.length === 1 ? '' : 's'}.` + (bad.length ? ` Could not place ${bad.length}: ${bad.slice(0, 12).map(esc).join(', ')}${bad.length > 12 ? ', ...' : ''}. Rename each one after its card and add it again.` : '');
    return;
  }
  if (!t.matches || !t.matches('input[data-photo]')) return;
  const i = +t.dataset.photo, file = t.files && t.files[0]; if (!file) return;
  try { await Cards.addPhoto(i, file); renderCards(); showDetail(i, false); } catch (err) { alert(err.message); }
});
window.addEventListener('popstate', () => renderPage());
async function shareInvite() {
  const url = shareUrl(), text = `Cast pattu, Trophy kottu! Join my Cast-a-Trophy game. Table code ${A.code}.`;
  if (navigator.share) { try { await navigator.share({title: 'Cast-a-Trophy', text, url}); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); } catch (e) {}
  A.ui.copied = 'y'; renderGame(); setTimeout(() => { A.ui.copied = ''; renderGame(); }, 2000);
}
setInterval(() => { const cd = $('#cd'); if (cd && A.V && A.V.dl) cd.textContent = Math.max(0, Math.ceil((A.gotAt + A.V.dl - Date.now()) / 1000)) + 's'; }, 400);

/* ================= boot ================= */
async function boot() {
  try {
    const [texts, cfg] = await Promise.all([
      Promise.all(['people', 'films1', 'films2', 'films3'].map(n => fetch(`/data/${n}.txt`).then(r => { if (!r.ok) throw new Error(n + ' ' + r.status); if (n === 'people') A.dv = r.headers.get('X-Data-Version') || ''; return r.text(); }))),
      fetch('/api/config').then(r => r.json()).catch(() => ({}))
    ]);
    Engine.loadData(texts); people = D.people; films = D.films; Search.index();
    try { const L = JSON.parse(lsGet('costar-local-v3')); if (L && L.dv !== A.dv) lsDel('costar-local-v3'); } catch (e) {}   // a saved same-phone game from another deck would show the wrong cards
    Video.setConfig(cfg);
    await Cards.load();
  } catch (e) { $('#page').innerHTML = `<div class="panel"><h2>The deck did not load</h2><p class="lead">Reload the page. If it keeps happening, the server is missing its data files (${esc(e.message)}).</p></div>`; return; }
  Video.init({uid: () => A.uid, signal: Video.sendSignal((to, data) => Net.post('/api/signal', {code: A.code, pid: A.pid, to, data})), setVC: on => Net.post('/api/vc', {code: A.code, pid: A.pid, on}), size: n => send({t: 'vsize', n})});
  Songs.wire();
  $('#data-note').textContent = `Film and cast data comes from Wikidata (CC0), Wikipedia (CC BY-SA 4.0) and IMDb: ${people.length} people across ${films.length} films. Information courtesy of IMDb (https://www.imdb.com). Used with permission. A real film can be missing or have an incomplete cast, so the table can always overrule the data.`;
  A.ready = true;
  const s = seatSaved();
  if (s) { try { await Net.post('/api/join', {code: s.code, name: A.name || 'Player', pid: s.pid}); startSession({code: s.code, pid: s.pid, uid: s.uid}); } catch (e) { lsDel('costar-seat'); } }
  renderPage();
}
boot();
})();
