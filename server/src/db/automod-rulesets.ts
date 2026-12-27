// Loads the old rule set files into AM_template.ruleset, once, at rollout
// (docs/rebuild/automod-plan.md, section 4). Production's automod_rulesets
// volume holds the live copies; the repo's werewolf/automod/rulesets/ are
// seed copies.
//
//   npm run automod:rulesets -- --dir <folder>            load
//   npm run automod:rulesets -- --dir <folder> --check    say what it would do, change nothing
//   npm run automod:rulesets -- --dir <folder> --replace  also replace rule sets already there
//   npm run automod:rulesets -- --dir <folder> --review <file>
//                         write what the conversion changes (Markdown), no database
//
// Each file is converted as it is loaded (convertOldRuleset: the {{dusk}},
// {{dawn}}, {{tiebreaker}} placeholders, "day kill" for "lynch", BBCode for
// HTML; Todd, 2026-12-26). Todd reviewed the seed copies' changes in
// docs/rebuild/automod-ruleset-review.md: at rollout, --review on production's
// folder and a diff against that file shows anything edited since.
//
// Runs as the admin connection (CASSY_DB_*, as npm run db:procedures),
// through the procedures am_rulesets_state and am_ruleset_load. A template
// that already has a rule set keeps it unless --replace, so running it again
// is safe; an empty file is left out (listed as empty). Prints template ids
// and file names only, never rule set text or the password. Exit codes:
// 0 done, 1 the database refused, 2 bad setup.
//
// --dir is read from server/ (npm runs the script there): give a full path.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import mysql, { type RowDataPacket } from 'mysql2/promise';
import { adminConnectionOptions } from './admin-connection.ts';
import { convertOldRuleset, planLoad, rulesetFileTemplate, rulesetReview, rulesetText, ORPHAN_RULESETS } from '../automod/rulesets.ts';

const USAGE = 'usage: npm run automod:rulesets -- --dir <folder> [--check] [--replace] [--review <file>]';

/**
 * The first result set of a CALL.
 *
 * @param rows - what mysql2 returned for the CALL
 * @returns the rows of its first result set
 */
function firstSet(rows: unknown): RowDataPacket[] {
  return (Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows) as RowDataPacket[];
}

/**
 * The command: read the folder, plan the load, then (unless --check) load
 * each file into its template.
 *
 * @param argv - the command-line arguments after the script name
 * @returns the exit code: 0 done, 1 failed, 2 bad usage
 */
async function main(argv: string[]): Promise<number> {
  let dir: string | null = null;
  let check = false;
  let replace = false;
  let review: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir' && argv[i + 1]) dir = argv[++i]!;
    else if (a === '--check') check = true;
    else if (a === '--replace') replace = true;
    else if (a === '--review' && argv[i + 1]) review = argv[++i]!;
    else {
      console.error(USAGE);
      return 2;
    }
  }
  if (!dir) {
    console.error(USAGE);
    return 2;
  }
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    console.error(`can't read the folder ${dir}`);
    return 2;
  }
  if (review !== null) {
    const names = files.filter((n) => { const id = rulesetFileTemplate(n); return id !== null && !ORPHAN_RULESETS.includes(id); });
    names.sort((a, b) => rulesetFileTemplate(a)! - rulesetFileTemplate(b)!);
    writeFileSync(review, rulesetReview(names.map((name) => ({ name, text: rulesetText(readFileSync(join(dir, name))) }))));
    console.log(`--review: ${names.length} rule sets read, the changes written to ${review}; nothing loaded`);
    return 0;
  }

  const conn = await mysql.createConnection(adminConnectionOptions());
  try {
    const [state] = await conn.query('CALL am_rulesets_state()');
    const templates = firstSet(state).map((r) => ({ id: Number(r.id), hasRuleset: Number(r.has_ruleset) === 1 }));
    const plan = planLoad(files, templates);
    console.log(`${templates.length} templates; ${plan.load.size} files to load`);
    if (plan.skipped.length) console.log(`skipped (no template, Decision G): ${plan.skipped.join(', ')}`);
    if (plan.noTemplate.length) console.log(`files with no template: ${plan.noTemplate.join(', ')}`);
    if (plan.other.length) console.log(`other files, not loaded: ${plan.other.join(', ')}`);
    if (plan.noFile.length) console.log(`templates with no file and no rule set: ${plan.noFile.join(', ')}`);
    const empty = [...plan.load].filter(([, name]) => rulesetText(readFileSync(join(dir, name))).trim() === '').map(([id]) => id);
    if (check) {
      if (empty.length) console.log(`empty files, not loaded: ${empty.join(', ')}`);
      const kept = [...plan.load.keys()].filter((id) => templates.find((t) => t.id === id)?.hasRuleset);
      if (kept.length && !replace) console.log(`would keep (a rule set is there): ${kept.join(', ')}`);
      console.log('--check: nothing changed');
      return 0;
    }
    const results: Record<string, number[]> = {};
    for (const [id, name] of plan.load) {
      if (empty.includes(id)) {
        (results.empty ??= []).push(id);
        continue;
      }
      const [rows] = await conn.query('CALL am_ruleset_load(?, ?, ?)', [id, convertOldRuleset(rulesetText(readFileSync(join(dir, name)))), replace ? 1 : 0]);
      const result = String(firstSet(rows)[0]?.result);
      (results[result] ??= []).push(id);
    }
    for (const [result, ids] of Object.entries(results)) console.log(`${result}: ${ids.length} (${ids.join(', ')})`);
    return 0;
  } catch (error) {
    console.error(`the load stopped: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    await conn.end();
  }
}

process.exitCode = await main(process.argv.slice(2));
