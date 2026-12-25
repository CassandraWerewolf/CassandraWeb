// Avatars in the database (sql/procedures/avatars/ and the login procedures):
// storing a file name, the daily job's list, the sweep's names, and the
// avatar carried by the login answer. Test data: users 994-996 (fixtures.sql).
import { describe, expect, it } from 'vitest';
import { resolveSession } from '../../src/auth/login.ts';
import { AUTH_COOKIE, newToken, selectorBytes, validatorHash } from '../../src/auth/tokens.ts';
import { avatarStore } from '../../src/avatars/refresh.ts';
import { callProc, ProcRefusal } from '../../src/db/callProc.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const RECENT = 994;

describe.runIf(withFixtures)('avatar_set', () => {
  it('refuses a name that is not ours, or another user’s', async () => {
    for (const bad of ['Denise.jpg', '994-1.png', '995-1.webp', '../994-1.webp', '994-1.webp.tmp', '994-.webp', '']) {
      await expect(callProc('player', 'avatar_set', [RECENT, bad]), bad).rejects.toEqual(new ProcRefusal('avatar_set', 'bad_file'));
    }
    expect(await rootQuery('SELECT avatar FROM Bio WHERE user_id = ?', [RECENT])).toEqual([{ avatar: '994-5001.webp' }]);
  });

  it('stores and clears, making the Bio row when there is none', async () => {
    const store = avatarStore('jobs', 995);
    expect(await store('995-7.webp')).toBe(true);
    expect(await rootQuery('SELECT avatar FROM Bio WHERE user_id = 995')).toEqual([{ avatar: '995-7.webp' }]);
    expect(await store(null)).toBe(true);
    expect(await rootQuery('SELECT avatar FROM Bio WHERE user_id = 995')).toEqual([{ avatar: null }]);
    expect(await avatarStore('jobs', 995)('994-7.webp')).toBe(false);
  });

  it('is refused to guests', async () => {
    await expect(callProc('guest', 'avatar_set', [RECENT, null])).rejects.toThrow();
  });
});

describe.runIf(withFixtures)('the daily job’s lists', () => {
  it('avatar_refresh_list: logged in within 90 days or in a running game; not blocked, not Cassandra', async () => {
    const rows = await callProc('jobs', 'avatar_refresh_list', []);
    const ids = rows.map((r) => (r as { id: number }).id);
    expect(ids).toContain(RECENT);
    expect(ids).toContain(985); // a player in game 524, In Progress
    expect(ids).not.toContain(995); // logged in 100 days ago
    expect(ids).not.toContain(996); // blocked
    expect(ids).not.toContain(306); // Cassandra
    expect(rows.find((r) => (r as { id: number }).id === RECENT)).toEqual({ id: RECENT, name: 'AvatarRecent', avatar: '994-5001.webp' });
  });

  it('avatar_names: every name Bio holds', async () => {
    const names = (await callProc('jobs', 'avatar_names', [])).map((r) => (r as { avatar: string }).avatar);
    expect(names).toEqual(expect.arrayContaining(['994-5001.webp', '972-1001.webp']));
    expect(names).not.toContain(null);
  });

  it('only the jobs account runs them', async () => {
    await expect(callProc('player', 'avatar_refresh_list', [])).rejects.toThrow();
    await expect(callProc('admin', 'avatar_names', [])).rejects.toThrow();
  });
});

describe.runIf(withFixtures)('the login carries the avatar', () => {
  it('auth_user_by_id and auth_token_user return Bio.avatar', async () => {
    expect(await callProc('guest', 'auth_user_by_id', [RECENT])).toMatchObject([{ id: RECENT, avatar: '994-5001.webp' }]);
    expect(await callProc('guest', 'auth_user_by_id', [995])).toMatchObject([{ id: 995, avatar: null }]);
  });

  it('a login cookie resolves to the user with their avatar', async () => {
    const token = newToken();
    await rootQuery(
      'INSERT INTO Remember_tokens (user_id, selector, validator_hash, persistent, expires) VALUES (?, ?, ?, 0, NOW() + INTERVAL 1 DAY)',
      [RECENT, selectorBytes(token), validatorHash(token)],
    );
    const session = await resolveSession({ [AUTH_COOKIE]: `${token.selector}.${token.validator}` }, null);
    expect(session.user).toEqual({ id: RECENT, name: 'AvatarRecent', level: 3, avatar: '994-5001.webp', password_breached: false });
  });
});
