// Finding actions in a post's scan text: [vote NAME], [unvote], [dawn], …
// inside bold, as bin/scan_posts_for_votes.pl's get_action() did.
//
// The Perl pattern, for an action word such as "vote":
//   find:    <b>.*?\[\W*?vote\W*?(.*?)\].*?</b>      (case ignored)
//   remove:  <b>.*?\[\W*?vote\W*?.*?\]   → "<b>"
// "." never crosses a line break, so the whole action, from <b> to </b>, sits on
// one line. Any punctuation may stand around the word ("[ vote: bob ]"). After
// each find, the first text the looser remove pattern matches is cut out and
// the search starts again; the two can pick different places, and that is
// copied as it is.

const cache = new Map<string, { find: RegExp; remove: RegExp }>();

/**
 * The find and remove patterns for one action word (cached).
 * @param word - The action word, such as "vote".
 * @param unicode - Read text as Unicode (else as bytes, as the Perl did).
 */
function patterns(word: string, unicode: boolean): { find: RegExp; remove: RegExp } {
  const key = `${unicode ? 'u' : 'p'}:${word}`;
  let p = cache.get(key);
  if (!p) {
    // Perl's \W on byte strings is anything but an ASCII letter, digit or _.
    const nonWord = unicode ? '[^\\p{L}\\p{N}_]' : '[^A-Za-z0-9_]';
    const dot = '[^\\n]';
    const flags = unicode ? 'iu' : 'i';
    p = {
      find: new RegExp(`<b>${dot}*?\\[${nonWord}*?${word}${nonWord}*?(${dot}*?)\\]${dot}*?<\\/b>`, flags),
      remove: new RegExp(`<b>${dot}*?\\[${nonWord}*?${word}${nonWord}*?${dot}*?\\]`, flags),
    };
    cache.set(key, p);
  }
  return p;
}

/** The text inside the brackets of each `word` action in `text`, in the order the Perl found them. */
export function findActions(text: string, word: string, unicode: boolean): string[] {
  const { find, remove } = patterns(word, unicode);
  const found: string[] = [];
  let data = text;
  for (let m = find.exec(data); m; m = find.exec(data)) {
    found.push(m[1] ?? '');
    data = data.replace(remove, '<b>');
  }
  return found;
}
