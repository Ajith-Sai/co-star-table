/* Shared helpers for matching film titles and person names between sources (Wikidata, IMDb, the hand-written supplement).
   Spelling-forgiving in the same way as the in-game search: "Chatrapathi" and "Chhatrapati" give the same key. */
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ROMAN = {ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7'};
/* Roman-numeral sequels become digits first, so "Part II" is not squeezed into "Part I". */
const numerals = s => s.replace(/\b(ii|iii|iv|vi|vii)\b/gi, m => ROMAN[m.toLowerCase()]).replace(/(\S)\s+I\s*$/, '$1 1');
const clean = s => fold(s).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const squeeze = s => clean(numerals(String(s || ''))).split(' ').filter(Boolean).map(w => w.replace(/(.)\1+/g, '$1').replace(/([bcdgjkpt])h/g, '$1').replace(/w/g, 'v')).join(' ');
const NOISE = /^(telugu|tamil|hindi|malayalam|kannada|dubbed|film|movie|\d{4}( film)?)$/;

/* Every key a title can be known by: the whole thing, without brackets, and each bracketed alternative title ("Singam (Yamudu)"). */
function titleKeys(title) {
  const t = String(title || ''), out = new Set();
  const add = v => {
    const k = squeeze(v); if (k) out.add(k);
    if (/^the\s+\S/i.test(v.trim())) { const k2 = squeeze(v.trim().replace(/^the\s+/i, '')); if (k2.length >= 3) out.add(k2); }
  };
  add(t.replace(/\([^)]*\)/g, ' '));
  add(t.replace(/[()]/g, ' '));
  (t.match(/\(([^)]*)\)/g) || []).forEach(p => { const inner = p.slice(1, -1).trim(); if (!NOISE.test(inner.toLowerCase())) add(inner); });
  return [...out];
}

function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < low) low = cur[j]; }
    if (low > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
/* Two title keys that differ only by a spelling slip. */
const digits = s => (s.match(/\d+/g) || []).join(',');
const alikeKeys = (a, b) => a === b || digits(a) === digits(b) && (Math.min(a.length, b.length) >= 5 && lev(a, b, a.length >= 14 ? 2 : 1) <= (a.length >= 14 ? 2 : 1));

/* Does the IMDb name belong to the deck card? "Samantha" matches "Samantha Ruth Prabhu"; "Jr. NTR" needs the alias. */
const ALIAS = {
  'Jr. NTR': ['N.T. Rama Rao Jr.', 'NTR Jr.', 'Jr NTR', 'Nandamuri Taraka Rama Rao Jr.'],
  'Balakrishna': ['Nandamuri Balakrishna', 'Nandamuri Bala Krishna', 'N. Balakrishna'],
  'Chiranjeevi': ['Chiranjeevi Konidela', 'Konidela Chiranjeevi'],
  'Pawan Kalyan': ['Pawan Kalyan Konidela'],
  'Ram Charan': ['Ram Charan Teja', 'Ram Charan Konidela'],
  'Ali': ['Ali Basha'],
  'Kalyan Ram': ['Nandamuri Kalyan Ram'],
  'Shankar': ['S. Shankar', 'Shankar Shanmugam'],
  'Devi Sri Prasad': ['Devi Sri Prasad'],
  'Thaman S': ['S. Thaman', 'Thaman', 'S S Thaman'],
  'Saluri Koteswara Rao': ['Koti', 'Saluri Koti'],
  'Anirudh Ravichander': ['Anirudh'],
  'Mickey J. Meyer': ['Mickey J Meyer'],
  'R. P. Patnaik': ['RP Patnaik', 'R P Patnaik'],
  'Yuvan Shankar Raja': ['Yuvan Shankar Raja'],
};
const tokens = s => clean(s).split(' ').filter(Boolean);
function nameCompat(deckName, imdbName) {
  const A = tokens(deckName), B = tokens(imdbName);
  if (!A.length || !B.length) return false;
  if (A.join('') === B.join('')) return true;
  if ((ALIAS[deckName] || []).some(x => tokens(x).join('') === B.join(''))) return true;
  const sb = new Set(B), sa = new Set(A);
  if (A.every(t => sb.has(t))) return true;                       // "Samantha" in "Samantha Ruth Prabhu"
  if (B.length >= 2 && B.every(t => sa.has(t))) return true;      // "Vijay Sethupathi" -> "Sethupathi Vijay" style swaps and shortenings
  if (A.length === B.length && A.length >= 2) {                   // one-letter spelling slips: "Devarakonda" / "Deverakonda"
    const rest = B.slice(); let ok = true;
    for (const t of A) { const k = rest.findIndex(u => u === t || (t.length >= 5 && lev(t, u, 1) <= 1)); if (k < 0) { ok = false; break; } rest.splice(k, 1); }
    if (ok) return true;
  }
  return false;
}
module.exports = {clean, squeeze, titleKeys, lev, alikeKeys, nameCompat, ALIAS};
