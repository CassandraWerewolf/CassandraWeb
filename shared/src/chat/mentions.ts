// @mentions in chat (Todd, 2026-12-23: only of the room's visible members).
// The server runs markMentions on a message after the HTML cleaner, with the
// names chat_members shows the poster, and passes the names it found to
// chat_post, which keeps only the room's visible members with exactly those
// names. A hidden member's name is never in the list, so typing it stays
// plain text, with no highlight and no notice.
//
// The highlight is added after cleaning on purpose: the cleaner removes any
// <span> a user types, so only this step can make one, and a mention can't
// be faked. The apps' renderer keeps <span class="mention">.

/** Escapes text as the HTML cleaner's serializer (parse5) writes it. */
function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const WORD_BEFORE = /[\p{L}\p{N}_]$/u;
const WORD_AFTER = /^[\p{L}\p{N}_]/u;

export interface MarkedMentions {
  /** The cleaned HTML with each mention wrapped in <span class="mention">. */
  html: string;
  /** The names mentioned, each once, in the order first mentioned. */
  names: string[];
}

/**
 * Find "@Name" in cleaned chat HTML for each of `names` (the room's visible
 * members as the poster sees them). Names may hold spaces; the longest name
 * that fits wins ("@Wolf 12" is Wolf 12, not Wolf 1). The "@" can't follow a
 * letter or number (so an e-mail address is no mention), and the name can't
 * run on into one ("@Bobby" doesn't mention Bob). Case and accents must match,
 * as the database compares them. Nothing inside a tag changes.
 */
export function markMentions(html: string, names: readonly string[]): MarkedMentions {
  const candidates = [...new Set(names.filter((n) => n.trim() !== ''))]
    .map((name) => ({ name, escaped: escapeText(name) }))
    .sort((a, b) => b.escaped.length - a.escaped.length);
  const found: string[] = [];
  if (candidates.length === 0 || !html.includes('@')) return { html, names: found };

  const out = html.split(/(<[^>]*>)/).map((part, i) => {
    if (i % 2 === 1) return part; // a tag
    let result = '';
    let at = 0;
    for (let i2 = part.indexOf('@'); i2 !== -1; i2 = part.indexOf('@', i2 + 1)) {
      if (i2 < at || WORD_BEFORE.test(part.slice(0, i2))) continue;
      const match = candidates.find(
        (c) => part.startsWith(c.escaped, i2 + 1) && !WORD_AFTER.test(part.slice(i2 + 1 + c.escaped.length)),
      );
      if (!match) continue;
      result += `${part.slice(at, i2)}<span class="mention">@${match.escaped}</span>`;
      at = i2 + 1 + match.escaped.length;
      if (!found.includes(match.name)) found.push(match.name);
    }
    return result + part.slice(at);
  });
  return { html: out.join(''), names: found };
}
