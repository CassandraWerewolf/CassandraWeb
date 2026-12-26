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
