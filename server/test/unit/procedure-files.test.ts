// The file rules of the procedure deploy step (src/db/procedure-files.ts).
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadRoutineFiles, maskCommentsAndStrings, parseRoutineFile } from '../../src/db/procedure-files.ts';

const PROCEDURES = resolve(import.meta.dirname, '../../../sql/procedures');

/** A file that follows every rule; `extra` goes into the body, `access` into the header. */
function routine(name: string, opts: { kind?: string; access?: string | null; extra?: string; definer?: string; security?: string } = {}): string {
  const access = opts.access === null ? '' : `-- Access: ${opts.access ?? 'guest'}\n`;
  return `-- ${name}: a test routine.\n--\n${access}\nCREATE OR REPLACE DEFINER = ${opts.definer ?? '`cassy_owner`@`localhost`'} ${opts.kind ?? 'PROCEDURE'} \`${name}\`()\n  READS SQL DATA\n  SQL SECURITY ${opts.security ?? 'DEFINER'}\nBEGIN\n  ${opts.extra ?? ''}\n  SELECT 1;\nEND\n`;
}

function errorsOf(path: string, text: string): string[] {
  const r = parseRoutineFile(path, text);
  return 'errors' in r ? r.errors : [];
}

describe('the real procedure files', () => {
  it('all pass every rule', () => {
    const { files, errors } = loadRoutineFiles(PROCEDURES);
    expect(errors).toEqual([]);
    expect(files.length).toBeGreaterThan(0);
  });
});

describe('a good file', () => {
  it('is parsed: name, kind, accounts, statement without header or trailing semicolon', () => {
    const r = parseRoutineFile('g/t_a.sql', routine('t_a', { access: 'Guest, jobs' }) + ';\n');
    expect('file' in r).toBe(true);
    if (!('file' in r)) return;
    expect(r.file.name).toBe('t_a');
    expect(r.file.kind).toBe('PROCEDURE');
    expect(r.file.access).toEqual(['guest', 'jobs']);
    expect(r.file.statement.startsWith('CREATE OR REPLACE')).toBe(true);
    expect(r.file.statement.endsWith('END')).toBe(true);
    expect(r.file.sha256).toHaveLength(32);
  });

  it('Access: none means no account', () => {
    const r = parseRoutineFile('g/t_a.sql', routine('t_a', { access: 'none' }));
    expect('file' in r && r.file.access).toEqual([]);
  });

  it('header changes leave the checksum alone; body changes don\'t', () => {
    const sha = (t: string) => {
      const r = parseRoutineFile('g/t_a.sql', t);
      return 'file' in r ? r.file.sha256.toString('hex') : '';
    };
    const base = sha(routine('t_a'));
    expect(sha(routine('t_a', { access: 'guest, player' }))).toBe(base);
    expect(sha(routine('t_a', { extra: 'SELECT 2;' }))).not.toBe(base);
  });

  it('keywords inside comments, quoted text and quoted names are allowed', () => {
    const extra = "-- grants EXECUTE; PREPARE in a comment\n  /* EXECUTE here too */ SELECT 'EXECUTE it', `prepare` FROM t;\n  CREATE TEMPORARY TABLE tt (a int); DROP TEMPORARY TABLE tt;";
    expect(errorsOf('g/t_a.sql', routine('t_a', { extra }))).toEqual([]);
  });
});

describe('a bad file is refused', () => {
  const cases: [string, string, string][] = [
    ['no Access line', routine('t_a', { access: null }), 'no "-- Access:" line'],
    ['an unknown account', routine('t_a', { access: 'guest, moderator' }), 'unknown account "moderator"'],
    ['none with another account', routine('t_a', { access: 'none, guest' }), '"none" must stand alone'],
    ['an account twice', routine('t_a', { access: 'guest, guest' }), '"guest" is listed twice'],
    ['a name unlike the file', routine('t_b'), 'defines t_b, but the file is named t_a.sql'],
    ['DELIMITER', routine('t_a').replace('CREATE OR', 'DELIMITER //\nCREATE OR'), 'must start with CREATE OR REPLACE'],
    ['DELIMITER after the statement', routine('t_a') + 'DELIMITER ;\n', 'DELIMITER is not allowed'],
    ['dynamic SQL', routine('t_a', { extra: "PREPARE s FROM 'SELECT 1'; EXECUTE s;" }), 'dynamic SQL is not allowed (PREPARE)'],
    ['another definer', routine('t_a', { definer: '`root`@`localhost`' }), 'must start with CREATE OR REPLACE'],
    ['SQL SECURITY INVOKER', routine('t_a', { security: 'INVOKER' }), 'missing SQL SECURITY DEFINER'],
    ['a second CREATE', routine('t_a', { extra: 'CREATE TABLE x (a int);' }), 'only one routine per file'],
    ['an executable comment', routine('t_a', { extra: '/*!50000 SELECT 2; */' }), 'executable comments'],
    ['no statement', '-- Access: guest\n\n', 'no CREATE statement'],
    ['a byte-order mark', '\uFEFF' + routine('t_a'), 'byte-order mark'],
  ];
  it.each(cases)('%s', (_label, text, message) => {
    const errors = errorsOf('g/t_a.sql', text);
    expect(errors.join('\n')).toContain(message);
  });

  describe('across files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cassy-procs-'));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    it('the same routine name in two files', () => {
      mkdirSync(join(dir, 'g'));
      mkdirSync(join(dir, 'h'));
      writeFileSync(join(dir, 'g', 't_a.sql'), routine('t_a'));
      writeFileSync(join(dir, 'h', 't_a.sql'), routine('t_a', { kind: 'FUNCTION' }));
      const { errors } = loadRoutineFiles(dir);
      expect(errors).toEqual(['h/t_a.sql: routine t_a is also defined in g/t_a.sql']);
    });
  });
});

describe('maskCommentsAndStrings', () => {
  it('blanks comments, strings and quoted names, keeps code and line breaks', () => {
    const sql = "SELECT 'a''b', \"c\\\"d\", `e` -- f\n# g\n/* h */ x";
    const masked = maskCommentsAndStrings(sql);
    expect(masked).toHaveLength(sql.length);
    expect(masked.split('\n')).toHaveLength(3);
    expect(masked).not.toMatch(/[abcdefgh]/);
    expect(masked).toContain('SELECT');
    expect(masked.trimEnd().endsWith('x')).toBe(true);
  });

  it('a -- with no space after it is not a comment (MariaDB)', () => {
    expect(maskCommentsAndStrings('SELECT 1--1')).toBe('SELECT 1--1');
  });
});
