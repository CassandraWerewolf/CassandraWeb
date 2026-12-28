// BBCode as BGG shows it, for previews (the automod rule set, step 10). Everything
// is escaped first, so the only HTML in the result is the few tags made here: bold,
// italic, underline, strike ([-]), color, size, links (http and https only), quotes
// ([q]), spoilers ([o]), center, a rule ([hr]) and BGG's red, green and blue text
// (r{…}r, g{…}g, b{…}b). Anything else stays as typed, as BGG would show it.
//
// The page's security policy refuses style attributes in HTML, so a color or size is
// written as data-bb-color / data-bb-size, and BbcodePreview.vue applies it through
// the element's style (which the policy allows).

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/**
 * Text with every HTML-special character escaped.
 *
 * @param text - any text
 * @returns the text, safe to put in HTML
 */
const escape = (text: string): string => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!)

/** A color BGG takes: a name or #rgb / #rrggbb. */
const COLOR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|[a-z]{3,20})$/i

/** Simple pairs: [tag]…[/tag] → <html>…</html>. */
const PAIRS: [string, string, string][] = [
  ['b', '<b>', '</b>'],
  ['i', '<i>', '</i>'],
  ['u', '<u>', '</u>'],
  ['-', '<s>', '</s>'],
  ['center', '<div class="bb-center">', '</div>'],
  ['o', '<span class="bb-spoiler">', '</span>'],
]

/**
 * BBCode as HTML, for a preview.
 *
 * @param bbcode - the text as typed
 * @returns safe HTML: escaped text plus the tags listed at the top of this file, line breaks as <br>
 */
export function bbcodeHtml(bbcode: string): string {
  let h = escape(bbcode)
  // Inner tags first, so each pass can match what it encloses; nested pairs need a few passes.
  for (let pass = 0; pass < 4; pass++) {
    const before = h
    for (const [tag, open, close] of PAIRS) {
      const t = tag.replace('-', '\\-')
      h = h.replace(new RegExp(`\\[${t}\\]([\\s\\S]*?)\\[\\/${t}\\]`, 'gi'), `${open}$1${close}`)
    }
    h = h.replace(/\[color=([^\]]{1,20})\]([\s\S]*?)\[\/color\]/gi, (all, c: string, inner: string) =>
      COLOR.test(c) ? `<span data-bb-color="${c}">${inner}</span>` : all,
    )
    h = h.replace(/\[size=(\d{1,2})\]([\s\S]*?)\[\/size\]/gi, (_all, n: string, inner: string) => {
      const px = Math.min(30, Math.max(8, Number(n)))
      return `<span data-bb-size="${px}">${inner}</span>`
    })
    h = h.replace(/\[q(?:=&quot;([^\]]{1,60}?)&quot;)?\]([\s\S]*?)\[\/q\]/gi, (_all, who: string | undefined, inner: string) =>
      `<blockquote class="bb-quote">${who ? `<div class="bb-quote-who">${who} wrote:</div>` : ''}${inner}</blockquote>`,
    )
    h = h.replace(/r\{([\s\S]*?)\}r/g, '<span class="bb-red">$1</span>')
    h = h.replace(/g\{([\s\S]*?)\}g/g, '<span class="bb-green">$1</span>')
    h = h.replace(/b\{([\s\S]*?)\}b/g, '<span class="bb-blue">$1</span>')
    if (h === before) break
  }
  h = h.replace(/\[url=(https?:\/\/[^\]\s]{1,500})\]([\s\S]*?)\[\/url\]/gi, '<a href="$1" target="_blank" rel="noopener noreferrer nofollow">$2</a>')
  h = h.replace(/\[url\](https?:\/\/[^[\s]{1,500})\[\/url\]/gi, '<a href="$1" target="_blank" rel="noopener noreferrer nofollow">$1</a>')
  h = h.replace(/\[hr\]/gi, '<hr class="bb-hr">')
  return h.replace(/\r?\n/g, '<br>')
}
