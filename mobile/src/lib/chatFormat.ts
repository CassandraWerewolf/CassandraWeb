// Chat formatting, Discord style: **bold**, *italic* or _italic_, ***both***,
// __underline__, ~~strike~~. Messages are stored as cleaned HTML; the server turns
// the markers into tags when a message is sent (chatMarkup in cassy-shared/chat).
//
// - composerHtml(): the composer's own preview, with the same matching rules.
// - toggleFormat(): what the composer's Format bar does to the highlighted text.
// - plainText(): a stored message without its tags, for one-line previews.
// - typedText(): a stored message back as typed, for editing it.
// Showing a stored message is ChatText.vue's job (it never inserts raw HTML).

/** A style the Format bar can toggle. */
export type FormatStyle = 'bold' | 'italic' | 'underline' | 'strike'

/** Marker, the character it's made of, and the tags it becomes. Longest markers first. */
const MARKS: [mark: string, char: string, open: string, close: string][] = [
  ['***', '*', '<b><i>', '</i></b>'],
  ['**', '*', '<b>', '</b>'],
  ['__', '_', '<u>', '</u>'],
  ['~~', '~', '<strike>', '</strike>'],
  ['*', '*', '<i>', '</i>'],
  ['_', '_', '<i>', '</i>'],
]

/** Escapes a string for use in a regular expression. */
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')

// Parts left alone: HTML tags, web addresses, and words made only of punctuation
// (faces like *_* or ~_~, which must not pair up). Same pattern as the server's
// chatMarkup, used here by composerHtml.
const PROTECTED = /(<[^>]*>|\b(?:https?:\/\/|www\.)[^\s<]+|(?<!\S)[!-/:;=-@[-`{-~]*[*_~][!-/:;=-@[-`{-~]*(?!\S))/iu

const MARKER: Record<FormatStyle, string> = { bold: '**', italic: '*', underline: '__', strike: '~~' }

/** How many times `ch` repeats just before index `at` (backwards) or from it (forwards). */
function runBefore(s: string, at: number, ch: string): number {
  let n = 0
  while (at - n - 1 >= 0 && s[at - n - 1] === ch) n++
  return n
}
/** How many copies of `ch` run from `at` onward in `s`. */
function runAfter(s: string, at: number, ch: string): number {
  let n = 0
  while (at + n < s.length && s[at + n] === ch) n++
  return n
}

/** Is this style already on, judging by the markers around [start, end)? */
function isOn(s: string, start: number, end: number, style: FormatStyle): boolean {
  const ch = MARKER[style].charAt(0)
  const before = runBefore(s, start, ch)
  const after = runAfter(s, end, ch)
  // Stars are shared: ** is bold, * is italic, *** is both.
  if (style === 'bold') return before >= 2 && after >= 2
  if (style === 'italic') return before % 2 === 1 && after % 2 === 1
  return before >= 2 && after >= 2
}

/**
 * The Format bar: put `style` on the highlighted text, or take it off if it's
 * already on. Spaces at the edges of the selection stay outside the markers
 * (a marker next to a space doesn't format), and each line is wrapped on its own
 * (a pair can't cross a line). Returns the new text and the new selection.
 */
export function toggleFormat(text: string, start: number, end: number, style: FormatStyle) {
  // Shrink the selection past spaces at either edge.
  while (start < end && /\s/.test(text[start]!)) start++
  while (end > start && /\s/.test(text[end - 1]!)) end--
  if (start === end) return { text, start, end }

  const mark = MARKER[style]
  if (isOn(text, start, end, style)) {
    const n = mark.length
    const out = text.slice(0, start - n) + text.slice(start, end) + text.slice(end + n)
    return { text: out, start: start - n, end: end - n }
  }
  // Wrap each line's words separately.
  const selected = text.slice(start, end)
  const wrapped = selected
    .split('\n')
    .map((line) => line.replace(/^(\s*)(.*?)(\s*)$/u, (_, a: string, body: string, b: string) => (body ? `${a}${mark}${body}${mark}${b}` : `${a}${b}`)))
    .join('\n')
  const out = text.slice(0, start) + wrapped + text.slice(end)
  // Keep the words selected (inside the markers) so styles can be stacked.
  const lines = selected.split('\n').length
  return lines === 1
    ? { text: out, start: start + mark.length, end: end + mark.length }
    : { text: out, start, end: start + wrapped.length }
}

/** Which styles are on for this selection (to light up the Format bar's buttons). */
export function activeStyles(text: string, start: number, end: number): Record<FormatStyle, boolean> {
  while (start < end && /\s/.test(text[start]!)) start++
  while (end > start && /\s/.test(text[end - 1]!)) end--
  return {
    bold: start < end && isOn(text, start, end, 'bold'),
    italic: start < end && isOn(text, start, end, 'italic'),
    underline: start < end && isOn(text, start, end, 'underline'),
    strike: start < end && isOn(text, start, end, 'strike'),
  }
}

/** A stored message as one line of plain text (tags removed, line breaks as spaces). */
export function plainText(html: string): string {
  if (!html.includes('<') && !html.includes('&')) return html
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, ' ').replace(/<img[^>]*>/gi, ' [picture] '), 'text/html')
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/**
 * The composer's in-box preview, like Instagram: the text exactly as typed,
 * markers included, with the words between them styled. Returns HTML for the
 * styled copy drawn under the text box. Safe to insert: every character typed is
 * escaped first, and the only tags are the fixed ones added here.
 */
export function composerHtml(text: string): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  // Same matching as chatMarkup(), but each pair becomes two private-use
  // characters (one per marker kind) so later passes can't match the markers again.
  const parts = escaped.split(new RegExp(PROTECTED.source, 'giu'))
  const body = parts
    .map((part, i) => {
      if (i % 2 === 1) return part
      MARKS.forEach(([mark, char], k) => {
        const m = esc(mark)
        const c = esc(char)
        const re = new RegExp(`(?<![\\p{L}\\p{N}${c}])${m}(?=[^\\s${c}])([^\\n]*?[^\\s${c}])${m}(?![\\p{L}\\p{N}${c}])`, 'gu')
        const open = String.fromCharCode(0xe100 + k * 2)
        const close = String.fromCharCode(0xe101 + k * 2)
        part = part.replace(re, (whole, inner: string) => (/[\p{L}\p{N}]/u.test(inner) ? `${open}${inner}${close}` : whole))
      })
      return part
    })
    .join('')
  const STYLE = ['bi', 'b', 'u', 's', 'i', 'i'] // per MARKS entry
  return body.replace(/[-]/g, (ch) => {
    const code = ch.charCodeAt(0) - 0xe100
    const k = Math.floor(code / 2)
    const [mark] = MARKS[k]!
    const cls = STYLE[k]
    return code % 2 === 0 ? `<span class="mk">${mark}</span><span class="${cls}">` : `</span><span class="mk">${mark}</span>`
  })
}

/** The markers each tag came from, for {@link typedText}. */
const TYPED: Record<string, string> = { b: '**', strong: '**', i: '*', em: '*', u: '__', s: '~~', strike: '~~', del: '~~' }

/**
 * A stored message back as it was typed: formatting as markers, line breaks as
 * line breaks, mentions and links as their text, pictures as their address.
 * For editing your own message.
 */
export function typedText(html: string): string {
  if (!html.includes('<') && !html.includes('&')) return html
  const walk = (node: Node): string =>
    [...node.childNodes]
      .map((child) => {
        if (child.nodeType === Node.TEXT_NODE) return child.textContent ?? ''
        if (child.nodeType !== Node.ELEMENT_NODE) return ''
        const name = (child as Element).localName
        if (name === 'br') return '\n'
        // A Giphy or Tenor picture goes back to the address it was posted as.
        if (name === 'a' && (child as Element).querySelector('img[src^="/ext/"]')) return (child as Element).getAttribute('href') ?? ''
        const mark = TYPED[name] ?? ''
        return `${mark}${walk(child)}${mark}`
      })
      .join('')
  return walk(new DOMParser().parseFromString(html, 'text/html').body)
}
