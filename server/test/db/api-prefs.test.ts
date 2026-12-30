// Saved choices and player notes (step 7.0) through the real HTTP app, real
// logins and the real procedures, on the test data (fixtures.sql: users
// 1140-1145, games 740-743). The rule that matters most: a note is read back
// only by its writer, never by another player, the game's moderator or an admin.
// Players, moderators and guests may each keep their own (perm_can_note).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameNote, PrefsAnswer } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { a: 1140, b: 1141, mod: 1142, admin: 1143, blocked: 1144, rep: 1145 } as const;
const NAMES: Record<number, string> = {
  [U.a]: 'PnA',
  [U.b]: 'PnB',
  [U.mod]: 'PnMod',
  [U.admin]: 'PnAdmin',
  [U.blocked]: 'PnBlocked',
  [U.rep]: 'PnRep',
};
const G = { running: 740, other: 741, signup: 742, doomed: 743 } as const;
const S = { a: 74001, b: 74002, otherA: 74101, signupB: 74201, doomedB: 74301 } as const;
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

const notesOf = async (who: number, game: number) => {
  const res = await call('GET', `/games/${game}/notes`, who);
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as GameNote[];
};

describe.runIf(withFixtures)('the 7.0 saved choices and notes', () => {
  beforeAll(async () => {
    await rootQuery('DELETE FROM User_prefs WHERE user_id BETWEEN 1140 AND 1145');
    await rootQuery('DELETE FROM Player_notes WHERE user_id BETWEEN 1140 AND 1145');
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1140 AND 1145', [php.bcrypt_y.hash]);
    for (const id of [U.a, U.b, U.mod, U.admin, U.rep]) cookies[id] = await login(id);
  });

  afterAll(async () => {
    await rootQuery('DELETE FROM Remember_tokens WHERE user_id BETWEEN 1140 AND 1145');
    await app.close();
  });

  describe('who may', () => {
    const urls: ['GET' | 'PUT', string, object?][] = [
      ['GET', '/me/prefs'],
      ['PUT', '/me/prefs', { version: 1 }],
      ['GET', `/games/${G.running}/notes`],
      ['PUT', `/games/${G.running}/notes/${S.b}`, { text: 'x' }],
    ];
    it.each(urls)('%s %s: 401 when logged out', async (method, url, payload) => {
      const res = await call(method, url, null, payload);
      expect(res.statusCode).toBe(401);
    });
    it.each(urls)('%s %s: 401 blocked for a blocked player', async (method, url, payload) => {
      const ok = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[U.blocked], password: PW, remember: false } });
      expect(ok.statusCode).not.toBe(200);
      const res = await call(method, url, null, payload);
      expect(res.statusCode).toBe(401);
    });
  });

  describe('saved choices', () => {
    it('none at first, then the saved document, cleaned', async () => {
      const first = await call('GET', '/me/prefs', U.a);
      expect(first.json()).toEqual({ prefs: null, updatedAt: null });

      const doc = {
        version: 1,
        tables: { hidden: { 'front.signupAll': ['players'] }, sortBy: { 'game.players': [{ key: 'name', order: 'asc' }] }, widths: { x: { a: 9 } } },
        footer: { hidden: ['stats'] },
        surprise: { anything: true },
      };
      const put = await call('PUT', '/me/prefs', U.a, doc);
      expect(put.statusCode, put.body).toBe(200);
      expect(Date.parse(put.json().updatedAt)).not.toBeNaN();

      const got = (await call('GET', '/me/prefs', U.a)).json() as PrefsAnswer;
      expect(got.prefs).toEqual({
        version: 1,
        tables: { hidden: { 'front.signupAll': ['players'] }, sortBy: { 'game.players': [{ key: 'name', order: 'asc' }] } },
        footer: { hidden: ['stats'] },
      });
      const [stored] = await rootQuery<{ prefs: string }>('SELECT prefs FROM User_prefs WHERE user_id = ?', [U.a]);
      expect(stored!.prefs).not.toContain('widths');
      expect(stored!.prefs).not.toContain('surprise');
    });

    it('each player has their own; a later save replaces the whole document', async () => {
      expect((await call('GET', '/me/prefs', U.b)).json().prefs).toBeNull();
      await call('PUT', '/me/prefs', U.a, { version: 1, footer: { hidden: [] } });
      expect(((await call('GET', '/me/prefs', U.a)).json() as PrefsAnswer).prefs).toEqual({ version: 1, footer: { hidden: [] } });
    });

    it('over 64 KB is refused and nothing changes', async () => {
      const keys = Array.from({ length: 200 }, (_, i) => `k${i}`.padEnd(100, 'x'));
      const hidden = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`t${i}`, keys]));
      const res = await call('PUT', '/me/prefs', U.a, { version: 1, tables: { hidden } });
      expect([400, 413]).toContain(res.statusCode);
      expect(((await call('GET', '/me/prefs', U.a)).json() as PrefsAnswer).prefs).toEqual({ version: 1, footer: { hidden: [] } });
    });

    it('prefs_set refuses what isn\'t a JSON object, even called directly', async () => {
      await expect(rootQuery('CALL prefs_set(?, ?)', [U.b, '[1,2]'])).rejects.toThrow(/bad_prefs/);
      await expect(rootQuery('CALL prefs_set(?, ?)', [U.b, 'nope'])).rejects.toThrow(/bad_prefs/);
    });
  });

  describe('notes', () => {
    it('a note is saved, trimmed, and read back by its writer only', async () => {
      const put = await call('PUT', `/games/${G.running}/notes/${S.b}`, U.a, { text: '  claims seer  ' });
      expect(put.statusCode, put.body).toBe(200);
      expect(put.json()).toEqual({ saved: true });

      const mine = await notesOf(U.a, G.running);
      expect(mine.map((n) => [n.seatId, n.note])).toEqual([[S.b, 'claims seer']]);
      for (const who of [U.b, U.mod, U.admin, U.rep]) expect(await notesOf(who, G.running), NAMES[who]).toEqual([]);
    });

    it('notes are per game: another game shows none', async () => {
      expect(await notesOf(U.a, G.other)).toEqual([]);
    });

    it('a seat of another game, or a missing game, is refused', async () => {
      const other = await call('PUT', `/games/${G.running}/notes/${S.otherA}`, U.a, { text: 'x' });
      expect(other.statusCode).toBe(404);
      expect(other.json().error).toBe('seat_not_found');
      const missing = await call('PUT', '/games/999999/notes/1', U.a, { text: 'x' });
      expect(missing.statusCode).toBe(404);
      expect(missing.json().error).toBe('game_not_found');
      expect((await call('GET', '/games/999999/notes', U.a)).statusCode).toBe(404);
    });

    it('over 1,000 characters is refused; exactly 1,000 is kept', async () => {
      const long = await call('PUT', `/games/${G.running}/notes/${S.a}`, U.a, { text: 'y'.repeat(1001) });
      expect(long.statusCode).toBe(400);
      expect(long.json().error).toBe('note_too_long');
      const ok = await call('PUT', `/games/${G.running}/notes/${S.a}`, U.a, { text: 'y'.repeat(1000) });
      expect(ok.statusCode).toBe(200);
    });

    it('a note is plain text, stored as typed', async () => {
      await call('PUT', `/games/${G.running}/notes/${S.a}`, U.a, { text: '<b>wolf?</b>' });
      expect((await notesOf(U.a, G.running)).find((n) => n.seatId === S.a)!.note).toBe('<b>wolf?</b>');
    });

    it('blank text removes the note', async () => {
      const res = await call('PUT', `/games/${G.running}/notes/${S.a}`, U.a, { text: '   ' });
      expect(res.json()).toEqual({ saved: false });
      expect((await notesOf(U.a, G.running)).map((n) => n.seatId)).toEqual([S.b]);
    });

    // Todd, 2026-12-25: notes are for a player in the game while it runs; read-only once
    // Finished; dead players keep them. 2026-12-29: its moderators and guests keep them
    // too. Each note is still read by its writer only.
    it('a moderator keeps their own notes, and nobody else reads them', async () => {
      const put = await call('PUT', `/games/${G.running}/notes/${S.a}`, U.mod, { text: 'claims doctor' });
      expect(put.statusCode, put.body).toBe(200);
      try {
        expect((await notesOf(U.mod, G.running)).map((n) => [n.seatId, n.note])).toEqual([[S.a, 'claims doctor']]);
        expect((await notesOf(U.a, G.running)).map((n) => n.note)).not.toContain('claims doctor');
        for (const who of [U.b, U.admin]) expect(await notesOf(who, G.running), NAMES[who]).toEqual([]);
      } finally {
        await call('PUT', `/games/${G.running}/notes/${S.a}`, U.mod, { text: '' });
      }
      expect(await notesOf(U.mod, G.running)).toEqual([]);
    });

    it('a guest keeps notes while on the guest list; taken off, they no longer see or write them', async () => {
      await rootQuery('INSERT INTO Guests (game_id, user_id) VALUES (?, ?)', [G.other, U.b]);
      try {
        const put = await call('PUT', `/games/${G.other}/notes/${S.otherA}`, U.b, { text: 'mentee seems town' });
        expect(put.statusCode, put.body).toBe(200);
        expect((await notesOf(U.b, G.other)).map((n) => n.note)).toEqual(['mentee seems town']);
        expect(await notesOf(U.a, G.other)).toEqual([]);
        await rootQuery('DELETE FROM Guests WHERE game_id = ? AND user_id = ?', [G.other, U.b]);
        expect(await notesOf(U.b, G.other)).toEqual([]);
        const after = await call('PUT', `/games/${G.other}/notes/${S.otherA}`, U.b, { text: 'x' });
        expect(after.statusCode).toBe(403);
        expect(after.json().error).toBe('cant_note');
      } finally {
        await rootQuery('DELETE FROM Guests WHERE game_id = ? AND user_id = ?', [G.other, U.b]);
        await rootQuery('DELETE FROM Player_notes WHERE user_id = ? AND seat_id = ?', [U.b, S.otherA]);
      }
    });

    it("an admin who doesn't moderate the game, and outsiders, are refused", async () => {
      const admin = await call('PUT', `/games/${G.running}/notes/${S.a}`, U.admin, { text: 'x' });
      expect(admin.statusCode).toBe(403);
      expect(admin.json().error).toBe('cant_note');
      const outsider = await call('PUT', `/games/${G.other}/notes/${S.otherA}`, U.b, { text: 'x' });
      expect(outsider.json().error).toBe('cant_note');
      expect(await rootQuery('SELECT 1 FROM Player_notes WHERE user_id IN (?, ?, ?)', [U.mod, U.admin, U.b])).toHaveLength(0);
    });

    it('not in a Sign-up game, even as its player', async () => {
      const res = await call('PUT', `/games/${G.signup}/notes/${S.signupB}`, U.b, { text: 'x' });
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe('not_in_progress');
    });

    it('a dead player still holds the seat and keeps writing', async () => {
      await rootQuery("UPDATE Seats SET death_phase = 'Night', death_day = 1 WHERE id = ?", [S.a]);
      try {
        const res = await call('PUT', `/games/${G.running}/notes/${S.b}`, U.a, { text: 'claims seer' });
        expect(res.statusCode, res.body).toBe(200);
      } finally {
        await rootQuery('UPDATE Seats SET death_phase = NULL, death_day = NULL WHERE id = ?', [S.a]);
      }
    });

    it('once the game is Finished the notes stay readable to their writer and can\'t change', async () => {
      await rootQuery("UPDATE Games SET status = 'Finished' WHERE id = ?", [G.running]);
      try {
        expect((await notesOf(U.a, G.running)).map((n) => n.note)).toContain('claims seer');
        const res = await call('PUT', `/games/${G.running}/notes/${S.b}`, U.a, { text: 'changed' });
        expect(res.statusCode).toBe(409);
        expect(res.json().error).toBe('not_in_progress');
        for (const who of [U.b, U.mod, U.admin]) expect(await notesOf(who, G.running), NAMES[who]).toEqual([]);
      } finally {
        await rootQuery("UPDATE Games SET status = 'In Progress' WHERE id = ?", [G.running]);
      }
    });

    it('a replaced player no longer sees or writes the notes they wrote', async () => {
      await rootQuery("INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number, started_at) VALUES (?, ?, ?, 2, 'Day', 1, NOW())", [S.a, G.running, U.rep]);
      try {
        expect(await notesOf(U.a, G.running)).toEqual([]);
        const res = await call('PUT', `/games/${G.running}/notes/${S.b}`, U.a, { text: 'x' });
        expect(res.json().error).toBe('cant_note');
        // The newcomer holds the seat now, but the old holder's notes stay theirs alone.
        expect(await notesOf(U.rep, G.running)).toEqual([]);
      } finally {
        await rootQuery('DELETE FROM Players WHERE seat_id = ? AND holder_number = 2', [S.a]);
      }
      expect((await notesOf(U.a, G.running)).map((n) => n.seatId)).toEqual([S.b]);
    });

    it('the note stays on the seat when someone replaces in', async () => {
      await rootQuery("INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number, started_at) VALUES (?, ?, ?, 2, 'Day', 1, NOW())", [S.b, G.running, U.rep]);
      try {
        expect((await notesOf(U.a, G.running)).map((n) => n.seatId)).toEqual([S.b]);
        expect(await notesOf(U.rep, G.running)).toEqual([]);
      } finally {
        await rootQuery('DELETE FROM Players WHERE seat_id = ? AND holder_number = 2', [S.b]);
      }
    });

    it('a seat that leaves sign-up takes its notes with it', async () => {
      // Nobody can write a note in a Sign-up game: put one in place directly.
      await rootQuery("INSERT INTO Player_notes (user_id, seat_id, note) VALUES (?, ?, 'quiet')", [U.a, S.signupB]);
      const leave = await call('DELETE', `/games/${G.signup}/signup`, U.b);
      expect(leave.statusCode, leave.body).toBe(200);
      const left = await rootQuery('SELECT 1 FROM Player_notes WHERE seat_id = ?', [S.signupB]);
      expect(left).toHaveLength(0);
    });

    it('deleting a game deletes the notes on its seats', async () => {
      await rootQuery("INSERT INTO Player_notes (user_id, seat_id, note) VALUES (?, ?, 'doomed')", [U.a, S.doomedB]);
      const del = await call('DELETE', `/games/${G.doomed}`, U.mod);
      expect(del.statusCode, del.body).toBe(200);
      expect(await rootQuery('SELECT 1 FROM Player_notes WHERE seat_id = ?', [S.doomedB])).toHaveLength(0);
    });
  });
});
