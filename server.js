'use strict';
/* Cast-a-Trophy server. Node 18+, no npm packages.
   - serves the website from ./public
   - keeps the online tables (in memory) and runs the game engine for them
   - pushes each player their own view over Server-Sent Events
   - relays WebRTC signalling for the in-page video call */
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const Engine = require('./public/js/engine.js');
const WebCheck = require('./lib/webcheck.js');

const PUB = path.join(__dirname, 'public');
const PORT = +process.env.PORT || 3000, HOST = process.env.HOST || '0.0.0.0';
const MAX_ROOMS = +process.env.MAX_ROOMS || 300;
const ROOM_IDLE_MS = 30 * 60 * 1000;
const WATCHDOG_MS = 20000;

let ICE = [{urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302']}];
if (process.env.ICE_SERVERS) { try { const j = JSON.parse(process.env.ICE_SERVERS); if (Array.isArray(j) && j.length) ICE = j; else console.warn('ICE_SERVERS must be a non-empty JSON array; using the default'); } catch (e) { console.warn('ICE_SERVERS is not valid JSON; using the default STUN servers'); } }

const DATA_TEXTS = ['people.txt', 'films1.txt', 'films2.txt', 'films3.txt'].map(f => fs.readFileSync(path.join(PUB, 'data', f), 'utf8'));
Engine.loadData(DATA_TEXTS);
/* The game sends cards and films by their place in the deck. A page that loaded an older deck would name a different film than the one picked,
   so every page learns this version when it loads the data and says it again with each move; a move from another version is refused. */
const DV = crypto.createHash('sha1').update(DATA_TEXTS.join('\n')).digest('hex').slice(0, 10);
console.log(`Deck loaded: ${Engine.D.people.length} people, ${Engine.D.films.length} films (data version ${DV})`);
const tag = (S, c, f) => { const D = Engine.D, face = S.face; return {ev: null, dv: DV, a: D.people[c].name, b: D.people[face].name, film: D.films[f] ? Engine.filmLabel(D.films[f]) : null, filmHasA: !!(D.films[f] && D.films[f].set.has(c)), filmHasB: !!(D.films[f] && D.films[f].set.has(face)), shared: Engine.shared(c, face).slice(0, 8).map(i => Engine.filmLabel(D.films[i]))}; };
Engine.hooks.wrong = (S, c, f) => { if (S.mode === 'online') console.log(JSON.stringify(Object.assign(tag(S, c, f), {ev: 'wrong-verdict'}))); };
Engine.hooks.dispute = (S, cl) => { if (S.mode === 'online') console.log(JSON.stringify(Object.assign(tag(S, cl.c, cl.f), {ev: 'dispute-accepted'}))); };

/* The live Wikipedia check. Our film list can be incomplete, so before a play is called wrong (or a film we do not list is put to a vote)
   the server asks Wikipedia whether both people are in the film. The answer reaches the table as a normal state update. */
const NAMES = WebCheck.loadTargets(WebCheck.NAMES_FILE);
const checker = WebCheck.create();
const ALLPEOPLE = Engine.D.people.map((p, i) => ({id: i, name: p.name, targets: NAMES.get(p.name) || []}));
function jobFor(c, face, f, q) {
  const D = Engine.D, person = i => ({name: D.people[i].name, targets: NAMES.get(D.people[i].name) || []}), film = f >= 0 ? D.films[f] : null;
  return {title: film ? film.t : '', year: film ? film.y : '', q: film ? '' : q, people: [person(c), person(face)], all: ALLPEOPLE};
}
Engine.hooks.check = (S, cl) => {
  if (S.mode !== 'online') return;
  const room = rooms.get(S.code), id = cl.id, job = jobFor(cl.c, S.face, cl.f, cl.q);
  checker.run(job).then(r => {
    if (rooms.get(S.code) !== room || S.ph !== 'check' || !S.cl || S.cl.id !== id) return;
    console.log(JSON.stringify({ev: 'web-check', dv: DV, a: job.people[0].name, b: job.people[1].name, film: job.title ? job.title + ' (' + job.year + ')' : null, typed: job.q || null, st: r.st, page: r.pg || null, hasA: r.a, hasB: r.b, note: r.n || null, err: r.err || null}));
    if (Engine.act(S, -1, {t: 'webres', id, r})) commit(room);
  });
};
Engine.hooks.webok = (S, cl) => { if (S.mode === 'online') console.log(JSON.stringify(Object.assign(tag(S, cl.c, cl.f), {ev: 'web-confirmed', page: cl.web && cl.web.pg}))); };

/* ---------- small utilities ---------- */
const MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml; charset=utf-8'};
const GZ = new Set(['.html', '.js', '.css', '.json', '.txt', '.svg', '.webmanifest', '.xml']);
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.mzstatic.com; media-src 'self' blob: https:; connect-src 'self' https://itunes.apple.com https://*.itunes.apple.com https://*.mzstatic.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
};
const rand = n => crypto.randomBytes(n).toString('hex');
const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const buckets = new Map();
function rate(key, max, ms) {
  const now = Date.now(); let b = buckets.get(key);
  if (!b || now > b.t) { b = {n: 0, t: now + ms}; buckets.set(key, b); }
  return ++b.n <= max;
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now > b.t) buckets.delete(k); }, 60000).unref();

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}, SEC));
  res.end(body);
}
function readJSON(req, res, cb) {
  let n = 0; const chunks = [];
  req.on('data', c => { n += c.length; if (n > 16384) { send(res, 413, {err: 'Too large.'}); req.destroy(); } else chunks.push(c); });
  req.on('end', () => {
    if (res.writableEnded) return;
    let j; try { j = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (e) { return send(res, 400, {err: 'Bad request.'}); }
    if (!j || typeof j !== 'object') return send(res, 400, {err: 'Bad request.'});
    cb(j);
  });
}

/* ---------- rooms ---------- */
const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newCode() { for (;;) { let c = ''; for (let i = 0; i < 5; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]; if (!rooms.has(c)) return c; } }
const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const seatOf = (room, pid) => pid ? room.S.pl.findIndex(p => p.pid === pid) : -1;
function uniqueName(S, name) {
  let n = Engine.cleanName(name) || 'Player', k = 2; const base = n.slice(0, 12);
  while (S.pl.some(p => p.name.toLowerCase() === n.toLowerCase())) n = base + ' ' + k++;
  return n;
}
function newRoom() {
  const code = newCode(), S = Engine.newState(code, 'online');
  const room = {code, S, conns: new Map(), timer: null, timerPh: '', last: Date.now(), removeTimers: new Map()};
  rooms.set(code, room); return room;
}
function sse(res, event, data) { try { res.write(`event: ${event}\ndata: ${data}\n\n`); } catch (e) {} }
function broadcast(room) {
  const S = room.S;
  for (const [pid, set] of room.conns) {
    const seat = seatOf(room, pid); if (seat < 0) continue;
    const V = Engine.view(S, seat); V.dv = DV;
    const data = JSON.stringify(V);
    for (const res of set) sse(res, 'state', data);
  }
}
function touch(room) { room.S.rev++; room.last = Date.now(); broadcast(room); }
function commit(room) {
  const S = room.S;
  if (S.ph !== room.timerPh) {
    clearTimeout(room.timer); room.timerPh = S.ph; S.dl = 0;
    const ms = S.ph === 'review' ? Engine.REVIEW_MS : S.ph === 'vote' ? Engine.VOTE_MS : S.ph === 'check' ? Engine.CHECK_MS : 0;
    if (ms) {
      S.dl = Date.now() + ms; const ph = S.ph;
      room.timer = setTimeout(() => { if (rooms.get(room.code) === room && S.ph === ph && Engine.act(S, -1, {t: 'timeout'})) commit(room); }, ms);
    }
  }
  touch(room);
}
function dropRoom(room) {
  clearTimeout(room.timer);
  for (const set of room.conns.values()) for (const res of set) { sse(res, 'closed', '{}'); try { res.end(); } catch (e) {} }
  rooms.delete(room.code);
}
function removePlayer(room, pid) {
  const S = room.S, i = seatOf(room, pid); if (i < 0) return;
  if (S.ph === 'lobby') S.pl.splice(i, 1);
  else { const p = S.pl[i]; p.left = 1; p.on = 0; p.vc = 0; p.pid = ''; }
  const set = room.conns.get(pid); if (set) { for (const res of set) { sse(res, 'closed', '{}'); try { res.end(); } catch (e) {} } room.conns.delete(pid); }
  if (!S.pl.some(p => !p.left)) return dropRoom(room);
  commit(room);
}
function connClosed(room, pid, res) {
  const set = room.conns.get(pid); if (!set) return;
  set.delete(res); if (set.size) return;
  room.conns.delete(pid);
  const p = room.S.pl[seatOf(room, pid)]; if (!p) return;
  p.on = 0; p.off = Date.now(); touch(room);
  setTimeout(() => {
    if (rooms.get(room.code) !== room || room.conns.has(pid)) return;
    const q = room.S.pl[seatOf(room, pid)]; if (!q) return;
    if (q.vc) { q.vc = 0; touch(room); }
  }, 8000).unref();
  if (room.S.ph === 'lobby') setTimeout(() => { if (rooms.get(room.code) === room && !room.conns.has(pid) && room.S.ph === 'lobby') removePlayer(room, pid); }, 15000).unref();
}
setInterval(() => {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    const S = room.S;
    if (!room.conns.size) { if (now - room.last > ROOM_IDLE_MS) dropRoom(room); continue; }
    if (S.ph === 'turn') {
      const p = S.pl[S.tn];
      if (p && (p.left || (!p.on && now - (p.off || 0) > WATCHDOG_MS)) && Engine.act(S, S.tn, {t: 'nomatch'})) commit(room);
    }
  }
}, 2000).unref();
setInterval(() => { for (const room of rooms.values()) for (const set of room.conns.values()) for (const res of set) { try { res.write(': hb\n\n'); } catch (e) {} } }, 15000).unref();

/* ---------- API ---------- */
let photoCache = {t: 0, v: {}};
function photoMap() {
  if (Date.now() - photoCache.t < 10000) return photoCache.v;
  const out = {}; let sig = '';
  try { for (const f of fs.readdirSync(path.join(PUB, 'photos'))) { const m = /^(.+)\.(jpe?g|png|webp|avif)$/i.exec(f); if (m) { out[m[1].toLowerCase()] = f; try { const st = fs.statSync(path.join(PUB, 'photos', f)); sig += f + st.size + ':' + Math.floor(st.mtimeMs); } catch (e) {} } } } catch (e) {}
  Object.defineProperty(out, '__v', {value: crypto.createHash('sha1').update(sig).digest('hex').slice(0, 8), enumerable: false});
  photoCache = {t: Date.now(), v: out}; return out;
}
function getRoom(res, code) { const room = rooms.get(normCode(code)); if (!room) { send(res, 404, {err: 'No table with that code. Check it, or ask the host to open a new one.'}); return null; } return room; }
function auth(res, j) {
  const room = getRoom(res, j.code); if (!room) return null;
  const seat = seatOf(room, String(j.pid || '')); if (seat < 0) { send(res, 403, {err: 'You are not at this table.'}); return null; }
  return {room, seat, p: room.S.pl[seat]};
}

function api(req, res, url) {
  const m = req.method, p = url.pathname;
  if (m === 'GET' && p === '/api/health') return send(res, 200, {ok: true, rooms: rooms.size, dv: DV});
  if (m === 'GET' && p === '/api/config') return send(res, 200, {iceServers: ICE, maxPlayers: Engine.MAXP});
  if (m === 'GET' && p === '/api/photos') { const files = photoMap(); return send(res, 200, {files, v: files.__v}); }
  if (m === 'GET' && p.startsWith('/api/room/')) {
    const room = rooms.get(normCode(p.slice(10))); if (!room) return send(res, 404, {err: 'No table with that code.'});
    const S = room.S, h = S.pl[Engine.hostSeat(S)];
    return send(res, 200, {code: room.code, ph: S.ph, n: S.pl.filter(q => !q.left).length, host: h ? h.name : '', open: (S.ph === 'lobby' || S.ph === 'over') && S.pl.length < Engine.MAXP});
  }
  if (m === 'GET' && p === '/api/events') {
    const room = rooms.get(normCode(url.searchParams.get('code')));
    const pid = String(url.searchParams.get('pid') || '');
    if (!room || seatOf(room, pid) < 0) { res.writeHead(410, SEC); return res.end(); }
    res.writeHead(200, Object.assign({'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no'}, SEC));
    res.write('retry: 2500\n\n');
    let set = room.conns.get(pid); if (!set) { set = new Set(); room.conns.set(pid, set); }
    set.add(res);
    const pl = room.S.pl[seatOf(room, pid)]; pl.on = 1; pl.off = 0;
    touch(room);
    req.on('close', () => connClosed(room, pid, res));
    return;
  }
  if (m !== 'POST') return send(res, 404, {err: 'Not found.'});
  if (!rate('ip:' + ipOf(req), 600, 60000)) return send(res, 429, {err: 'Slow down a little.'});

  if (p === '/api/create') return readJSON(req, res, j => {
    if (!rate('create:' + ipOf(req), 12, 60000)) return send(res, 429, {err: 'Too many new tables from this connection. Try again in a minute.'});
    if (rooms.size >= MAX_ROOMS) return send(res, 503, {err: 'The server is full right now. Try again later.'});
    const room = newRoom(), pid = rand(12), i = Engine.addPlayer(room.S, j.name, pid), pl = room.S.pl[i];
    room.last = Date.now(); pl.on = 0; pl.off = Date.now();
    send(res, 200, {code: room.code, pid, uid: pl.uid});
  });
  if (p === '/api/join') return readJSON(req, res, j => {
    const room = getRoom(res, j.code); if (!room) return;
    const S = room.S, old = seatOf(room, String(j.pid || ''));
    if (old >= 0) return send(res, 200, {code: room.code, pid: S.pl[old].pid, uid: S.pl[old].uid, back: true});
    if (S.ph !== 'lobby' && S.ph !== 'over') return send(res, 409, {err: 'That game is already in progress. You can join between rounds, so ask the host to wait for the round to finish.'});
    if (S.pl.length >= Engine.MAXP) return send(res, 409, {err: `That table is full (${Engine.MAXP} players).`});
    const pid = rand(12), i = Engine.addPlayer(S, uniqueName(S, j.name), pid), pl = S.pl[i];
    pl.on = 0; pl.off = Date.now(); touch(room);
    send(res, 200, {code: room.code, pid, uid: pl.uid});
  });
  if (p === '/api/act') return readJSON(req, res, j => {
    const a = auth(res, j); if (!a) return;
    if (j.dv !== DV) return send(res, 409, {err: 'The film list was just updated, so this page is out of date. Refreshing it now…', stale: true});
    if (!j.a || typeof j.a !== 'object' || Object.keys(j.a).length > 6) return send(res, 400, {err: 'Bad action.'});
    if (!rate('act:' + j.pid, 40, 10000)) return send(res, 429, {err: 'Slow down a little.'});
    const ok = Engine.act(a.room.S, a.seat, j.a);
    if (ok) commit(a.room);
    send(res, 200, {ok});
  });
  if (p === '/api/check') return readJSON(req, res, j => {          /* same-phone games ask here; the page sends card numbers and the server looks the names up itself */
    if (j.dv !== DV) return send(res, 409, {err: 'The film list was just updated, so this page is out of date.', stale: true});
    if (!rate('chk:' + ipOf(req), 40, 60000)) return send(res, 429, {err: 'Slow down a little.'});
    const D = Engine.D, c = j.c, face = j.face, f = j.f, q = typeof j.q === 'string' ? j.q.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 60) : '';
    if (!Number.isInteger(c) || !Number.isInteger(face) || c < 0 || face < 0 || c >= D.people.length || face >= D.people.length || !Number.isInteger(f) || f < -1 || f >= D.films.length || (f < 0 && q.length < 2)) return send(res, 400, {err: 'Bad request.'});
    const job = jobFor(c, face, f, q);
    checker.run(job).then(r => { console.log(JSON.stringify({ev: 'web-check', mode: 'local', dv: DV, a: job.people[0].name, b: job.people[1].name, film: job.title ? job.title + ' (' + job.year + ')' : null, typed: job.q || null, st: r.st, page: r.pg || null, hasA: r.a, hasB: r.b, note: r.n || null})); send(res, 200, {r}); });
  });
  if (p === '/api/vc') return readJSON(req, res, j => {
    const a = auth(res, j); if (!a) return;
    const on = j.on ? 1 : 0; if (a.p.vc !== on) { a.p.vc = on; touch(a.room); }
    send(res, 200, {ok: true});
  });
  if (p === '/api/signal') return readJSON(req, res, j => {
    const a = auth(res, j); if (!a) return;
    if (!rate('sig:' + j.pid, 400, 10000)) return send(res, 429, {err: 'Slow down a little.'});
    const to = a.room.S.pl.find(q => q.uid === String(j.to || ''));
    if (!to || to === a.p || !a.p.vc || !to.vc || JSON.stringify(j.data || '').length > 8000) return send(res, 200, {ok: false});
    const payload = JSON.stringify({from: a.p.uid, data: j.data});
    for (const res2 of (a.room.conns.get(to.pid) || [])) sse(res2, 'signal', payload);
    send(res, 200, {ok: true});
  });
  if (p === '/api/leave') return readJSON(req, res, j => {
    const a = auth(res, j); if (!a) return send(res, 200, {ok: true});
    removePlayer(a.room, j.pid); send(res, 200, {ok: true});
  });
  send(res, 404, {err: 'Not found.'});
}

/* ---------- static files ---------- */
const fileCache = new Map();
function serveFile(req, res, file, status) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, Object.assign({'Content-Type': 'text/plain; charset=utf-8'}, SEC)); return res.end('Not found'); }
    const ext = path.extname(file).toLowerCase(), type = MIME[ext] || 'application/octet-stream';
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const dataFile = path.dirname(file) === path.join(PUB, 'data');
    const headers = Object.assign(dataFile ? {'X-Data-Version': DV} : {}, {'Content-Type': type, 'ETag': etag, 'Cache-Control': /^\.(jpe?g|png|webp|avif)$/.test(ext) ? 'public, max-age=3600' : 'no-cache', 'Vary': 'Accept-Encoding'}, SEC);
    if (req.headers['if-none-match'] === etag && !status) { res.writeHead(304, headers); return res.end(); }
    const wantGz = GZ.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const send_ = buf => { if (wantGz) headers['Content-Encoding'] = 'gzip'; headers['Content-Length'] = buf.length; res.writeHead(status || 200, headers); res.end(req.method === 'HEAD' ? undefined : buf); };
    const c = fileCache.get(file);
    if (c && c.etag === etag) return send_(wantGz ? c.gz : c.raw);
    fs.readFile(file, (e2, raw) => {
      if (e2) { res.writeHead(500, SEC); return res.end('Error'); }
      const gz = GZ.has(ext) ? zlib.gzipSync(raw) : null;
      if (raw.length < 400000) fileCache.set(file, {etag, raw, gz});
      send_(wantGz ? gz : raw);
    });
  });
}
function staticFiles(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SEC); return res.end(); }
  let rel; try { rel = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400, SEC); return res.end(); }
  if (rel.includes('\0')) { res.writeHead(400, SEC); return res.end(); }
  const file = path.join(PUB, path.normalize(rel));
  if (file !== PUB && !file.startsWith(PUB + path.sep)) { res.writeHead(403, SEC); return res.end(); }
  const index = path.join(PUB, 'index.html');
  if (rel === '/' || rel.endsWith('/')) return serveFile(req, res, index);
  if (path.extname(rel)) return serveFile(req, res, file);
  serveFile(req, res, index); /* page routes like /play, /deck, /t/ABCDE are handled by the browser app */
}

/* REDIRECT_TO: set on an old address so every page link sends people to the new one, for example https://cast-a-trophy.onrender.com */
const MOVED = /^https:\/\/[a-z0-9.-]+$/i.test(process.env.REDIRECT_TO || '') ? process.env.REDIRECT_TO : '';
const handler = (req, res) => {
  let url; try { url = new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400); return res.end(); }
  if (MOVED && url.pathname !== '/api/health') {
    if (req.method === 'GET' || req.method === 'HEAD') { res.writeHead(308, {Location: MOVED + url.pathname + url.search, 'Cache-Control': 'no-store'}); return res.end(); }
    return send(res, 410, {err: 'This address has moved to ' + MOVED + '. Please open that link.', moved: MOVED});
  }
  try {
    if (url.pathname.startsWith('/api/')) return api(req, res, url);
    staticFiles(req, res, url);
  } catch (e) { console.error(e); try { send(res, 500, {err: 'Server error.'}); } catch (e2) {} }
};
const server = (process.env.TLS_KEY && process.env.TLS_CERT)
  ? https.createServer({key: fs.readFileSync(process.env.TLS_KEY), cert: fs.readFileSync(process.env.TLS_CERT)}, handler)
  : http.createServer(handler);
server.keepAliveTimeout = 65000;
if (require.main === module) {
  server.listen(PORT, HOST, () => console.log(`Cast-a-Trophy is running on ${process.env.TLS_KEY ? 'https' : 'http'}://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`));
  const bye = () => { for (const room of [...rooms.values()]) dropRoom(room); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
}
module.exports = {server, rooms};
