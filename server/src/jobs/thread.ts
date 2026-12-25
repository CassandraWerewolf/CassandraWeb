// A BGG thread from the XML API (/xmlapi2/thread), as the collector reads it
// (inventory: bin/get_thread.py, its parsing).
//
// The answer looks like
//   <thread id="…" numarticles="…"><subject>…</subject><articles>
//     <article id="…" username="…" postdate="2026-12-24T10:31:19-06:00"
//              editdate="…" numedits="0"><subject>…</subject><body>…</body></article>
//   …</articles></thread>
// The body is the post's HTML, escaped as XML text.

import { XMLParser } from 'fast-xml-parser';

/** One post of a BGG thread, as the collector saves it. */
export interface ThreadArticle {
  articleId: number;
  /** The poster's BGG name, as BGG sends it. */
  userName: string;
  /** When it was posted, US Central wall time "YYYY-MM-DD HH:MM:SS" (how the database keeps times). */
  timeStamp: string;
  /** How many times BGG says it was edited. */
  numEdits: number;
  /** The post's HTML; '' for an empty post. */
  text: string;
}

const DB_ZONE = 'America/Chicago';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  // Keep every value as text, untrimmed: a post's spaces and line breaks are kept.
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  processEntities: true,
  htmlEntities: false,
  isArray: (name, jpath) => jpath === 'thread.articles.article',
});

/**
 * BGG's postdate as the database keeps times: US Central wall time. A date
 * with an offset is converted (get_thread.py dropped the offset, which gave
 * the same answer while BGG sent Central times); one without is taken as
 * Central already. Null when it can't be read.
 */
export function centralTime(postdate: string): string | null {
  const s = postdate.trim();
  try {
    const hasZone = /(?:[zZ]|[+-]\d\d(?::?\d\d)?)$/.test(s) && /T|\s\d/.test(s);
    const local = hasZone
      ? Temporal.Instant.from(s).toZonedDateTimeISO(DB_ZONE).toPlainDateTime()
      : Temporal.PlainDateTime.from(s.replace(' ', 'T'));
    return local.toString({ smallestUnit: 'second' }).replace('T', ' ');
  } catch {
    return null;
  }
}

const CR_MARK = '\uffff';
/** Puts back the carriage returns that were marked before parsing. */
const restoreCr = (s: string): string => s.replaceAll(CR_MARK, '\r');

const MARKUP: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' };

/**
 * XML character references (&#233; &#x1F600;) as the characters themselves:
 * fast-xml-parser reads only the five named entities. Done on the raw XML,
 * where "&#" always starts a reference (a literal & is &amp;), so markup
 * characters go back as their named entities and nothing changes meaning.
 * A reference to a character XML doesn't allow, and CDATA sections, are left
 * as they were.
 */
export function decodeCharRefs(xml: string): string {
  return xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>|&#(?:x([0-9a-fA-F]+)|([0-9]+));/g, (ref, hex: string | undefined, dec: string | undefined) => {
    // A CDATA section is literal text: left alone.
    if (hex === undefined && dec === undefined) return ref;
    const code = hex !== undefined ? parseInt(hex, 16) : Number(dec);
    const allowed = code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff);
    if (!allowed) return ref;
    // A referenced CR must stay a CR, but the parser reads a bare one as a
    // line end: it travels as U+FFFF, which XML never allows in a document.
    if (code === 0xd) return CR_MARK;
    const ch = String.fromCodePoint(code);
    return MARKUP[ch] ?? ch;
  });
}

/** The text of an element as fast-xml-parser gives it: a string, or an object with #text (when it has attributes). */
function textOf(node: unknown): string {
  if (node === undefined || node === null) return '';
  if (typeof node === 'string') return node;
  if (typeof node === 'number' || typeof node === 'boolean') return String(node);
  if (typeof node === 'object' && '#text' in node) return textOf((node as Record<string, unknown>)['#text']);
  return '';
}

/** A parsed thread answer: its posts and how many were unreadable. */
export interface ParsedThread {
  articles: ThreadArticle[];
  /** Articles left out: no usable id or postdate. */
  unreadable: number;
}

/** The articles of a thread answer, in BGG's order; null when it isn't a thread answer. */
export function parseThread(xml: string): ParsedThread | null {
  let doc: unknown;
  try {
    // XML's own rule: line ends are read as \n (ElementTree did this too).
    doc = parser.parse(decodeCharRefs(xml.replace(/\r\n?/g, '\n')));
  } catch {
    return null;
  }
  const thread = (doc as { thread?: unknown } | null)?.thread;
  if (!thread || typeof thread !== 'object') return null;
  const articles = ((thread as { articles?: { article?: unknown[] } }).articles?.article ?? []) as Record<string, unknown>[];
  const out: ThreadArticle[] = [];
  let unreadable = 0;
  for (const a of articles) {
    const id = Number(a['@_id']);
    const time = centralTime(String(a['@_postdate'] ?? ''));
    if (!Number.isSafeInteger(id) || id <= 0 || time === null) {
      unreadable++;
      continue;
    }
    const edits = Number(a['@_numedits'] ?? 0);
    out.push({
      articleId: id,
      userName: restoreCr(String(a['@_username'] ?? '')),
      timeStamp: time,
      numEdits: Number.isSafeInteger(edits) && edits >= 0 ? edits : 0,
      text: restoreCr(textOf(a.body)),
    });
  }
  return { articles: out, unreadable };
}
