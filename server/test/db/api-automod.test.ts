// Automod templates (step 4) through the real HTTP app, real logins and the
// real procedures, on the test data (fixtures.sql: users 3000-3003,
// templates 3000-3003, games 3000-3001). The tests run in order: later ones
// see the earlier ones' changes.
import type { RowDataPacket } from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AmRole, AmTemplate, AmTemplateDocument, AmTemplateList } from 'cassy-shared/api';
import { newRole, templateProblems } from 'cassy-shared/automod';
import { buildApp } from '../../src/api/app.ts';
import { STARTER_RULESET } from '../../src/automod/texts.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { owner: 3000, other: 3001, staff: 3002, admin: 3003 } as const;
const NAMES: Record<number, string> = { [U.owner]: 'AmOwner', [U.other]: 'AmOther', [U.staff]: 'AmStaff', [U.admin]: 'AmAdmin' };
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };
const FIXTURE_TEMPLATES = [3000, 3001, 3002, 3003];
/** Fixture templates the clean-up keeps: these, 3004 (the engine's, test/db/automod-engine.test.ts) and 3005-3006 (api-automod-games.test.ts). */
const KEEP_TEMPLATES = [...FIXTURE_TEMPLATES, 3004, 3005, 3006];

const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
});
const cookies: Record<number, string> = {};

/**
 * Logs a fixture user in.
 *
 * @param id - the user
 * @returns their login cookie
 */
async function login(id: number): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[id], password: PW, remember: false } });
  expect(res.statusCode, `${NAMES[id]}: ${res.body}`).toBe(200);
  const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  return `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
}

type Method = 'GET' | 'PUT' | 'POST' | 'DELETE';
/**
 * An API call as a user.
 *
 * @param who - the user, or null: logged out
 * @param method - the HTTP method
 * @param url - the path after /api
 * @param payload - the JSON body, if any
 * @returns the answer
 */
function call(who: number | null, method: Method, url: string, payload?: unknown) {
  return app.inject({
    method,
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), ...(who === null ? {} : { cookie: cookies[who] }) },
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
}

/**
 * An API call that must answer 200.
 *
 * @param who - the user
 * @param method - the HTTP method
 * @param url - the path after /api
 * @param payload - the JSON body, if any
 * @returns the answer's JSON
 */
async function ok<T = { id: number }>(who: number, method: Method, url: string, payload?: unknown): Promise<T> {
  const res = await call(who, method, url, payload);
  expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(200);
  return res.json() as T;
}

/**
 * An API call that must be refused.
 *
 * @param who - the user, or null: logged out
 * @param method - the HTTP method
 * @param url - the path after /api
 * @param payload - the JSON body, or undefined
 * @param status - the status expected
 * @param error - the refusal code expected
 */
async function refused(who: number | null, method: Method, url: string, payload: unknown, status: number, error: string) {
  const res = await call(who, method, url, payload);
  expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(status);
  expect(res.json().error).toBe(error);
}

const get = (id: number, who: number = U.owner) => ok<AmTemplate>(who, 'GET', `/automod/templates/${id}`);

/**
 * A procedure's refusal code, called as root.
 *
 * @param sql - the CALL
 * @param params - its parameters
 * @returns the refusal code, or 'no error'
 */
async function procRefusal(sql: string, params: unknown[]): Promise<string> {
  try {
    await rootQuery(sql, params);
    return 'no error';
  } catch (err) {
    return (err as { sqlMessage?: string }).sqlMessage ?? String(err);
  }
}

const roleOnly = ({ id: _id, usedByGames: _used, ...r }: AmTemplate['roles'][number]): AmRole => r;

/**
 * A sound 5-player file.
 *
 * @returns the file's content
 */
function basicDoc(): AmTemplateDocument {
  return {
    format: 'cassandra-automod-template',
    version: 1,
    name: 'Am Imported',
    description: '<p>From a file.</p>',
    players: 5,
    playerSets: [5],
    roleReveal: true,
    randomN0: false,
    priest: 'none',
    randomTinker: false,
    randomWhiteHat: false,
    ruleset: 'Rules',
    roles: [
      { ...newRole('werewolf'), targets: 'alive', action: 'Kill' },
      { ...newRole('seer'), targets: 'alive', action: 'View', view: { hits: ['werewolf', 'wolf_cub'], show: { kind: 'named', role: 'werewolf' } } },
      newRole('villager'),
      newRole('villager'),
      { ...newRole('villager'), attribute: 'Tough', attributeHidden: true, revealAs: { kind: 'text', text: 'a sturdy soul' } },
    ],
  };
}

describe.runIf(withFixtures)('automod templates (step 4)', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 3000 AND 3003', [php.bcrypt_y.hash]);
    for (const id of Object.values(U)) cookies[id] = await login(id);
  });

  afterAll(async () => {
    const made = `SELECT id FROM AM_template WHERE owner_id BETWEEN 3000 AND 3003 AND id NOT IN (${KEEP_TEMPLATES.join(',')})`;
    await rootQuery(`DELETE l FROM AM_role_lists l JOIN AM_roles r ON r.id = l.am_role_id WHERE r.template_id IN (${made})`);
    await rootQuery(`DELETE FROM AM_roles WHERE template_id IN (${made})`);
    await rootQuery(`DELETE FROM AM_template WHERE id IN (SELECT id FROM (${made}) x)`);
    await rootQuery('DELETE FROM Remember_tokens WHERE user_id BETWEEN 3000 AND 3003');
    await app.close();
  });

  describe('reading', () => {
    it('needs a login', async () => {
      await refused(null, 'GET', '/automod/templates', undefined, 401, 'logged_out');
      await refused(null, 'GET', '/automod/templates/3000', undefined, 401, 'logged_out');
    });

    it('lists every template to anyone logged in', async () => {
      const list = await ok<AmTemplateList>(U.staff, 'GET', '/automod/templates');
      const mine = list.filter((t) => FIXTURE_TEMPLATES.includes(t.id));
      expect(mine).toEqual([
        { id: 3000, name: 'Am Basic', ownerId: 3000, ownerName: 'AmOwner', players: 5, mode: 'Edit', games: 0 },
        { id: 3001, name: 'Am Live', ownerId: 3000, ownerName: 'AmOwner', players: 5, mode: 'Active', games: 1 },
        { id: 3002, name: 'Am Trial', ownerId: 3001, ownerName: 'AmOther', players: 5, mode: 'Test', games: 1 },
        { id: 3003, name: 'Am Draft', ownerId: 3001, ownerName: 'AmOther', players: 5, mode: 'Edit', games: 0 },
      ]);
    });

    it('shows a template whole, roles by catalog key', async () => {
      const t = await get(3002, U.staff);
      expect(t).toMatchObject({ id: 3002, ownerName: 'AmOther', playerSets: [4, 1], roleReveal: false, randomN0: true, mode: 'Test' });
      expect(t.games).toEqual([{ id: 3001, number: null, title: 'Am done', threadId: 93001, status: 'Finished', winner: 'Good' }]);
      expect(t.roles.map((r) => [r.id, r.role, r.usedByGames])).toEqual([
        [3020, 'werewolf', true],
        [3021, 'seer', false],
        [3022, 'villager', false],
        [3023, 'villager', false],
        [3024, 'villager', false],
      ]);
      expect(t.roles[1]).toMatchObject({
        n0Knows: ['mason'],
        n0View: { kind: 'random', exclude: ['seer'] },
        view: { hits: ['werewolf'], show: { kind: 'role' } },
        revealAs: { kind: 'both' },
        set: 2,
      });
    });

    it('says what you may do', async () => {
      expect((await get(3000, U.owner)).can).toEqual({ edit: true, copyRoles: true, delete: true, modes: [], start: false });
      expect((await get(3000, U.other)).can).toEqual({ edit: false, copyRoles: false, delete: false, modes: [], start: false });
      expect((await get(3000, U.admin)).can).toEqual({ edit: true, copyRoles: false, delete: true, modes: ['Test'], start: false });
      expect((await get(3003, U.admin)).can.modes).toEqual([]);
      expect((await get(3001, U.owner)).can).toEqual({ edit: false, copyRoles: false, delete: false, modes: ['Test'], start: true });
      expect((await get(3002, U.other)).can).toEqual({ edit: false, copyRoles: false, delete: false, modes: ['Active', 'Edit'], start: true });
      expect((await get(3002, U.owner)).can.start).toBe(false);
    });

    it('answers 404 for a template that isn\'t there', async () => {
      await refused(U.owner, 'GET', '/automod/templates/999999', undefined, 404, 'am_template_not_found');
    });
  });

  describe('changing', () => {
    it('the owner or an admin, in Edit mode only', async () => {
      await ok(U.owner, 'PUT', '/automod/templates/3000/info', { name: 'Am Basic Five' });
      await ok(U.admin, 'PUT', '/automod/templates/3000/info', { description: '<p>Five <script>x</script>players.</p>' });
      await refused(U.other, 'PUT', '/automod/templates/3000/info', { name: 'Mine' }, 403, 'am_not_owner');
      await refused(U.staff, 'PUT', '/automod/templates/3000/info', { name: 'Mine' }, 403, 'am_not_owner');
      await refused(U.owner, 'PUT', '/automod/templates/3001/info', { name: 'Live' }, 409, 'am_not_in_edit');
      await refused(U.owner, 'PUT', '/automod/templates/3001/ruleset', { ruleset: 'x' }, 409, 'am_not_in_edit');
      await refused(U.owner, 'POST', '/automod/templates/3001/roles', newRole('villager'), 409, 'am_not_in_edit');
      await refused(U.owner, 'DELETE', '/automod/templates/3001/roles/3012', undefined, 409, 'am_not_in_edit');
      await refused(U.owner, 'DELETE', '/automod/templates/3001', undefined, 409, 'am_not_in_edit');
      const t = await get(3000);
      expect(t.name).toBe('Am Basic Five');
      expect(t.description).toMatch(/^Five .*players\.$/);
      expect(t.description).not.toContain('<script');
    });

    it('checks values: the shape in Node, again in SQL', async () => {
      await refused(U.owner, 'PUT', '/automod/templates/3000/info', { players: 51 }, 400, 'bad_request');
      await refused(U.owner, 'PUT', '/automod/templates/3000/info', { playerSets: [] }, 400, 'bad_request');
      await refused(U.owner, 'POST', '/automod/templates/3000/roles', { ...newRole('villager'), role: 'mayor' }, 400, 'bad_request');
      const row = (over: object) =>
        JSON.stringify({
          roleId: 4, side: 'Good', gameAction: 'none', actionDesc: null, groupName: null, n0ViewKind: 'none', viewHitsAll: false,
          viewShow: null, viewShowRoleId: null, viewShowText: null, revealKind: 'role', revealText: null, attribute: null,
          aHidden: false, parity: false, promotionParity: 'no', requireRole: 1, n0Knows: [], n0ViewExclude: [], viewHits: [], promotion: [],
          ...over,
        });
      const save = (data: string) => procRefusal('CALL am_role_save(3000, 3000, NULL, ?)', [data]);
      expect(await save(row({ roleId: 1 }))).toBe('bad_automod_value');
      expect(await save(row({ side: 'Neutral' }))).toBe('bad_automod_value');
      expect(await save(row({ groupName: 'Dead chat' }))).toBe('bad_automod_value');
      expect(await save(row({ viewShow: 'named' }))).toBe('bad_automod_value');
      expect(await save(row({ viewShow: 'role' }))).toBe('bad_automod_value');
      expect(await save(row({ viewHits: [2] }))).toBe('bad_automod_value');
      expect(await save(row({ n0ViewExclude: [2] }))).toBe('bad_automod_value');
      expect(await save(row({ promotion: [1] }))).toBe('bad_automod_value');
      expect(await save(row({ revealKind: 'text' }))).toBe('bad_automod_value');
      expect(await save(row({ parity: 1 }))).toBe('bad_automod_value');
      expect(await save('{"roleId": 4}')).toBe('bad_automod_value');
      expect(await procRefusal('CALL am_template_set_info(3000, 3000, ?)', ['{"playerSets": [5, "1"]}'])).toBe('bad_automod_value');
      expect(await procRefusal('CALL am_template_set_info(3000, 3000, ?)', ['{"priest": "lynch"}'])).toBe('bad_automod_value');
      expect((await rootQuery<{ n: number }>('SELECT COUNT(*) AS n FROM AM_roles WHERE template_id = 3000'))[0]!.n).toBe(5);
    });

    it('makes a template, yours, in Edit mode', async () => {
      const { id } = await ok(U.other, 'POST', '/automod/templates', { name: '  Am New  ', players: 7 });
      const t = await get(id, U.other);
      expect(t).toMatchObject({ name: 'Am New', ownerId: U.other, mode: 'Edit', players: 7, playerSets: [0], roleReveal: true, randomN0: true, priest: 'none', ruleset: STARTER_RULESET, roles: [] });
      await refused(U.other, 'POST', '/automod/templates', { players: 7 }, 400, 'bad_request');
      await ok(U.other, 'PUT', `/automod/templates/${id}/info`, { playerSets: [6, 1], priest: 'daykill', randomTinker: true });
      expect(await get(id, U.other)).toMatchObject({ playerSets: [6, 1], priest: 'daykill', randomTinker: true, randomWhiteHat: false });
      await ok(U.other, 'PUT', `/automod/templates/${id}/ruleset`, { ruleset: '[b]New[/b] rules, {{dusk}} at {{dawn}}' });
      expect((await get(id, U.other)).ruleset).toBe('[b]New[/b] rules, {{dusk}} at {{dawn}}');
      await ok(U.other, 'DELETE', `/automod/templates/${id}`);
      await refused(U.other, 'GET', `/automod/templates/${id}`, undefined, 404, 'am_template_not_found');
    });

    it('adds, replaces, copies and deletes roles', async () => {
      const added = await ok(U.owner, 'POST', '/automod/templates/3000/roles', {
        ...newRole('bodyguard'),
        targets: 'alive',
        action: 'Guard',
        n0Knows: ['seer', 'mason'],
        promoteOnDeathOf: ['seer'],
        keepParityOnPromotion: true,
        revealAs: { kind: 'side' },
      });
      let t = await get(3000);
      expect(roleOnly(t.roles.find((r) => r.id === added.id)!)).toEqual({
        ...newRole('bodyguard'),
        targets: 'alive',
        action: 'Guard',
        n0Knows: ['seer', 'mason'],
        promoteOnDeathOf: ['seer'],
        keepParityOnPromotion: true,
        revealAs: { kind: 'side' },
      });
      const replaced: AmRole = { ...newRole('martyr'), targets: 'alive', action: 'Protect', view: { hits: 'all', show: { kind: 'text', text: 'a friend' } } };
      expect(await ok(U.admin, 'PUT', `/automod/templates/3000/roles/${added.id}`, replaced)).toEqual({ id: added.id });
      t = await get(3000);
      expect(roleOnly(t.roles.find((r) => r.id === added.id)!)).toEqual(replaced);
      expect((await rootQuery<{ n: number }>('SELECT COUNT(*) AS n FROM AM_role_lists WHERE am_role_id = ?', [added.id]))[0]!.n).toBe(0);

      await refused(U.admin, 'POST', `/automod/templates/3000/roles/${added.id}/copy`, undefined, 403, 'am_copy_owner_only');
      await refused(U.owner, 'PUT', '/automod/templates/3000/roles/3010', replaced, 404, 'am_role_not_found');
      const copy = await ok(U.owner, 'POST', '/automod/templates/3000/roles/3001/copy');
      t = await get(3000);
      expect(roleOnly(t.roles.find((r) => r.id === copy.id)!)).toEqual(roleOnly(t.roles.find((r) => r.id === 3001)!));

      await ok(U.owner, 'DELETE', `/automod/templates/3000/roles/${copy.id}`);
      await ok(U.owner, 'DELETE', `/automod/templates/3000/roles/${added.id}`);
      expect((await get(3000)).roles.map((r) => r.id)).toEqual([3000, 3001, 3002, 3003, 3004]);
      await refused(U.owner, 'DELETE', '/automod/templates/3000/roles/3010', undefined, 404, 'am_role_not_found');
    });
  });

  describe('modes', () => {
    it('Edit → Test by an admin, once the template is ready; never straight to Active', async () => {
      await refused(U.owner, 'PUT', '/automod/templates/3000/mode', { mode: 'Test' }, 403, 'am_test_needs_admin');
      await refused(U.admin, 'PUT', '/automod/templates/3000/mode', { mode: 'Active' }, 409, 'am_bad_mode_move');
      await refused(U.admin, 'PUT', '/automod/templates/3003/mode', { mode: 'Test' }, 409, 'am_template_not_ready');
      await refused(U.staff, 'PUT', '/automod/templates/3000/mode', { mode: 'Test' }, 403, 'am_not_owner');
      await ok(U.admin, 'PUT', '/automod/templates/3000/mode', { mode: 'Test' });
      await ok(U.owner, 'PUT', '/automod/templates/3000/mode', { mode: 'Active' });
      await ok(U.owner, 'PUT', '/automod/templates/3000/mode', { mode: 'Active' });
      await ok(U.owner, 'PUT', '/automod/templates/3000/mode', { mode: 'Edit' });
      expect((await get(3000)).mode).toBe('Edit');
    });

    it('back to Edit only while no game from it is unfinished', async () => {
      await refused(U.owner, 'PUT', '/automod/templates/3001/mode', { mode: 'Edit' }, 409, 'am_games_running');
      await ok(U.other, 'PUT', '/automod/templates/3002/mode', { mode: 'Edit' });
    });

    it('a role or template a game used stays', async () => {
      await refused(U.other, 'DELETE', '/automod/templates/3002/roles/3020', undefined, 409, 'role_in_use');
      await refused(U.other, 'DELETE', '/automod/templates/3002', undefined, 409, 'am_template_in_use');
      await ok(U.admin, 'PUT', '/automod/templates/3002/mode', { mode: 'Test' });
    });
  });

  describe('copies and files', () => {
    it('anyone copies any template: theirs, in Edit, "(copy)"', async () => {
      const { id } = await ok(U.staff, 'POST', '/automod/templates/3001/copy');
      const [from, copy] = [await get(3001, U.staff), await get(id, U.staff)];
      expect(copy).toMatchObject({ name: 'Am Live (copy)', ownerId: U.staff, mode: 'Edit', ruleset: from.ruleset, players: 5, playerSets: [5] });
      expect(copy.roles.map(roleOnly)).toEqual(from.roles.map(roleOnly));
      expect(copy.roles.every((r) => !r.usedByGames)).toBe(true);
      expect(copy.games).toEqual([]);
    });

    it('export, then import: the same template', async () => {
      const res = await call(U.other, 'GET', '/automod/templates/3002/export');
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-disposition']).toBe('attachment; filename="automod-template-3002.json"');
      const doc = res.json() as AmTemplateDocument;
      expect(doc).toMatchObject({ format: 'cassandra-automod-template', version: 1, name: 'Am Trial', playerSets: [4, 1] });
      expect(doc.roles).toHaveLength(5);
      const { id } = await ok(U.owner, 'POST', '/automod/templates/import', doc);
      const back = await get(id);
      expect(back).toMatchObject({ name: 'Am Trial', ownerId: U.owner, mode: 'Edit', roleReveal: false, randomN0: true });
      expect(back.roles.map(roleOnly)).toEqual(doc.roles);
    });

    it('imports a file made elsewhere, and refuses one that isn\'t a template file', async () => {
      const doc = basicDoc();
      const { id } = await ok(U.other, 'POST', '/automod/templates/import', doc);
      const t = await get(id, U.other);
      expect(t.roles.map(roleOnly)).toEqual(doc.roles);
      expect(t.description).toBe('From a file.');
      await refused(U.other, 'POST', '/automod/templates/import', { ...doc, format: 'cassandra-physics' }, 400, 'bad_request');
      await refused(U.other, 'POST', '/automod/templates/import', { ...doc, roles: [{ ...doc.roles[0], role: 'mayor' }] }, 400, 'bad_request');
      expect(await procRefusal('CALL am_template_import(3000, ?)', [JSON.stringify({ ...doc, version: 2 })])).toBe('bad_automod_value');
    });
  });

  describe('the rule set load (step 5)', () => {
    const load = async (id: number, text: string, replace = 0) =>
      (await rootQuery<RowDataPacket[]>('CALL am_ruleset_load(?, ?, ?)', [id, text, replace]))[0]![0]!.result as string;

    it('fills an empty rule set, keeps one already there unless told to replace it', async () => {
      const before = await rootQuery<RowDataPacket[]>('CALL am_rulesets_state()');
      expect(before[0]!.filter((r) => FIXTURE_TEMPLATES.includes(Number(r.id))).map((r) => [Number(r.id), Number(r.has_ruleset)])).toEqual([
        [3000, 1],
        [3001, 1],
        [3002, 1],
        [3003, 0],
      ]);
      expect(await load(3003, 'Draft rules, café')).toBe('loaded');
      expect(await load(3003, 'Other rules')).toBe('kept');
      expect((await get(3003)).ruleset).toBe('Draft rules, café');
      expect(await load(3003, 'Other rules', 1)).toBe('loaded');
      expect((await get(3003)).ruleset).toBe('Other rules');
      expect(await load(999999, 'Rules')).toBe('no_template');
      expect(await procRefusal('CALL am_ruleset_load(3003, ?, 1)', [' \n '])).toBe('bad_automod_value');
    });
  });

  describe('readiness: the SQL and the editor agree', () => {
    const doc = basicDoc();
    const roles = doc.roles;
    const cases: [string, AmTemplateDocument][] = [
      ['no_players', { ...doc, players: 0, playerSets: [0] }],
      ['sets_total', { ...doc, players: 6 }],
      ['set_short', { ...doc, playerSets: [4, 1] }],
      ['no_ruleset', { ...doc, ruleset: ' \n ' }],
      ['unknown_placeholder', { ...doc, ruleset: 'Dusk is {{ Dusk }}, dawn is {{dawns}}.' }],
      ['no_parity', { ...doc, roles: [{ ...roles[0]!, parity: false }, ...roles.slice(1)] }],
      ['set_missing', { ...doc, roles: [...roles, { ...newRole('villager'), set: 2 }] }],
      ['kill_group', { ...doc, roles: [{ ...roles[0]!, group: null }, ...roles.slice(1)] }],
      ['view_missing', { ...doc, roles: [roles[0]!, { ...roles[1]!, view: null }, ...roles.slice(2)] }],
      ['action_targets', { ...doc, roles: [roles[0]!, { ...roles[1]!, targets: 'none' }, ...roles.slice(2)] }],
      ['n0_random', { ...doc, roles: [roles[0]!, { ...roles[1]!, n0View: { kind: 'random', exclude: [] } }, ...roles.slice(2)] }],
      ['n0_choice', { ...doc, randomN0: true, roles: [roles[0]!, { ...roles[1]!, n0View: { kind: 'user_choice' } }, ...roles.slice(2)] }],
      ['n0_view', { ...doc, roles: [...roles.slice(0, 4), { ...roles[4]!, n0View: { kind: 'user_choice' } }] }],
      ['brutal_hidden', { ...doc, roles: [...roles.slice(0, 4), { ...roles[4]!, attribute: 'Brutal' }] }],
      ['ready', doc],
    ];

    it.each(cases)('%s', async (code, d) => {
      const ts = templateProblems(d).filter((p) => p.level === 'block').map((p) => p.code);
      expect(ts).toEqual(code === 'ready' ? [] : [code]);
      const { id } = await ok(U.owner, 'POST', '/automod/templates/import', d);
      const [row] = await rootQuery<{ problem: string | null }>('SELECT am_template_problem(?) AS problem', [id]);
      expect(row!.problem ?? 'ready').toBe(code);
      if (code === 'ready') await ok(U.admin, 'PUT', `/automod/templates/${id}/mode`, { mode: 'Test' });
      else await refused(U.admin, 'PUT', `/automod/templates/${id}/mode`, { mode: 'Test' }, 409, 'am_template_not_ready');
    });
  });
});
