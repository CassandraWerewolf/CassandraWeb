// The one-time load of the old rule set files into AM_template.ruleset
// (docs/rebuild/automod-plan.md, section 4): which file goes where, and its
// text. The command is server/src/db/automod-rulesets.ts.

/** Files that belong to no template (Decision G, 2026-12-25: not loaded). */
export const ORPHAN_RULESETS: readonly number[] = [33, 89, 151, 247];

/**
 * The template a file is for ("07_ruleset.txt" → 7).
 *
 * @param name - the file's name, without its folder
 * @returns the template id, or null for any other file
 */
export function rulesetFileTemplate(name: string): number | null {
  const m = /^(\d{1,9})_ruleset\.txt$/.exec(name);
  return m ? Number(m[1]) : null;
}

/**
 * A file's text: UTF-8 when it is (93 of the 95 seed files), else
 * Windows-1252 (files 50 and 110). Line ends become \n; a byte order mark
 * goes.
 *
 * @param bytes - the file's bytes
 * @returns its text
 */
export function rulesetText(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

/** What the rule set load will do with each file and template. */
export interface LoadPlan {
  /** Template id → file name, to load. */
  load: Map<number, string>;
  /** Files whose template isn't there (the orphans included). */
  noTemplate: string[];
  /** The orphans skipped on purpose. */
  skipped: string[];
  /** Templates with no file and no rule set yet. */
  noFile: number[];
  /** Files that aren't rule sets (template.txt). */
  other: string[];
}

/**
 * What to load: each file name in the folder against each template and whether it has a rule set.
 *
 * @param files - the file names in the folder
 * @param templates - every template, and whether it has a rule set already
 * @returns the plan: files to load, skipped, and problems to report
 */
export function planLoad(files: readonly string[], templates: readonly { id: number; hasRuleset: boolean }[]): LoadPlan {
  const ids = new Set(templates.map((t) => t.id));
  const plan: LoadPlan = { load: new Map(), noTemplate: [], skipped: [], noFile: [], other: [] };
  for (const name of [...files].sort()) {
    const id = rulesetFileTemplate(name);
    if (id === null) plan.other.push(name);
    else if (ORPHAN_RULESETS.includes(id)) plan.skipped.push(name);
    else if (!ids.has(id)) plan.noTemplate.push(name);
    else if (plan.load.has(id)) plan.other.push(name);
    else plan.load.set(id, name);
  }
  plan.noFile = templates.filter((t) => !t.hasRuleset && !plan.load.has(t.id)).map((t) => t.id);
  return plan;
}

// ---- Converting an old rule set (Todd, 2026-12-26) ----

/** An old placeholder, with a " BGG time" typed after it (the new values carry those words). */
const OLD_PLACEHOLDERS: readonly [RegExp, string][] = [
  [/<lynch>(?:[ \t]+BGG[ \t]+time)?/gi, '{{dusk}}'],
  [/<night>(?:[ \t]+BGG[ \t]+time)?/gi, '{{dawn}}'],
  [/<tiebreaker>/gi, '{{tiebreaker}}'],
];

/**
 * "lynch" naming the deadline, which players call dusk (Todd, 2026-12-26):
 * "Lynch time is <lynch> BGG time" → "Dusk is at {{dusk}}", "Lynch: <lynch>",
 * "Lynch Time=", "at lynch time", "lynch deadline" (and "Dusk time is <lynch>" →
 * "Dusk is at {{dusk}}"). Run before the placeholders.
 */
const DUSK_WORDS: readonly [RegExp, string][] = [
  [/\b(?:lynch|dusk) ?time is(?=[ \t]+<lynch>)/gi, 'dusk is at'],
  [/\blynch ?time\b/gi, 'dusk'],
  [/\blynch(?=[ \t]+deadline\b|:[ \t]*<lynch>)/gi, 'dusk'],
];

/**
 * Words in the case of the word they replace: all capitals, a capital first, or as given.
 *
 * @param typed - the text as typed
 * @param words - the new words, in lower case
 * @returns the new words in the typed case
 */
function sameCase(typed: string, words: string): string {
  if (typed.length > 1 && typed === typed.toUpperCase()) return words.toUpperCase();
  return typed[0] === typed[0]!.toUpperCase() ? words[0]!.toUpperCase() + words.slice(1) : words;
}

/** "lynch" in each of its forms in the old rule sets, and its day kill wording. */
const LYNCH = /\blynch(ed|es|ing|time)?\b/gi;
const DAY_KILL: Record<string, string> = { '': 'day kill', ed: 'day killed', es: 'day kills', ing: 'day killing', time: 'day kill time' };

/**
 * One "lynch" in its day kill wording, in the case it was typed: LYNCH →
 * DAY KILL, "Lynch Rules" → "Day Kill Rules" (a capital word follows), "Lynch
 * time" → "Day kill time", "lynched" → "day killed".
 *
 * @param word - the word as typed
 * @param suffix - its ending (ed, es, ing, time) or ''
 * @param after - the text that follows it
 * @returns the day kill wording
 */
function dayKill(word: string, suffix: string, after: string): string {
  const words = DAY_KILL[suffix.toLowerCase()]!;
  if (word.length > 1 && word === word.toUpperCase()) return words.toUpperCase();
  if (word[0] !== word[0]!.toUpperCase()) return words;
  if (/^[ \t]+[A-Z]/.test(after)) return words.replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return words[0]!.toUpperCase() + words.slice(1);
}

/**
 * An old rule set in today's form, once, as it is loaded (Todd, 2026-12-26):
 * - <lynch>, <night>, <tiebreaker> become {{dusk}}, {{dawn}}, {{tiebreaker}},
 *   and a " BGG time" typed right after one goes (the values say it);
 * - "lynch" naming the deadline becomes "dusk" ("Lynch time is <lynch>" →
 *   "Dusk is at {{dusk}}"); in every other form it becomes its day kill wording;
 * - HTML, which BGG shows as text, becomes BBCode: <b>, <u>, <i> become
 *   [b], [u], [i]; a <br> at a line's end goes (the line already ends) and any
 *   other <br> becomes a line break.
 * Works line by line, so the review (rulesetReview) shows each changed line.
 *
 * @param text - the old rule set (rulesetText)
 * @returns the converted rule set
 */
export function convertOldRuleset(text: string): string {
  let out = text
    .replace(/<br\s*\/?>(?=\n|$)/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<(\/?)([bui])>/gi, (_m, close: string, tag: string) => `[${close}${tag.toLowerCase()}]`);
  for (const [old, now] of DUSK_WORDS) out = out.replace(old, (typed) => sameCase(typed, now));
  for (const [old, now] of OLD_PLACEHOLDERS) out = out.replace(old, now);
  return out.replace(LYNCH, (word: string, suffix: string | undefined, at: number, all: string) => dayKill(word, suffix ?? '', all.slice(at + word.length)));
}

/**
 * The review of a conversion, as Markdown: for each file, each line that
 * changes, old (-) and new (+), in a diff block that editors color.
 *
 * @param files - each rule set file's name and text (rulesetText), in order
 * @returns the Markdown, with a count of changed files and lines first
 */
export function rulesetReview(files: readonly { name: string; text: string }[]): string {
  const sections: string[] = [];
  let lines = 0;
  for (const { name, text } of files) {
    const changed: string[] = [];
    text.split('\n').forEach((line, i) => {
      const now = convertOldRuleset(line);
      if (now === line) return;
      lines++;
      changed.push(`@@ line ${i + 1} @@`, `- ${line}`, ...now.split('\n').map((l) => `+ ${l}`));
    });
    if (changed.length) sections.push(`## ${name} (template ${rulesetFileTemplate(name)})\n\n\`\`\`diff\n${changed.join('\n')}\n\`\`\`\n`);
  }
  return (
    `# Old automod rule sets: what the conversion changes\n\n` +
    `${sections.length} of ${files.length} rule sets change, ${lines} lines in all. ` +
    `Each line shows the old text (-) and the new (+). Made by \`npm run automod:rulesets -- --dir <folder> --review <file>\`.\n\n` +
    sections.join('\n')
  );
}
