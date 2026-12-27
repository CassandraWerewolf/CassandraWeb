// A rule set's placeholders (moved from server/src/automod/texts.ts, 2026-12-26, so
// the template page's preview fills them exactly as a game's first post does).
// Todd, 2026-12-26: {{dusk}}, {{dawn}} and {{tiebreaker}}, in double braces, so they
// can't be taken for HTML, BBCode or BGG's r{…}r color shorthand. The old <lynch>,
// <night> and <tiebreaker> are converted once, when the old rule sets are loaded
// (convertOldRuleset in server/src/automod/rulesets.ts).

/** What a rule set's placeholders become in a game's first post. */
export interface RulesetValues {
  /** When the day ends: "4:00 PM BGG time", or "1 hour 30 minutes after dawn" in a Fast game. */
  dusk: string;
  /** When the night ends: "8:00 AM BGG time", or "45 minutes after dusk" in a Fast game. */
  dawn: string;
  /** "longest held vote" or "longest held last vote". */
  tiebreaker: string;
}

/** The placeholder names a rule set may use, each written {{name}}. */
export const RULESET_PLACEHOLDERS = ['dusk', 'dawn', 'tiebreaker'] as const;

/**
 * Any {{…}} in a rule set, capturing what's inside; callers trim it (spaces around the
 * name are allowed). No `\s*` around the capture: overlapping repeats made the match
 * slow (polynomial) on a long run of spaces after "{{" with no closing braces.
 */
const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;

/**
 * Whether a {{…}} name is one of the placeholders.
 *
 * @param name - the name inside the braces
 * @returns true for dusk, dawn or tiebreaker, in any case
 */
const known = (name: string): name is keyof RulesetValues => (RULESET_PLACEHOLDERS as readonly string[]).includes(name.toLowerCase());

/**
 * The rule set with its placeholders filled: {{dusk}}, {{dawn}} and
 * {{tiebreaker}}, each wherever it appears, in any case, spaces inside the
 * braces allowed. Any other {{…}} is left as typed (the template page lists
 * it as a problem: unknownPlaceholders).
 *
 * @param text - the template's rule set (BBCode)
 * @param v - the game's words for each placeholder
 * @returns the rule set as the thread shows it
 */
export function fillRuleset(text: string, v: RulesetValues): string {
  return text.replace(PLACEHOLDER, (whole, inside: string) => {
    const name = inside.trim();
    return known(name) ? v[name.toLowerCase() as keyof RulesetValues] : whole;
  });
}

/**
 * The {{…}} names in a rule set that aren't placeholders ({{dusks}},
 * {{night}}), each once, as typed. The database's am_template_problem
 * refuses the same ones (unknown_placeholder).
 *
 * @param text - the template's rule set (BBCode)
 * @returns the unknown names, in the order they first appear
 */
export function unknownPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]!.trim()).filter((n) => !known(n)))];
}
