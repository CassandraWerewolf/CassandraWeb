// Automod step 4: the editor's rules worked out in Node (what you may do),
// and the SQL's copy of the role catalogue.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGUE } from 'cassy-shared/automod';
import { templateCan } from '../../../src/automod/templates.ts';

const facts = { mode: 'Edit' as const, is_owner: false, is_admin: false, unfinished_games: 0, problem: null, games: 0 };

describe('templateCan', () => {
  it('a stranger may only start an Active template', () => {
    expect(templateCan(facts)).toEqual({ edit: false, copyRoles: false, delete: false, modes: [], start: false });
    expect(templateCan({ ...facts, mode: 'Test' }).start).toBe(false);
    expect(templateCan({ ...facts, mode: 'Active' })).toEqual({ edit: false, copyRoles: false, delete: false, modes: [], start: true });
  });

  it('the owner changes it in Edit mode, but only an admin moves it to Test', () => {
    const owner = { ...facts, is_owner: true };
    expect(templateCan(owner)).toEqual({ edit: true, copyRoles: true, delete: true, modes: [], start: false });
    expect(templateCan({ ...owner, games: 2 }).delete).toBe(false);
    expect(templateCan({ ...owner, mode: 'Test' })).toEqual({ edit: false, copyRoles: false, delete: false, modes: ['Active', 'Edit'], start: true });
    expect(templateCan({ ...owner, mode: 'Active', unfinished_games: 1 }).modes).toEqual(['Test']);
  });

  it('an admin may move a ready template to Test, never straight to Active; copying roles stays the owner\'s', () => {
    const admin = { ...facts, is_admin: true };
    expect(templateCan(admin)).toEqual({ edit: true, copyRoles: false, delete: true, modes: ['Test'], start: false });
    expect(templateCan({ ...admin, problem: 'sets_total' }).modes).toEqual([]);
    expect(templateCan({ ...admin, mode: 'Test' }).start).toBe(true);
  });
});

describe('the SQL catalogue (am_catalogue_role)', () => {
  it('lists the same 18 role ids as the shared catalogue', () => {
    const sql = readFileSync(resolve(import.meta.dirname, '../../../../sql/procedures/automod/am_catalogue_role.sql'), 'utf8');
    const ids = /IN \(([\d, ]+)\)/.exec(sql)![1]!.split(',').map((s) => Number(s.trim()));
    expect(ids).toEqual(CATALOGUE.map((r) => r.roleId));
  });
});
