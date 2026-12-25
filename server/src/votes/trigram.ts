// The vote scanner's fuzzy name match: a port of the Perl module
// String::Trigram 0.12 (CPAN), as bin/scan_posts_for_votes.pl uses it:
// groups of 3 characters, 2 spaces of padding on each side, case ignored,
// warp 1.5, and a name counts only when its similarity is above 0.25.
//
// Strings are compared character by character. The scanner decides what a
// character is: in Perl mode every UTF-8 byte is one (the Perl read bytes from
// the database), in Unicode mode every code point is one.
//
// Similarity, from the module: with `same` the trigrams the two strings share
// and `all` the distinct trigrams of both,
//   all = paddedLength(input) + paddedLength(name) - 2 * 3 - same + 2
//   sim = (all^warp - (all - same)^warp) / all^warp      (same / all when warp is 1)
// The best match is every name with the highest similarity; the scanner uses
// it only when there is exactly one.

/** The fuzzy match's options; the defaults are String::Trigram's as the scanner used it. */
export interface TrigramOptions {
  /** How to lower-case: the Perl lower-cased ASCII letters only. */
  lower: (s: string) => string;
  ngram?: number;
  warp?: number;
  minSim?: number;
}

interface Entry {
  /** The name as given (what a match returns). */
  name: string;
  /** Characters of the padded, lower-cased name. */
  len: number;
}

/** The vote scanner's fuzzy name match, a port of String::Trigram 0.12. */
export class Trigram {
  readonly #ngram: number;
  readonly #warp: number;
  readonly #minSim: number;
  readonly #lower: (s: string) => string;
  readonly #pad: string;
  /** trigram -> name -> how many times the name holds it. */
  readonly #index = new Map<string, Map<Entry, number>>();

  /**
   * Indexes the names to match against.
   * @param base - The names.
   * @param options - How to lower-case, and the module's settings.
   */
  constructor(base: readonly string[], options: TrigramOptions) {
    this.#ngram = options.ngram ?? 3;
    this.#warp = options.warp ?? 1.5;
    this.#minSim = options.minSim ?? 0.25;
    this.#lower = options.lower;
    this.#pad = ' '.repeat(this.#ngram - 1);
    const seen = new Set<string>();
    for (const name of base) {
      const key = this.#lower(name);
      // A name that lower-cases to one already listed is skipped; the first wins.
      if (seen.has(key)) continue;
      seen.add(key);
      const chars = Array.from(this.#pad + key + this.#pad);
      const entry: Entry = { name, len: chars.length };
      for (let i = 0; i < chars.length - this.#ngram + 1; i++) {
        const tri = chars.slice(i, i + this.#ngram).join('');
        let names = this.#index.get(tri);
        if (!names) this.#index.set(tri, (names = new Map()));
        names.set(entry, (names.get(entry) ?? 0) + 1);
      }
    }
  }

  /** Every name more similar than the minimum, with its similarity. */
  similar(input: string): Map<string, number> {
    const chars = Array.from(this.#pad + this.#lower(input) + this.#pad);
    const left = new Map<string, Map<Entry, number>>();
    const same = new Map<Entry, number>();
    for (let i = 0; i < chars.length - this.#ngram + 1; i++) {
      const tri = chars.slice(i, i + this.#ngram).join('');
      const names = this.#index.get(tri);
      if (!names) continue;
      let remaining = left.get(tri);
      if (!remaining) left.set(tri, (remaining = new Map(names)));
      for (const [entry, n] of remaining) {
        if (n > 0) {
          remaining.set(entry, n - 1);
          same.set(entry, (same.get(entry) ?? 0) + 1);
        }
      }
    }
    const result = new Map<string, number>();
    for (const [entry, s] of same) {
      const all = chars.length + entry.len - 2 * this.#ngram - s + 2;
      const sim = this.#warp === 1 ? s / all : (all ** this.#warp - (all - s) ** this.#warp) / all ** this.#warp;
      if (sim > this.#minSim) result.set(entry.name, sim);
    }
    return result;
  }

  /** The names tied for the highest similarity (empty when none is similar enough). */
  best(input: string): string[] {
    let max = -1;
    let names: string[] = [];
    for (const [name, sim] of this.similar(input)) {
      if (sim > max) {
        max = sim;
        names = [name];
      } else if (sim === max) {
        names.push(name);
      }
    }
    return names;
  }
}
