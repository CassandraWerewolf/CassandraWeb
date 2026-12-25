// The admin pages (step 5.6) through the real HTTP app, real logins and the
// real procedures, on the test data (fixtures.sql: users 1120-1125). The
// lookup lists are compared with the old pages' own queries over the whole
// test database; level changes and nicknames use these users only, and are
// put back at the end.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdminGame, AdminUser, LevelChange, VoteNickname } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { callProc } from '../../src/db/callProc.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { admin: 1120, admin2: 1121, staff: 1122, player: 1123, target: 1124, blocked: 1125 } as const;
const NAMES: Record<number, string> = {
  [U.admin]: 'AdAdmin',
  [U.admin2]: 'AdAdminTwo',
  [U.staff]: 'AdStaff',
  [U.player]: 'AdPlayer',
  [U.target]: 'AdTarget',
  [U.blocked]: 'AdBlocked',
};
const LEVELS: Record<number, number> = { [U.admin]: 1, [U.admin2]: 1, [U.staff]: 2, [U.player]: 3, [U.target]: 3, [U.blocked]: 0 };
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
});
const cookies: Record<number, string> = {};

async function login(id: number): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[id], password: PW, remember: false } });
  expect(res.statusCode, `${NAMES[id]}: ${res.body}`).toBe(200);
  const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  return `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
}

function call(method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, who: number | null, payload?: object) {
  return app.inject({
    method,
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), ...(who === null ? {} : { cookie: cookies[who] }) },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function putBack(): Promise<void> {
  await rootQuery('DELETE FROM User_level_changes WHERE user_id BETWEEN 1120 AND 1125 OR changed_by BETWEEN 1120 AND 1125');
  await rootQuery('DELETE FROM Vote_nicknames WHERE user_id BETWEEN 1120 AND 1125');
  for (const [id, level] of Object.entries(LEVELS)) await rootQuery('UPDATE Users SET level = ? WHERE id = ?', [level, Number(id)]);
  await rootQuery('DELETE FROM Remember_tokens WHERE user_id BETWEEN 1120 AND 1125');
}

describe.runIf(withFixtures)('the 5.6 admin pages', () => {
  beforeAll(async () => {
    await putBack();
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1120 AND 1125', [php.bcrypt_y.hash]);
    for (const id of [U.admin, U.admin2, U.staff, U.player, U.target]) cookies[id] = await login(id);
  });

  afterAll(async () => {
    await putBack();
    await app.close();
  });

  describe('who may', () => {
    const urls: ['GET' | 'PUT' | 'POST' | 'DELETE', string, object?][] = [
      ['GET', '/admin/games'],
      ['GET', '/admin/users'],
      ['PUT', `/admin/users/${U.target}/level`, { level: 2 }],
      ['GET', '/admin/level-changes'],
      ['GET', '/admin/vote-nicknames'],
      ['POST', '/admin/vote-nicknames', { userId: U.target, nickname: 'adnope' }],
      ['DELETE', '/admin/vote-nicknames/999999'],
    ];

    it.each(urls)('%s %s: 401 logged out, 403 player and staff', async (method, url, payload) => {
      expect((await call(method, url, null, payload)).statusCode).toBe(401);
      expect((await call(method, url, U.player, payload)).statusCode).toBe(403);
      expect((await call(method, url, U.staff, payload)).statusCode).toBe(403);
    });

    it('nothing above changed anything', async () => {
      expect(await rootQuery('SELECT level FROM Users WHERE id = ?', [U.target])).toEqual([{ level: 3 }]);
      expect(await rootQuery('SELECT id FROM Vote_nicknames WHERE user_id BETWEEN 1120 AND 1125')).toEqual([]);
    });

    it('the procedure refuses a caller who is not an admin, even through the admin account', async () => {
      for (const who of [U.staff, U.player, U.blocked, 999_999]) {
        await expect(callProc('admin', 'admin_user_level_set', [who, U.target, 0])).rejects.toMatchObject({ code: 'not_allowed' });
      }
      expect(await rootQuery('SELECT level FROM Users WHERE id = ?', [U.target])).toEqual([{ level: 3 }]);
    });
  });

  describe('the lookup lists match the old pages', () => {
    it('games: every game by id (game_ids.php)', async () => {
      const res = await call('GET', '/admin/games', U.admin);
      expect(res.statusCode).toBe(200);
      const games = res.json() as AdminGame[];
      const old = await rootQuery<{ id: number; number: number | null; title: string; thread_id: number | null }>(
        'SELECT id, number, title, thread_id FROM Games ORDER BY id',
      );
      expect(games.map((g) => [g.id, g.number, g.title, g.threadId])).toEqual(old.map((g) => [g.id, g.number, g.title, g.thread_id]));
      expect(games.length).toBeGreaterThan(50);
    });

    it('all accounts by name (user_ids.php)', async () => {
      const users = (await call('GET', '/admin/users', U.admin)).json() as AdminUser[];
      const old = await rootQuery<{ id: number; name: string }>('SELECT id, name FROM Users ORDER BY name');
      expect(users.map((u) => [u.id, u.name])).toEqual(old.map((u) => [u.id, u.name]));
      expect((await call('GET', '/admin/users?level=all', U.admin)).json()).toEqual(users);
    });

    it('privileged is Admin and Staff by level; blocked has its own list (privileged_users.php listed all three)', async () => {
      const privileged = (await call('GET', '/admin/users?level=privileged', U.admin)).json() as AdminUser[];
      const blocked = (await call('GET', '/admin/users?level=blocked', U.admin)).json() as AdminUser[];
      const old = await rootQuery<{ id: number; name: string; level: number }>('SELECT id, name, level FROM Users WHERE level < 3 ORDER BY level, name');
      expect([...blocked, ...privileged].map((u) => [u.id, u.name, u.level])).toEqual(old.map((u) => [u.id, u.name, u.level]));
      expect(privileged.every((u) => u.level === 1 || u.level === 2)).toBe(true);
      expect(blocked.every((u) => u.level === 0)).toBe(true);
      expect(privileged.map((u) => u.id)).toEqual(expect.arrayContaining([U.admin, U.admin2, U.staff]));
      expect(blocked.map((u) => u.id)).toContain(U.blocked);
    });

    it('admin and staff list one level each', async () => {
      const admins = (await call('GET', '/admin/users?level=admin', U.admin)).json() as AdminUser[];
      const staff = (await call('GET', '/admin/users?level=staff', U.admin)).json() as AdminUser[];
      expect(admins.map((u) => u.id)).toEqual((await rootQuery<{ id: number }>('SELECT id FROM Users WHERE level = 1 ORDER BY name')).map((u) => u.id));
      expect(staff.map((u) => u.id)).toEqual((await rootQuery<{ id: number }>('SELECT id FROM Users WHERE level = 2 ORDER BY name')).map((u) => u.id));
    });

    it('the procedure refuses an unknown list', async () => {
      await expect(callProc('admin', 'admin_users_list', ['players'])).rejects.toMatchObject({ code: 'bad_filter' });
    });
  });

  describe('changing a level', () => {
    it('blocks a player: their next request is refused as blocked, and the change is recorded', async () => {
      expect((await call('GET', '/me/games', U.target)).statusCode).toBe(200);
      const res = await call('PUT', `/admin/users/${U.target}/level`, U.admin, { level: 0 });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toEqual({ from: 3, to: 0, changed: true });
      const after = await call('GET', '/me/games', U.target);
      expect(after.statusCode).toBe(401);
      expect(after.json().error).toBe('blocked');
      const rows = await rootQuery('SELECT user_id, changed_by, from_level, to_level FROM User_level_changes WHERE user_id = ?', [U.target]);
      expect(rows).toEqual([{ user_id: U.target, changed_by: U.admin, from_level: 3, to_level: 0 }]);
    });

    it('that request ended the login; once unblocked, they log in again', async () => {
      expect(await rootQuery('SELECT id FROM Remember_tokens WHERE user_id = ?', [U.target])).toEqual([]);
      const refused = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: 'AdTarget', password: PW, remember: false } });
      expect(refused.json().error).toBe('blocked');
      const res = await call('PUT', `/admin/users/${U.target}/level`, U.admin2, { level: 3 });
      expect(res.json()).toEqual({ from: 0, to: 3, changed: true });
      expect((await call('GET', '/me/games', U.target)).statusCode).toBe(401);
      cookies[U.target] = await login(U.target);
      expect((await call('GET', '/me/games', U.target)).statusCode).toBe(200);
    });

    it('the same level again changes and records nothing', async () => {
      const res = await call('PUT', `/admin/users/${U.target}/level`, U.admin, { level: 3 });
      expect(res.json()).toEqual({ from: 3, to: 3, changed: false });
      expect(await rootQuery('SELECT id FROM User_level_changes WHERE user_id = ?', [U.target])).toHaveLength(2);
    });

    it('makes staff, then an admin, who may then use the admin pages', async () => {
      expect((await call('GET', '/admin/games', U.target)).statusCode).toBe(403);
      expect((await call('PUT', `/admin/users/${U.target}/level`, U.admin, { level: 2 })).json()).toMatchObject({ to: 2 });
      expect((await call('GET', '/admin/games', U.target)).statusCode).toBe(403);
      expect((await call('PUT', `/admin/users/${U.target}/level`, U.admin, { level: 1 })).json()).toMatchObject({ to: 1 });
      expect((await call('GET', '/admin/games', U.target)).statusCode).toBe(200);
      expect((await call('PUT', `/admin/users/${U.target}/level`, U.admin, { level: 3 })).json()).toMatchObject({ from: 1, to: 3 });
      expect((await call('GET', '/admin/games', U.target)).statusCode).toBe(403);
    });

    it('an admin may demote another admin, but never change their own level', async () => {
      const own = await call('PUT', `/admin/users/${U.admin}/level`, U.admin, { level: 3 });
      expect(own.statusCode).toBe(403);
      expect(own.json()).toEqual({ error: 'own_level', message: "You can't change your own level." });
      const other = await call('PUT', `/admin/users/${U.admin2}/level`, U.admin, { level: 2 });
      expect(other.json()).toEqual({ from: 1, to: 2, changed: true });
      expect((await call('GET', '/admin/games', U.admin2)).statusCode).toBe(403);
      await rootQuery('UPDATE Users SET level = 1 WHERE id = ?', [U.admin2]);
      expect(await rootQuery('SELECT level FROM Users WHERE id = ?', [U.admin])).toEqual([{ level: 1 }]);
    });

    it('an unknown account: 404; a level outside 0-3: refused by the procedure too', async () => {
      const res = await call('PUT', '/admin/users/999999/level', U.admin, { level: 2 });
      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('account_not_found');
      for (const level of [-1, 4, null]) {
        await expect(callProc('admin', 'admin_user_level_set', [U.admin, U.target, level])).rejects.toMatchObject({ code: 'bad_level' });
      }
    });

    it('lists the changes newest first, for everyone or one account', async () => {
      const all = (await call('GET', '/admin/level-changes', U.admin)).json() as LevelChange[];
      const mine = all.filter((c) => c.user.id >= 1120 && c.user.id <= 1125);
      expect(mine.map((c) => [c.user.name, c.from, c.to])).toEqual([
        ['AdAdminTwo', 1, 2],
        ['AdTarget', 1, 3],
        ['AdTarget', 2, 1],
        ['AdTarget', 3, 2],
        ['AdTarget', 0, 3],
        ['AdTarget', 3, 0],
      ]);
      expect(mine[0]!.changedBy).toEqual({ id: U.admin, name: 'AdAdmin' });
      expect(mine[0]!.at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
      const one = (await call('GET', `/admin/level-changes?user=${U.target}&limit=2`, U.admin)).json() as LevelChange[];
      expect(one.map((c) => [c.from, c.to])).toEqual([[1, 3], [2, 1]]);
    });

    it('the database refuses a change record for yourself or for no change', async () => {
      await expect(rootQuery('INSERT INTO User_level_changes (user_id, changed_by, from_level, to_level) VALUES (?, ?, 3, 0)', [U.admin, U.admin]))
        .rejects.toThrow(/chk_User_level_changes_not_self/);
      await expect(rootQuery('INSERT INTO User_level_changes (user_id, changed_by, from_level, to_level) VALUES (?, ?, 3, 3)', [U.target, U.admin]))
        .rejects.toThrow(/chk_User_level_changes_changed/);
    });
  });

  describe('vote nicknames', () => {
    let added = 0;

    it('adds one trimmed and in lower case; the vote scanner reads it', async () => {
      const res = await call('POST', '/admin/vote-nicknames', U.admin, { userId: U.target, nickname: ' \tAd Tgt  ' });
      expect(res.statusCode, res.body).toBe(200);
      const body = res.json() as { id: number; nickname: string };
      expect(body.nickname).toBe('ad tgt');
      added = body.id;
      const list = (await call('GET', '/admin/vote-nicknames', U.admin)).json() as VoteNickname[];
      expect(list.find((n) => n.id === added)).toEqual({ id: added, nickname: 'ad tgt', user: { id: U.target, name: 'AdTarget' } });
      const names = list.map((n) => n.nickname);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
      const scanner = await callProc<{ nickname: string; name: string }>('jobs', 'votes_nicknames');
      expect(scanner).toContainEqual({ nickname: 'ad tgt', name: 'AdTarget' });
    });

    it('a nickname belongs to one player only, whatever its case', async () => {
      for (const userId of [U.target, U.player]) {
        const res = await call('POST', '/admin/vote-nicknames', U.admin, { userId, nickname: 'AD TGT' });
        expect(res.statusCode).toBe(409);
        expect(res.json().error).toBe('nickname_taken');
      }
    });

    it('refuses an unknown account, a blank nickname and one over 50 characters', async () => {
      const unknown = await call('POST', '/admin/vote-nicknames', U.admin, { userId: 999_999, nickname: 'adghost' });
      expect(unknown.statusCode).toBe(404);
      expect(unknown.json().error).toBe('account_not_found');
      for (const nickname of ['   ', 'x'.repeat(51)]) {
        const res = await call('POST', '/admin/vote-nicknames', U.admin, { userId: U.target, nickname });
        expect(res.statusCode, nickname).toBe(400);
        expect(res.json().error).toBe('bad_nickname');
      }
      expect((await call('POST', '/admin/vote-nicknames', U.admin, { userId: U.target, nickname: 'y'.repeat(50) })).statusCode).toBe(200);
    });

    it('deletes one; a second delete finds nothing', async () => {
      const res = await call('DELETE', `/admin/vote-nicknames/${added}`, U.admin);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true });
      const again = await call('DELETE', `/admin/vote-nicknames/${added}`, U.admin);
      expect(again.statusCode).toBe(404);
      expect(again.json().error).toBe('nickname_not_found');
      const scanner = await callProc<{ nickname: string }>('jobs', 'votes_nicknames');
      expect(scanner.map((n) => n.nickname)).not.toContain('ad tgt');
    });
  });
});
