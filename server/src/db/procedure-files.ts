// Reads and checks the routine files in sql/procedures/, following the rules in
// docs/dev/database.md. Touches no database.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, sep } from 'node:path';

/** The login accounts a file's Access line may name; `none` means no account. */
export const ACCOUNTS = ['guest', 'player', 'staff', 'admin', 'jobs', 'live'] as const;
/** An account a routine's Access line may name. */
export type Account = (typeof ACCOUNTS)[number];
/** A routine's kind. */
export type RoutineKind = 'PROCEDURE' | 'FUNCTION';

/** Every routine runs as this account (`SQL SECURITY DEFINER`). */
export const OWNER = 'cassy_owner@localhost';

/** One checked routine file, ready to deploy. */
export interface RoutineFile {
  /** Path inside the procedures folder, with `/` separators: `games/games_signups.sql`. */
  path: string;
  name: string;
  kind: RoutineKind;
  /** Accounts that get EXECUTE; empty for `Access: none`. */
  access: Account[];
  /** The CREATE statement exactly as it is sent to the database. */
  statement: string;
  /** SHA-256 of `statement`. */
  sha256: Buffer;
}

/** The checked files of a folder, and every problem found. */
export interface LoadResult {
  files: RoutineFile[];
  /** `path: problem`, one per problem; any problem means nothing may be deployed. */
  errors: string[];
}

/** Reads every `.sql` file under `dir` (sorted by path) and checks each one and the set. */
export function loadRoutineFiles(dir: string): LoadResult {
  const paths = readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((p) => p.endsWith('.sql'))
    .map((p) => p.split(sep).join('/'))
    .sort();
  const files: RoutineFile[] = [];
  const errors: string[] = [];
  for (const path of paths) {
    const result = parseRoutineFile(path, readFileSync(join(dir, path), 'utf8'));
    if ('errors' in result) errors.push(...result.errors.map((e) => `${path}: ${e}`));
    else files.push(result.file);
  }
  const seen = new Map<string, string>();
  for (const f of files) {
    const key = f.name.toLowerCase(); // MariaDB routine names ignore case
    const other = seen.get(key);
    if (other) errors.push(`${f.path}: routine ${f.name} is also defined in ${other}`);
    else seen.set(key, f.path);
  }
  return { files, errors };
}

const HEAD =
  /^CREATE\s+OR\s+REPLACE\s+DEFINER\s*=\s*`?cassy_owner`?@`?localhost`?\s+(PROCEDURE|FUNCTION)\s+`?([A-Za-z0-9_]+)`?\s*\(/i;

/** Lines every routine file's header must have, besides `Access:` (docs/dev/database.md). */
const HEADER_LINES = ['Called by', 'Parameters', 'Returns', 'Errors'] as const;

/** Checks one file's text; `path` is only used for the file-name rule. */
export function parseRoutineFile(path: string, text: string): { file: RoutineFile } | { errors: string[] } {
  const errors: string[] = [];
  if (text.charCodeAt(0) === 0xfeff) errors.push('starts with a byte-order mark; save it as plain UTF-8');

  // Header: the comment and blank lines above the statement.
  const lines = text.replace(/^\uFEFF/, '').split('\n');
  let first = 0;
  while (first < lines.length && /^\s*(--.*)?$/.test(lines[first] ?? '')) first++;
  const header = lines.slice(0, first);
  const statement = lines.slice(first).join('\n').trimEnd().replace(/;$/, '').trimEnd();
  if (statement === '') return { errors: [...errors, 'no CREATE statement after the header'] };

  // Access line.
  const accessLines = header.filter((l) => /^--\s*Access:/i.test(l));
  let access: Account[] = [];
  if (accessLines.length !== 1) {
    errors.push(accessLines.length === 0 ? 'the header has no "-- Access:" line' : 'the header has more than one "-- Access:" line');
  } else {
    const names = (accessLines[0] ?? '').replace(/^--\s*Access:/i, '').split(',').map((s) => s.trim().toLowerCase());
    if (names.length === 1 && names[0] === 'none') access = [];
    else {
      for (const n of names) {
        if (n === 'none') errors.push('Access: "none" must stand alone');
        else if (!(ACCOUNTS as readonly string[]).includes(n)) errors.push(`Access: unknown account "${n}" (use ${ACCOUNTS.join(', ')} or none)`);
        else if (access.includes(n as Account)) errors.push(`Access: "${n}" is listed twice`);
        else access.push(n as Account);
      }
    }
  }

  // The statement's first line: CREATE OR REPLACE, owner, kind, name.
  const head = HEAD.exec(statement);
  let kind: RoutineKind = 'PROCEDURE';
  let name = '';
  if (!head) {
    errors.push('must start with CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE|FUNCTION `name`(');
  } else {
    kind = (head[1] ?? '').toUpperCase() as RoutineKind;
    name = head[2] ?? '';
    const expected = basename(path, '.sql');
    if (name !== expected) errors.push(`defines ${name}, but the file is named ${expected}.sql`);
    // The header's summary line names the routine (docs/dev/documentation.md).
    const summary = header.find((l) => /^--\s*\S/.test(l)) ?? '';
    if (!summary.toLowerCase().startsWith(`-- ${name.toLowerCase()}:`)) errors.push(`the header must start with "-- ${name}: <what it does>"`);
  }
  for (const label of HEADER_LINES) {
    if (!header.some((l) => new RegExp(`^--\\s*${label}:`, 'i').test(l))) errors.push(`the header has no "-- ${label}:" line`);
  }

  // Rules checked on the code only (comments and quoted text blanked out).
  if (statement.includes('/*!')) errors.push('executable comments (/*! … */) are not allowed');
  const code = maskCommentsAndStrings(statement);
  if (/^\s*DELIMITER\b/im.test(code)) errors.push('DELIMITER is not allowed: the file holds one statement, sent as it is');
  if (!/\bSQL\s+SECURITY\s+DEFINER\b/i.test(code)) errors.push('missing SQL SECURITY DEFINER');
  // The COMMENT characteristic, before the body: the header's summary, for DBeaver and information_schema.
  const body = /\b(BEGIN|RETURN)\b/i.exec(code);
  const comment = /\bCOMMENT\s+'/i.exec(body ? code.slice(0, body.index) : code);
  const commentText = comment ? /^COMMENT\s+'((?:[^'\\]|'')+)'/i.exec(statement.slice(comment.index)) : null;
  if (!commentText) {
    errors.push("missing COMMENT '<summary>' (before BEGIN, with SQL SECURITY DEFINER)");
  } else if (name !== '') {
    // The COMMENT repeats the summary paragraph, its first letter may be a capital.
    const summary = headerSummary(header, name);
    const said = (commentText[1] ?? '').replaceAll("''", "'");
    if (said !== summary && said !== summary.charAt(0).toUpperCase() + summary.slice(1)) {
      errors.push(`the COMMENT must repeat the header's summary: '${summary.replaceAll("'", "''")}'`);
    }
  }
  const dynamic = /\b(PREPARE|EXECUTE|DEALLOCATE)\b/i.exec(code);
  if (dynamic) errors.push(`dynamic SQL is not allowed (${dynamic[1]?.toUpperCase()})`);
  for (const m of code.matchAll(/\bCREATE\b/gi)) {
    if (m.index !== 0 && !/^CREATE\s+TEMPORARY\s+TABLE\b/i.test(code.slice(m.index))) {
      errors.push('only one routine per file (a second CREATE that isn\'t CREATE TEMPORARY TABLE)');
      break;
    }
  }

  if (errors.length > 0) return { errors };
  return {
    file: { path, name, kind, access, statement, sha256: createHash('sha256').update(statement, 'utf8').digest() },
  };
}

/**
 * The header's summary paragraph without the routine's name: the lines from
 * `-- name:` to the first empty `--` line, joined with single spaces.
 *
 * @param header - the file's header lines
 * @param name - the routine's name
 * @returns the summary text
 */
export function headerSummary(header: string[], name: string): string {
  const start = header.findIndex((l) => /^--\s*\S/.test(l));
  const words: string[] = [];
  for (const line of header.slice(start < 0 ? header.length : start)) {
    if (!/^--\s*\S/.test(line)) break;
    words.push(line.replace(/^--\s*/, '').trim());
  }
  return words.join(' ').slice(name.length + 1).trim();
}

/**
 * The SQL text with comments, quoted strings and quoted names replaced by
 * spaces (line breaks kept), so a keyword check doesn't trip over words in
 * them. Follows MariaDB's lexer: `-- ` needs a space after it, `#` comments,
 * block comments, and '…', "…" and `…` with doubled or backslash escapes.
 */
export function maskCommentsAndStrings(sql: string): string {
  const out = sql.split('');
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === '-' && next === '-' && (i + 2 >= sql.length || /\s/.test(sql[i + 2] ?? ''))) {
      const end = sql.indexOf('\n', i);
      const stop = end < 0 ? sql.length : end;
      blank(i, stop);
      i = stop;
    } else if (c === '#') {
      const end = sql.indexOf('\n', i);
      const stop = end < 0 ? sql.length : end;
      blank(i, stop);
      i = stop;
    } else if (c === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2);
      const stop = end < 0 ? sql.length : end + 2;
      blank(i, stop);
      i = stop;
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === '\\' && c !== '`') j += 2;
        else if (sql[j] === c && sql[j + 1] === c) j += 2;
        else if (sql[j] === c) break;
        else j++;
      }
      blank(i + 1, Math.min(j, sql.length));
      i = j + 1;
    } else {
      i++;
    }
  }
  return out.join('');
}
