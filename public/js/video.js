/* In-page video call for the people at a table. No other tab, no other site.
   Browsers talk directly to each other (WebRTC mesh). The server only passes the setup messages along.
   Works best for up to about 6 people. Needs HTTPS (or localhost) for camera and microphone access. */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const ICON = {
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M9 9v2a3 3 0 0 0 5 2.2M15 9.3V6a3 3 0 0 0-5.9-.8M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.6 2.8M12 18v3"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3"/></svg>',
  camOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M7 6h7a2 2 0 0 1 2 2v3m0 3.5V16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 1-1.7M16 10l6-3v10l-3.5-1.8"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 15c5-5 13-5 18 0l-2 3-4-2v-3a11 11 0 0 0-6 0v3l-4 2z"/></svg>'
};

let ctx = null, dock = null, cfg = {iceServers: [{urls: 'stun:stun.l.google.com:19302'}]};
let vsz = 1, canSize = false;
let local = null, inCall = false, busy = false, err = '', min = false, hasCam = true, bigUid = '';
const meta = {cam: true, mic: true};
const peers = new Map(), orphans = new Map(), remoteMeta = new Map(), tiles = new Map();
let players = [], sigQ = Promise.resolve();

/* ctx: {uid(): my public id, signal(to, data): Promise, setVC(on): Promise} */
function init(c) { ctx = c; if (!dock) build(); }
function setConfig(c) { if (c && Array.isArray(c.iceServers) && c.iceServers.length) cfg = {iceServers: c.iceServers}; }

function build() {
  dock = document.createElement('aside'); dock.id = 'dock'; dock.hidden = true; dock.setAttribute('aria-label', 'Video call');
  dock.innerHTML = '<div class="dh"><b>Video call</b><small id="dk-count"></small><span class="seg" id="dk-size" role="group" aria-label="Call window size, set by the table creator" hidden></span><button type="button" class="pill" id="dk-min" aria-label="Minimise the call window" style="min-height:30px;padding:2px 10px">–</button></div><div class="tiles" id="dk-tiles"></div><div id="dk-err" class="derr" hidden></div><div class="dc" id="dk-ctl"></div>';
  document.body.appendChild(dock);
  dock.addEventListener('click', e => {
    const b = e.target.closest('button,.tile'); if (!b) return;
    if (b.id === 'dk-min') { min = !min; paint(); }
    else if (b.dataset.k === 'size') ctx.size(+b.dataset.n);
    else if (b.dataset.k === 'join') join();
    else if (b.dataset.k === 'leave') leave();
    else if (b.dataset.k === 'mic') toggle('mic');
    else if (b.dataset.k === 'cam') toggle('cam');
    else if (b.classList.contains('tile')) { bigUid = bigUid === b.dataset.uid ? '' : b.dataset.uid; paint(); }
  });
}
function bodyClasses() { const on = dock && !dock.hidden; document.body.classList.toggle('vs0', vsz === 0); document.body.classList.toggle('vs2', vsz === 2); document.body.classList.toggle('dock-open', !!on && inCall && !min); document.body.classList.toggle('dock-min', !!on && !(inCall && !min)); }
function show(on) { if (!dock) return; dock.hidden = !on; if (!on) err = ''; bodyClasses(); }
const nameOf = uid => { const p = players.find(x => x.uid === uid); return p ? p.name : 'Guest'; };

function paint() {
  if (!dock || dock.hidden) return;
  const members = players.filter(p => p.vc && p.uid !== ctx.uid());
  const count = members.length + (inCall ? 1 : 0);
  dock.classList.toggle('live', inCall); dock.classList.toggle('min', min); dock.classList.toggle('vs0', vsz === 0); dock.classList.toggle('vs2', vsz === 2);
  const sz = $('#dk-size'); sz.hidden = !canSize; sz.innerHTML = canSize ? ['S', 'M', 'L'].map((l, i) => `<button type="button" data-k="size" data-n="${i}" aria-pressed="${vsz === i}" aria-label="${['Small', 'Medium', 'Large'][i]} call window for everyone">${l}</button>`).join('') : '';
  $('#dk-count').textContent = count ? `${count} in the call` : 'nobody yet';
  $('#dk-min').textContent = min ? '+' : '–'; $('#dk-min').setAttribute('aria-label', min ? 'Open the call window' : 'Minimise the call window');
  bodyClasses();
  const e = $('#dk-err'); e.hidden = !err; e.textContent = err;
  const ctl = $('#dk-ctl');
  if (!inCall) {
    ctl.innerHTML = `<button type="button" class="join" data-k="join" ${busy ? 'disabled' : ''}>${ICON.cam} ${busy ? 'Starting…' : count ? 'Join the call' : 'Start a video call'}</button>`;
  } else {
    ctl.innerHTML = `<button type="button" data-k="mic" class="${meta.mic ? '' : 'off'}" aria-pressed="${!meta.mic}" aria-label="${meta.mic ? 'Mute the microphone' : 'Unmute the microphone'}">${meta.mic ? ICON.mic : ICON.micOff}</button>` +
      (hasCam ? `<button type="button" data-k="cam" class="${meta.cam ? '' : 'off'}" aria-pressed="${!meta.cam}" aria-label="${meta.cam ? 'Turn the camera off' : 'Turn the camera on'}">${meta.cam ? ICON.cam : ICON.camOff}</button>` : '') +
      `<button type="button" class="leave" data-k="leave">${ICON.phone} Leave</button>`;
  }
  /* tiles */
  const box = $('#dk-tiles'), want = [];
  if (inCall) want.push('me');
  for (const uid of peers.keys()) want.push(uid);
  for (const [uid, t] of tiles) if (!want.includes(uid)) { t.el.remove(); tiles.delete(uid); }
  want.forEach(uid => {
    let t = tiles.get(uid);
    if (!t) {
      const el = document.createElement('div'); el.className = 'tile' + (uid === 'me' ? ' me' : ''); el.dataset.uid = uid;
      el.innerHTML = '<div class="ph"></div><video autoplay playsinline></video><span class="tn"></span><span class="mo" hidden>' + ICON.micOff.replace('<svg', '<svg width="12" height="12"') + '</span>';
      const v = el.querySelector('video'); if (uid === 'me') v.muted = true;
      t = {el, v}; tiles.set(uid, t); box.appendChild(el);
    }
    const name = uid === 'me' ? 'You' : nameOf(uid), rm = uid === 'me' ? meta : (remoteMeta.get(uid) || {cam: true, mic: true});
    t.el.querySelector('.tn').textContent = name; t.el.querySelector('.ph').textContent = (name[0] || '?').toUpperCase();
    t.el.querySelector('.mo').hidden = rm.mic !== false;
    const stream = uid === 'me' ? local : (peers.get(uid) || {}).stream;
    if (stream && t.v.srcObject !== stream) { t.v.srcObject = stream; t.v.play().catch(() => {}); }
    const hasVideo = !!stream && stream.getVideoTracks().some(x => x.readyState === 'live') && rm.cam !== false;
    t.el.classList.toggle('vid', hasVideo); t.v.style.visibility = hasVideo ? 'visible' : 'hidden';
    t.el.classList.toggle('big', uid === bigUid);
    t.el.setAttribute('aria-label', name);
  });
  box.className = 'tiles' + (want.length > 4 ? ' n3' : '');
  want.forEach(uid => box.appendChild(tiles.get(uid).el));
  box.hidden = min || !want.length;
}

/* ----- camera and microphone ----- */
async function join() {
  if (inCall || busy) return;
  err = '';
  if (!window.RTCPeerConnection || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    err = location.protocol === 'http:' && location.hostname !== 'localhost' ? 'Video needs a secure (https) address. Ask the site owner to turn on https.' : 'This browser cannot do video calls.';
    return paint();
  }
  busy = true; paint();
  try {
    try { local = await navigator.mediaDevices.getUserMedia({video: {width: {ideal: 480}, height: {ideal: 360}, frameRate: {ideal: 24}, facingMode: 'user'}, audio: {echoCancellation: true, noiseSuppression: true}}); hasCam = true; }
    catch (e1) {
      if (e1 && (e1.name === 'NotAllowedError' || e1.name === 'SecurityError')) throw e1;
      local = await navigator.mediaDevices.getUserMedia({audio: true}); hasCam = false;
    }
  } catch (e) {
    busy = false;
    err = e && e.name === 'NotAllowedError' ? 'The browser blocked the camera and microphone. Allow them for this site in the address bar, then try again.' : e && e.name === 'NotFoundError' ? 'No camera or microphone was found on this device.' : 'Could not start the camera or microphone.';
    return paint();
  }
  meta.cam = hasCam; meta.mic = true; inCall = true; busy = false;
  try { await ctx.setVC(true); } catch (e) { err = 'Could not join the call. Check your connection.'; leave(true); return; }
  paint(); sync(players);
}
function leave(quiet) {
  for (const uid of [...peers.keys()]) closePeer(uid, true);
  if (local) { local.getTracks().forEach(t => t.stop()); local = null; }
  const was = inCall; inCall = false; busy = false; bigUid = '';
  if (was) Promise.resolve().then(() => ctx.setVC(false)).catch(() => {});
  paint();
}
function toggle(k) {
  if (!local) return;
  meta[k] = !meta[k];
  (k === 'mic' ? local.getAudioTracks() : local.getVideoTracks()).forEach(t => { t.enabled = meta[k]; });
  for (const uid of peers.keys()) ctx.signal(uid, {m: {cam: meta.cam, mic: meta.mic}});
  paint();
}

/* ----- peers ----- */
function closePeer(uid, silent) {
  const p = peers.get(uid); if (!p) return;
  p.pc.onicecandidate = p.pc.ontrack = p.pc.onconnectionstatechange = null;
  try { p.pc.close(); } catch (e) {}
  clearTimeout(p.t); peers.delete(uid); remoteMeta.delete(uid);
  if (!silent) paint();
}
function makePeer(uid) {
  const pc = new RTCPeerConnection(cfg), p = {pc, uid, stream: new MediaStream(), pend: [], t: 0};
  local.getTracks().forEach(t => pc.addTrack(t, local));
  pc.ontrack = e => { if (!p.stream.getTracks().includes(e.track)) p.stream.addTrack(e.track); e.track.onunmute = paint; e.track.onended = paint; paint(); };
  pc.onicecandidate = e => { if (e.candidate) ctx.signal(uid, {c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate}); };
  pc.onconnectionstatechange = () => {
    const s = pc.connectionState;
    if (s === 'connected') {
      clearTimeout(p.t);
      pc.getSenders().forEach(snd => { if (snd.track && snd.track.kind === 'video') { try { const q = snd.getParameters(); if (!q.encodings || !q.encodings.length) q.encodings = [{}]; q.encodings[0].maxBitrate = 380000; snd.setParameters(q).catch(() => {}); } catch (e) {} } });
      ctx.signal(uid, {m: {cam: meta.cam, mic: meta.mic}}); paint();
    } else if (s === 'failed' || s === 'closed') { retry(uid); }
    else if (s === 'disconnected') { clearTimeout(p.t); p.t = setTimeout(() => { if (peers.get(uid) === p && pc.connectionState !== 'connected') retry(uid); }, 7000); }
  };
  peers.set(uid, p); return p;
}
function retry(uid) {
  if (!peers.has(uid)) return;
  closePeer(uid, true); ctx.signal(uid, {bye: 1});
  setTimeout(() => sync(players), 800);
}
async function offer(uid) {
  const p = makePeer(uid);
  try {
    const o = await p.pc.createOffer(); await p.pc.setLocalDescription(o);
    ctx.signal(uid, {d: p.pc.localDescription.toJSON ? p.pc.localDescription.toJSON() : p.pc.localDescription});
  } catch (e) { closePeer(uid, true); }
  paint();
}
async function drain(p) {
  for (const c of p.pend.splice(0)) { try { await p.pc.addIceCandidate(c); } catch (e) {} }
}
async function onSignal(m) {
  if (!inCall || !m || !m.from) return;
  const uid = m.from, d = m.data || {};
  if (d.bye) { closePeer(uid); setTimeout(() => sync(players), 600); return; }
  if (d.m) { remoteMeta.set(uid, d.m); paint(); return; }
  if (d.d && d.d.type === 'offer') {
    closePeer(uid, true);
    const p = makePeer(uid);
    try {
      await p.pc.setRemoteDescription(d.d);
      await drain(p); const q = orphans.get(uid); if (q) { p.pend.push(...q); orphans.delete(uid); await drain(p); }
      const a = await p.pc.createAnswer(); await p.pc.setLocalDescription(a);
      ctx.signal(uid, {d: p.pc.localDescription.toJSON ? p.pc.localDescription.toJSON() : p.pc.localDescription});
    } catch (e) { closePeer(uid, true); }
    paint(); return;
  }
  const p = peers.get(uid);
  if (d.d && d.d.type === 'answer') {
    if (!p || p.pc.signalingState !== 'have-local-offer') return;
    try { await p.pc.setRemoteDescription(d.d); await drain(p); } catch (e) { closePeer(uid, true); }
    return;
  }
  if (d.c) {
    if (!p) { const q = orphans.get(uid) || []; q.push(d.c); orphans.set(uid, q.slice(-30)); return; }
    if (p.pc.remoteDescription) { try { await p.pc.addIceCandidate(d.c); } catch (e) {} } else p.pend.push(d.c);
  }
}

/* Called with every new table view. The person with the smaller id makes the offer, so two people never offer at once. */
function sync(list) {
  players = list || players;
  if (inCall) {
    const me = ctx.uid(), live = new Set(players.filter(p => p.vc && p.uid !== me).map(p => p.uid));
    for (const uid of [...peers.keys()]) if (!live.has(uid)) closePeer(uid, true);
    for (const uid of live) if (!peers.has(uid) && me < uid) offer(uid);
    for (const uid of [...orphans.keys()]) if (!live.has(uid)) orphans.delete(uid);
  }
  paint();
}
function onView(V) { vsz = V.vs === 0 || V.vs === 2 ? V.vs : 1; canSize = !V.local && V.seat >= 0 && V.seat === V.host; sync(V.players); paint(); }
function sendSignal(post) { return (to, data) => { sigQ = sigQ.then(() => post(to, data)).catch(() => {}); return sigQ; }; }
function reset() { leave(true); players = []; err = ''; tiles.forEach(t => t.el.remove()); tiles.clear(); show(false); }

window.Video = {init, setConfig, show, onView, onSignal, leave, reset, sendSignal, get inCall() { return inCall; }, join};
})();
