#!/usr/bin/env node
// Rebuild inventory check (docs/rebuild/inventory.md).
//
// The rebuild replaces every page, script, view, function, trigger, remote call and
// old URL of the PHP site. This script lists all of them from the repo and fails if
// any has no row in the inventory, or if a row names something that no longer exists.
//
//   node bin/rebuild-inventory-check.mjs              check (exit 1 on any gap)
//   node bin/rebuild-inventory-check.mjs --skeleton   print rows for everything
//                                                     missing, grouped by section, with
//                                                     the facts this script can measure
//
// A row is a markdown table line whose first cell is the id in backticks:
//   | `werewolf/index.php` | ... |
// Ids: a file path (a * in it matches any characters except /, ** also matches /),
// view:Name, function:Name, trigger:Name, rpc:name, url:/path-pattern.
// Plain Node, no packages, so CI can run it on the runner's own Node.

import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INVENTORY = join(ROOT, 'docs/rebuild/inventory.md');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// ---------------------------------------------------------------- what must be covered

// Every tracked file in the folders the rebuild replaces.
function trackedFiles() {
  const out = execFileSync('git', ['ls-files', '-z', '--', 'werewolf', 'bin', 'php'], { cwd: ROOT });
  return out.toString('utf8').split('\0').filter(Boolean);
}

// Views, functions, procedures and triggers in the schema dumps.
function dbObjects() {
  const ids = [];
  const sql = read('sql/werewolf_schema.sql') + '\n' + read('sql/werewolf_routines.sql');
  for (const m of sql.matchAll(/\bVIEW `([A-Za-z0-9_]+)` AS/g)) ids.push(`view:${m[1]}`);
  for (const m of sql.matchAll(/\b(FUNCTION|PROCEDURE) `([A-Za-z0-9_]+)`\s*\(/g)) ids.push(`${m[1].toLowerCase()}:${m[2]}`);
  for (const m of sql.matchAll(/\bTRIGGER `?([A-Za-z0-9_]+)`?\s/g)) ids.push(`trigger:${m[1]}`);
  return [...new Set(ids)];
}

// The remote-call functions: the keys of the permission map in remote_call.php.
function rpcFunctions() {
  const src = read('werewolf/php/remote_call.php');
  const start = src.indexOf('$rules = array(');
  const end = src.indexOf('\n    );', start);
  if (start < 0 || end < 0) throw new Error('remote_call.php: permission map ($rules = array(...)) not found');
  return [...src.slice(start, end).matchAll(/^\s*'([A-Za-z0-9_]+)'\s*=>/gm)].map((m) => `rpc:${m[1]}`);
}

// Old URLs Apache answers specially: rewrite rules, redirects and aliases.
// A .htaccess in werewolf/<dir>/ sees paths relative to /<dir>/.
function oldUrls(files) {
  const ids = [];
  const sources = files.filter((f) => f.endsWith('.htaccess') || (f.startsWith('php/') && f.endsWith('.conf')));
  for (const f of sources) {
    const prefix = f.startsWith('werewolf/') ? '/' + dirname(f).replace(/^werewolf\/?/, '').replace(/(.)$/, '$1/') : '';
    for (const line of read(f).split('\n')) {
      const t = line.trim();
      let m;
      if ((m = t.match(/^RewriteRule\s+\^?(\S+?)\$?\s/))) ids.push(`url:${prefix}${m[1]}`);
      else if ((m = t.match(/^(?:Redirect|RedirectMatch)\s+\d+\s+\^?(\S+?)\$?\s/))) ids.push(`url:${m[1]}`);
      else if ((m = t.match(/^Alias\s+(\S+)\s/))) ids.push(`url:${m[1]}`);
    }
  }
  return [...new Set(ids.map((id) => id.replace('url://', 'url:/')))];
}

// ---------------------------------------------------------------- the inventory

function globToRegex(glob) {
  const re = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\0').replace(/\*/g, '[^/]*').replace(/\0/g, '.*');
  return new RegExp(`^${re}$`);
}

function inventoryRows() {
  if (!existsSync(INVENTORY)) return [];
  const rows = [];
  read('docs/rebuild/inventory.md').split('\n').forEach((line, i) => {
    const m = line.match(/^\|\s*`([^`]+)`\s*\|/);
    if (m) rows.push({ id: m[1], line: i + 1, cells: line.split(/(?<!\\)\|/).length - 2 });
  });
  return rows;
}

// ---------------------------------------------------------------- skeleton facts

function section(id) {
  if (/^(view|function|procedure|trigger):/.test(id)) return 'Database objects';
  if (id.startsWith('rpc:')) return 'Remote calls (php/remote_call.php)';
  if (id.startsWith('url:')) return 'Old URLs (rewrites, redirects, aliases)';
  if (id.startsWith('bin/')) return 'Scripts and jobs (bin/)';
  if (id.startsWith('php/')) return 'Web server config (php/)';
  if (id.startsWith('werewolf/api/')) return 'Mobile API (werewolf/api/)';
  if (id.startsWith('werewolf/php/')) return 'Shared PHP libraries (werewolf/php/)';
  if (/^werewolf\/(assets|images|templates|tools|src)\//.test(id) || /\.(png|gif|jpg|ico|css|map|dtd)$/.test(id)) return 'Static assets and vendored code';
  if (/^werewolf\/automod\/rulesets\//.test(id)) return 'Static assets and vendored code';
  return 'Pages (werewolf/)';
}

// Facts measured from a source file; the rest of the row is written by hand.
function facts(file) {
  let src;
  try { src = read(file); } catch { return ''; }
  const lines = src.split('\n').length;
  const sql = (src.match(/\b(select\s[\s\S]{0,200}?\bfrom\b|insert\s+into|update\s+`?\w+`?\s+set|delete\s+from|replace\s+into|call\s+\w+\s*\()/gi) || []).length;
  const notes = [];
  if (/accesscontrol\.php|require_login|auth_user\(|\$uid\b/.test(src)) notes.push('login');
  if (/BGG::|bgg\.php|boardgamegeek|geekdo/i.test(src)) notes.push('BGG');
  if (/send_geekmail|geekmail/i.test(src)) notes.push('GeekMail');
  if (/href=[^>]*\?[^>]*(delete|remove|confirm|action|approve|cancel|replace|token|code)=/i.test(src)) notes.push('acting GET link?');
  if (/fopen|file_put_contents|unlink\(|move_uploaded_file/.test(src)) notes.push('files');
  return `${lines} lines, ~${sql} SQL${notes.length ? '; ' + notes.join(', ') : ''}`;
}

// ---------------------------------------------------------------- main

const files = trackedFiles();
const required = [...files, ...dbObjects(), ...rpcFunctions(), ...oldUrls(files)];
const rows = inventoryRows();
const exact = new Set(rows.filter((r) => !r.id.includes('*')).map((r) => r.id));
const globs = rows.filter((r) => r.id.includes('*')).map((r) => ({ ...r, re: globToRegex(r.id) }));

const covered = (id) => exact.has(id) || globs.some((g) => g.re.test(id));
const missing = required.filter((id) => !covered(id));

const requiredSet = new Set(required);
const stale = rows.filter((r) => r.id.includes('*')
  ? !required.some((id) => globToRegex(r.id).test(id))
  : !requiredSet.has(r.id));

// Every row has the 7 columns of the header; a stray | in a cell breaks the table.
const COLUMNS = 7;
const badColumns = rows.filter((r) => r.cells !== COLUMNS)
  .map((r) => `${r.id} (line ${r.line}: ${r.cells} columns, want ${COLUMNS}; write | as \\| or reword)`);

const seen = new Map();
const dupes = [];
for (const r of rows) {
  if (seen.has(r.id)) dupes.push(`${r.id} (lines ${seen.get(r.id)} and ${r.line})`);
  else seen.set(r.id, r.line);
}

if (process.argv.includes('--skeleton')) {
  const bySection = new Map();
  for (const id of missing) {
    const s = section(id);
    if (!bySection.has(s)) bySection.set(s, []);
    bySection.get(s).push(id);
  }
  for (const [s, ids] of bySection) {
    console.log(`\n## ${s}\n`);
    console.log('| Id | Measured | What it does | Permissions | Side effects | New home | Status |');
    console.log('|---|---|---|---|---|---|---|');
    for (const id of ids.sort()) {
      const measured = /^(werewolf|bin|php)\//.test(id) ? facts(id) : '';
      console.log(`| \`${id}\` | ${measured} |  |  |  |  | todo |`);
    }
  }
  process.exit(0);
}

let ok = true;
const report = (title, list) => {
  if (!list.length) return;
  ok = false;
  console.error(`\n${title} (${list.length}):`);
  for (const x of list) console.error(`  ${typeof x === 'string' ? x : `${x.id} (line ${x.line})`}`);
};
report('Not in docs/rebuild/inventory.md (add a row; --skeleton prints them)', missing);
report('Rows for things that no longer exist (remove or fix the row)', stale);
report('Ids listed twice', dupes);
report('Rows with the wrong number of columns', badColumns);

if (!ok) process.exit(1);
console.log(`Inventory complete: ${required.length} items covered by ${rows.length} rows.`);
