// The server additions for the mobile app (phase 8): the chat list's preview
// of each room's newest message, read as the viewer (read windows, hidden
// messages, aliases), and the game card's own-line flag. Test data: game 4000, users 4001-4004, rooms
// 400001-400004 (fixtures.sql).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ChatRoom, MyGame } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { ann: 4001, bea: 4002, mod: 4003, cal: 4004 } as const;
const NAMES: Record<number, string> = { 4001: 'Mb Ann', 4002: 'Mb Bea', 4003: 'Mb Mod', 4004: 'Mb Cal' };
const ROOM = { window: 400001, hidden: 400002, alias: 400003, empty: 400004 } as const;
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const app = buildApp({ logLevel: 'silent', trustProxy: false }, { live: null });
const cookies: Record<number, string> = {};
afterAll(() => app.close());

/**
 * Logs a fixture user in.
 *
 * @param id - the user
 * @returns their login cookie
 */
async function login(id: number): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[id], password: PW, remember: false } });
  expect(res.statusCode, `login ${NAMES[id]}`).toBe(200);
  const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  return `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
}

/**
 * A user's chat list, by room id (this file's rooms only).
 *
 * @param who - the user
 * @returns their rooms of game 4000, by id
 */
async function rooms(who: number): Promise<Record<number, ChatRoom>> {
  const res = await app.inject({ method: 'GET', url: '/api/chat/rooms', headers: { cookie: cookies[who]! } });
  expect(res.statusCode).toBe(200);
  const list = (res.json() as ChatRoom[]).filter((r) => r.gameId === 4000);
  return Object.fromEntries(list.map((r) => [r.roomId, r]));
}

describe.runIf(withFixtures)('the chat list previews each room as the viewer reads it', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 4001 AND 4004', [php.bcrypt_y.hash]);
    for (const id of Object.values(U)) cookies[id] = await login(id);
  });

  afterAll(async () => {
    await rootQuery('DELETE FROM Remember_tokens WHERE user_id BETWEEN 4001 AND 4004');
  });

  it('read windows: a closed place previews the last message before it closed', async () => {
    const ann = (await rooms(U.ann))[ROOM.window]!;
    expect(ann.lastMessage).toMatchObject({ id: 400102, message: 'after it closed', authorName: 'Mb Ann', sender: 'me' });
    expect(ann.lastMessage!.avatar).toBe('/avatars/4001-7001.webp');
    const bea = (await rooms(U.bea))[ROOM.window]!;
    expect(bea.lastMessageId).toBe(400101);
    expect(bea.lastMessage).toMatchObject({ id: 400101, message: 'before it closed', authorName: 'Mb Ann', sender: 'player' });
  });

  it('hidden messages: no text or author for players; the moderator, an editor, still reads it', async () => {
    const bea = (await rooms(U.bea))[ROOM.hidden]!;
    expect(bea.lastMessage).toMatchObject({ id: 400202, hidden: true, message: null, authorName: null, avatar: null });
    const mod = (await rooms(U.mod))[ROOM.hidden]!;
    expect(mod.lastMessage).toMatchObject({ id: 400202, hidden: true, message: 'secret words', authorName: 'Mb Ann' });
  });

  it('aliases: the alias, never a picture; a thread reply is not the preview', async () => {
    const bea = (await rooms(U.bea))[ROOM.alias]!;
    expect(bea.lastMessage).toMatchObject({ id: 400301, message: 'under the moon', authorName: 'Moonlit', avatar: null });
    expect(JSON.stringify(bea.lastMessage)).not.toContain('Mb Ann');
    expect(JSON.stringify(bea.lastMessage)).not.toContain('4001');
  });

  it('an empty room has no preview; one room on its own has the same preview', async () => {
    expect((await rooms(U.ann))[ROOM.empty]!.lastMessage).toBeNull();
    const res = await app.inject({ method: 'GET', url: `/api/chat/rooms/${ROOM.alias}`, headers: { cookie: cookies[U.bea]! } });
    expect((res.json() as { room: ChatRoom }).room.lastMessage).toMatchObject({ id: 400301, authorName: 'Moonlit', avatar: null });
  });
});

describe.runIf(withFixtures)('the game card marks your own tally line', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 4001 AND 4004', [php.bcrypt_y.hash]);
    for (const id of [U.ann, U.bea, U.cal]) cookies[id] = await login(id);
  });

  afterAll(async () => {
    await rootQuery('DELETE FROM Remember_tokens WHERE user_id BETWEEN 4001 AND 4004');
  });

  /**
   * The lines of game 4000's card for a player, as name and flag.
   *
   * @param who - the player
   * @returns each line's name and whether it is marked as theirs
   */
  async function lines(who: number): Promise<{ name: string; mine: boolean }[]> {
    const res = await app.inject({ method: 'GET', url: '/api/games/mine', headers: { cookie: cookies[who]! } });
    expect(res.statusCode).toBe(200);
    const game = (res.json() as MyGame[]).find((g) => g.id === 4000)!;
    return game.tally!.lines.map((l) => ({ name: l.name, mine: l.mine }));
  }

  it('only your own line, on your own card', async () => {
    expect(await lines(U.bea)).toEqual([{ name: 'Mb Bea', mine: true }, { name: 'Mb Ann', mine: false }]);
    expect(await lines(U.ann)).toEqual([{ name: 'Mb Bea', mine: false }, { name: 'Mb Ann', mine: true }]);
    expect((await lines(U.cal)).some((l) => l.mine)).toBe(false);
  });
});
