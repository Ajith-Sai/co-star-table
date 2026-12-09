/* Reads the cast of a film out of the wikitext of its English Wikipedia article.
   Only two places are used, because they hold the cast and little else: the infobox "starring" line and the "Cast" section.
   Nothing from the rest of the article is read, so a name that is only mentioned in the plot or the reviews never counts. */

const LINK = /\[\[([^\[\]|#]+)(?:#[^\[\]|]*)?(?:\|([^\[\]]*))?\]\]/g;
const SKIP_NS = /^(file|image|category|wikipedia|help|template|portal|special|talk):/i;
const WRAP = new Set(['plainlist', 'plain list', 'unbulleted list', 'ubl', 'hlist', 'flatlist', 'flat list', 'bulleted list', 'nowrap', 'small', 'nobold', 'center', 'div col', 'colbegin']);
const PIPE = '\u0001';

/* Take out comments, references and templates, but keep what list templates wrap ("{{plainlist|* [[A]] * [[B]]}}"). */
function strip(text) {
  let s = String(text || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<ref\b[^>]*\/>/gi, '').replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '');
  s = s.replace(/\[\[[^\[\]]*\]\]/g, m => m.replace(/\|/g, PIPE));            // protect the pipe inside [[Target|Shown]] from the template splitting below
  for (let i = 0; i < 12; i++) {
    const next = s.replace(/\{\{([^{}]*)\}\}/g, (m, inner) => {
      const parts = inner.split('|'), name = parts[0].trim().toLowerCase();
      return WRAP.has(name) ? '\n' + parts.slice(1).join('\n') + '\n' : '';
    });
    if (next === s) break; s = next;
  }
  return s.replace(/<br\s*\/?>/gi, '\n').replace(new RegExp(PIPE, 'g'), '|');
}

function linksIn(s) {
  const out = []; let m; LINK.lastIndex = 0;
  while ((m = LINK.exec(s))) { const t = m[1].trim().replace(/_/g, ' '); if (t && !SKIP_NS.test(t)) out.push({target: t, text: (m[2] || t).replace(/'{2,}/g, '').trim()}); }
  return out;
}
const plain = s => s.replace(LINK, (m, t, d) => d || t).replace(/'{2,}/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/* The text of one infobox parameter ("starring", "director", "music"). */
function paramBlock(wikitext, name) {
  const m = new RegExp('\\n\\s*\\|\\s*' + name + '\\s*=([\\s\\S]*?)(?=\\n\\s*\\|\\s*[A-Za-z_ ]+?\\s*=|\\n\\s*\\}\\})', 'i').exec(wikitext);
  return m ? m[1] : '';
}
const starringBlock = wikitext => paramBlock(wikitext, 'starring');

/* The text of the Cast section, down to the next heading of the same or a higher level. Sub-headings (Main cast, Supporting cast) stay in. */
function castSection(wikitext) {
  const lines = wikitext.split('\n'); let start = -1, level = 0, skip = 0; const out = [];
  for (let i = 0; i < lines.length; i++) {
    const h = /^(={2,6})\s*(.+?)\s*\1\s*$/.exec(lines[i]);
    if (start < 0) { if (h && /^(cast|casting|cast and characters|cast members|main cast|starring)\b/i.test(plain(h[2]))) { start = i; level = h[1].length; } continue; }
    if (h) {
      if (h[1].length <= level) break;
      skip = /crew|technical|production|soundtrack|music/i.test(plain(h[2])) ? h[1].length : (skip && h[1].length > skip ? skip : 0);   // a "Crew" sub-heading is not cast
    }
    if (!skip) out.push(lines[i]);
  }
  return out.join('\n');
}

/* The part of a cast line that names the actor: "[[Mahesh Babu]] as Rishi" -> "[[Mahesh Babu]]". */
function actorPart(line) {
  const cut = [' as ', ' – ', ' — ', ' - ', ' ... ', ' … '].map(sep => line.indexOf(sep)).filter(i => i >= 0);
  return cut.length ? line.slice(0, Math.min(...cut)) : line;
}

/* {links: [{target, text}], names: [plain strings]} for one article. Links are the reliable part; plain names (no link) only come from bullets and the starring line. */
function parseCast(wikitext) {
  const links = [], names = [];
  const take = chunk => {
    linksIn(chunk).forEach(l => links.push(l));
    plain(chunk.replace(LINK, ' , ')).split(/\s*(?:,|&|\band\b|\/|;)\s*/).forEach(n => { n = n.trim(); if (n && n.split(' ').length <= 4 && /^[A-Z]/.test(n)) names.push(n); });   // unlinked names, even on a line that also has links
  };
  const star = strip(starringBlock(wikitext));
  star.split('\n').map(l => l.replace(/^[\s*#:;]+/, '').trim()).filter(Boolean).forEach(take);
  const cast = strip(castSection(wikitext));
  cast.split('\n').forEach(raw => {
    if (!/^\s*[*#;]/.test(raw)) return;                                    // bullets only; tables and prose are skipped on purpose
    const line = raw.replace(/^[\s*#:;]+/, '').trim(); if (line) take(actorPart(line));
  });
  return {links, names};
}

/* Directors and music directors come from the infobox "director" and "music" lines. Same shape as parseCast. */
function parseCrew(wikitext) {
  const links = [], names = [];
  for (const key of ['director', 'music']) {
    strip(paramBlock(wikitext, key)).split('\n').map(l => l.replace(/^[\s*#:;]+/, '').trim()).filter(Boolean).forEach(chunk => {
      linksIn(chunk).forEach(l => links.push(l));
      plain(chunk.replace(LINK, ' , ')).split(/\s*(?:,|&|\band\b|\/|;)\s*/).forEach(n => { n = n.trim(); if (n && n.split(' ').length <= 4 && /^[A-Z]/.test(n)) names.push(n); });
    });
  }
  return {links, names};
}

/* "Mirai (2025 film)", "Eega (Telugu film)", "Vikram (2022 Tamil film)" -> "Mirai", "Eega", "Vikram". */
const filmTitle = t => String(t || '').replace(/\s*\((?:\d{4}\s+)?(?:[A-Za-z-]+\s+)?(?:film|movie)\)\s*$/i, '').trim();
/* "Nani (actor)" -> "Nani". */
const bareName = t => String(t || '').replace(/\s*\([^)]*\)\s*$/, '').trim();

module.exports = {strip, linksIn, plain, paramBlock, starringBlock, castSection, actorPart, parseCast, parseCrew, filmTitle, bareName};
