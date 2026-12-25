// Chat formatting, Discord style: **bold**, *italic* or _italic_, ***both***,
// __underline__, ~~strike~~, and line breaks. A port of chat_markup() from
// werewolf/php/chat_rules.php; the server runs it once on a message as typed,
// before the HTML cleaner, and the apps use it for the composer's preview.
//
// The rules:
//   - the opening marker starts a word and the closing marker ends one, so
//     snake_case_names and 2*3*4 stay as typed;
//   - there's no space just inside the markers ("* not this *" stays);
//   - there's a letter or number between them, and words made only of
//     punctuation (faces like *_* or ~_~) are never paired;
//   - a pair stays on one line.
// Nothing changes inside HTML tags or web addresses.
//
// The old site's patterns are PHP's with the u flag, which makes \s, \S and \b
// follow Unicode (PCRE2 10.44). JavaScript's don't, so those are spelled out:
// SPACE is PCRE2's Unicode \s, WORD its Unicode \w.

/** PCRE2's Unicode `\s`, as a character-class body (JavaScript's `\s` differs). */
const SPACE = '\\t\\n\\x0B\\f\\r \\x85\\xA0\\u1680\\u180E\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000';
/** PCRE2's Unicode `\w`, as a character-class body. */
const WORD = '\\p{L}\\p{N}\\p{Mn}\\p{Pc}';
/** Punctuation a face is made of: the ASCII marks other than < (PHP's [!-/:;=-@\[-`{-\~]). */
const PUNCT = '!-/:;=-@\\[-`{-~';

/** The parts left alone: HTML tags, web addresses, and words made only of punctuation. */
const PROTECTED = new RegExp(
  `(<[^>]*>|(?<![${WORD}])(?:https?://|www\\.)[^${SPACE}<]+|(?<![^${SPACE}])[${PUNCT}]*[*_~][${PUNCT}]*(?![^${SPACE}]))`,
  'giu',
);

/** Marker, the character it's made of, and the tags it becomes. Longest markers first. */
const MARKS: readonly (readonly [mark: string, char: string, open: string, close: string])[] = [
  ['***', '*', '<b><i>', '</i></b>'],
  ['**', '*', '<b>', '</b>'],
  ['__', '_', '<u>', '</u>'],
  ['~~', '~', '<strike>', '</strike>'],
  ['*', '*', '<i>', '</i>'],
  ['_', '_', '<i>', '</i>'],
];

/** Escapes `s` for use inside a RegExp. */
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/** One pattern per marker (longest first) that finds a marked span, with the tags it becomes. */
const PAIRS = MARKS.map(([mark, char, open, close]) => {
  const m = escapeRegExp(mark);
  const c = escapeRegExp(char);
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}${c}])${m}(?=[^${SPACE}${c}])([^\\n]*?[^${SPACE}${c}])${m}(?![\\p{L}\\p{N}${c}])`, 'gu');
  return { pattern, open, close };
});

/** A letter or number: a marked span needs one to be formatted. */
const HAS_LETTER = /[\p{L}\p{N}]/u;

/**
 * Turns the Discord-style markers in `text` into <b>, <i>, <u> and <strike>, and line breaks into <br>.
 *
 * @param text - A chat message as typed.
 * @returns HTML, still to be cleaned by the server's HTML cleaner. Tags, web addresses and punctuation faces are left as typed.
 * @example `chatMarkup('**hi** _there_')` gives `'<b>hi</b> <i>there</i>'`.
 */
export function chatMarkup(text: string): string {
  // split() with a capturing group puts the protected parts at the odd indexes.
  return text
    .split(PROTECTED)
    .map((part, i) => {
      if (i % 2 === 1) return part; // a tag, an address or a face
      for (const { pattern, open, close } of PAIRS) {
        part = part.replace(pattern, (whole, inner: string) => (HAS_LETTER.test(inner) ? `${open}${inner}${close}` : whole));
      }
      return part.replace(/\r\n|\r|\n/g, '<br>'); // Shift+Enter or the New Line button
    })
    .join('');
}
