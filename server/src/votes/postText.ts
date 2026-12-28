// The text the vote scanner searches: a post with its quotes taken out.
//
// The Perl (bin/scan_posts_for_votes.pl) read the post with libxml2's HTML
// parser, removed every <div> (BGG puts quotes in divs, so a quoted vote never
// counts), and searched the XML text libxml2 wrote back. That text decides
// what the vote patterns find (where tags close, how characters are escaped),
// so src/votes/libxmlHtml.ts copies libxml2's rules.
//
// Characters (Todd, 2026-12-24: accents fixed):
//   - Perl mode: the Perl handed libxml2 the post's UTF-8 bytes, which it read
//     as Latin-1, and every character above ASCII came out as &#xHH;, so "é"
//     became &#xC3;&#xA9; and a name with an accent could never be matched.
//   - Unicode mode: the post is read as Unicode and written as it is; the
//     scanner then turns escapes back into characters (unescapeScanText).

import { parseHtml, removeElements, writeHtml } from './libxmlHtml.ts';

/** A string's UTF-8 bytes, one character per byte: how the Perl held database text. */
export function utf8Bytes(s: string): string {
  return Buffer.from(s, 'utf8').toString('latin1');
}

/**
 * The post `html` with its quotes removed, as the scanner reads it. Null for a
 * post the Perl couldn't read (empty, or only spaces or comments): it died
 * there, and the scan stopped.
 */
export function postScanText(html: string, unicode: boolean): string | null {
  const doc = parseHtml(unicode ? html.normalize('NFC') : utf8Bytes(html));
  if (!doc) return null;
  removeElements(doc, 'div');
  return writeHtml(doc, !unicode);
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Unicode mode: the characters the scan text's escapes stand for. */
export function unescapeScanText(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos);/gi, (whole, ref: string) => {
    const r = ref.toLowerCase();
    if (r.startsWith('#')) {
      const n = r.startsWith('#x') ? Number.parseInt(r.slice(2), 16) : Number.parseInt(r.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[r] ?? whole;
  });
}
