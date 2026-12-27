// Writing to BGG as yourself (Todd, 2026-12-27) through the real HTTP app,
// real logins and the real procedures, on the test data only (fixtures.sql:
// users 1150-1158, games 750-753). BGG is a stand-in that records each write:
// who may post "I signed up" (signup_post_thread), who may GeekMail the
// players and who the mail reaches (game_mail_recipients).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import type { BggAsUser } from '../../src/bgg/asUser.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { mod: 1150, comod: 1151, a: 1152, b: 1153, rep: 1154, c: 1155, two: 1156, out: 1157, admin: 1158 } as const;
type Who = keyof typeof U;
const NAMES: Record<number, string> = {
  1150: 'GmMod', 1151: 'GmCoMod', 1152: 'GmA', 1153: 'GmB', 1154: 'GmRep', 1155: 'GmC', 1156: 'GmTwo', 1157: 'GmOut', 1158: 'GmAdmin',
};
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const writes: { kind: string; username: string; args: unknown[] }[] = [];
const bgg: BggAsUser = {
  reply: async (who, ...args) => {
    writes.push({ kind: 'reply', username: who.username, args });
    return { kind: 'sent', status: 200, postId: 1 };
  },
  geekmail: async (who, ...args) => {
    writes.push({ kind: 'geekmail', username: who.username, args });
    return { kind: 'sent', status: 200, postId: null };
  },
};
/** A fresh app: its own count of tries (5 per person in 10 minutes, refused ones too). */
const newApp = () => buildApp({ logLevel: 'silent', trustProxy: false }, { live: null, bggAsUser: bgg });
let app = newApp();
const cookies = new Map<Who, string>();
afterAll(() => app.close());

/**
 * An API call as a test user.
 *
 * @param who - the user
 * @param method - the HTTP method
 * @param url - the path after /api
 * @param payload - the JSON body, if any
 * @returns the answer
 */
async function call(who: Who, method: 'GET' | 'POST', url: string, payload?: object) {
  return app.inject({
    method,
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), cookie: cookies.get(who)! },
    ...(payload ? { payload } : {}),
  });
}

/**
 * Checks an answer's status and, if given, its refusal code.
 *
 * @param res - the answer
 * @param status - the status expected
 * @param error - the refusal code expected, if any
 */
function expectStatus(res: Awaited<ReturnType<typeof call>>, status: number, error?: string) {
  expect(res.statusCode, res.body).toBe(status);
  if (error) expect(res.json().error).toBe(error);
}

const post = (who: Who, game: number) => call(who, 'POST', `/games/${game}/signup/post`, { message: 'I just signed up on Cassandra.', bggPassword: 'pw' });
const recipients = async (who: Who, game: number, alive: boolean) => call(who, 'GET', `/games/${game}/geekmail/recipients?alive=${alive ? 1 : 0}`);
const mail = (who: Who, game: number, aliveOnly = false) =>
  call(who, 'POST', `/games/${game}/geekmail`, { subject: 'Day 2', message: 'Votes are in.', aliveOnly, bggPassword: 'pw' });

describe.runIf(withFixtures)('writing to BGG as yourself', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1150 AND 1158', [php.bcrypt_y.hash]);
    for (const who of Object.keys(U) as Who[]) {
      const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[U[who]], password: PW, remember: false } });
      expect(res.statusCode, `login ${who}`).toBe(200);
      const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
      cookies.set(who, `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`);
    }
  });

  describe('the "I signed up" reply', () => {
    it('a player signed up for a game in Sign-up posts in its thread, as themselves', async () => {
      writes.length = 0;
      expectStatus(await post('a', 751), 200);
      expect(writes).toEqual([{ kind: 'reply', username: 'GmA', args: [1751, 'I just signed up on Cassandra.'] }]);
    });

    it('anyone else, another state, no thread yet: refused, and BGG is never asked', async () => {
      writes.length = 0;
      expectStatus(await post('b', 751), 409, 'not_signed_up');
      expectStatus(await post('mod', 751), 409, 'not_signed_up');
      expectStatus(await post('a', 750), 409, 'not_in_signup');
      expectStatus(await post('a', 753), 409, 'not_in_signup');
      expectStatus(await post('a', 752), 409, 'no_thread');
      expectStatus(await post('a', 999999), 404, 'game_not_found');
      expect(writes).toEqual([]);
    });

    it('a blocked user is refused by the procedure itself', async () => {
      await rootQuery('UPDATE Users SET level = 0 WHERE id = 1152');
      try {
        await expect(rootQuery('CALL signup_post_thread(1152, 751)')).rejects.toThrow('not_allowed');
      } finally {
        await rootQuery('UPDATE Users SET level = 3 WHERE id = 1152');
      }
    });
  });

  describe("a moderator's GeekMail to the players", () => {
    it('goes to the seats\' current holders and the other moderators; never the sender, Cassandra or a replaced player', async () => {
      expectStatus(await recipients('mod', 750, false), 200);
      expect((await recipients('mod', 750, false)).json()).toEqual({ names: ['GmA', 'GmB', 'GmC', 'GmCoMod', 'GmTwo'] });
      expect((await recipients('comod', 750, false)).json()).toEqual({ names: ['GmA', 'GmB', 'GmC', 'GmMod', 'GmTwo'] });
    });

    it('only the living: a dead seat\'s holder is left out unless they also hold a living seat', async () => {
      expect((await recipients('mod', 750, true)).json()).toEqual({ names: ['GmA', 'GmC', 'GmCoMod', 'GmTwo'] });
    });

    it('sends one mail as the moderator, with the Cc line naming everyone', async () => {
      writes.length = 0;
      const res = await mail('mod', 750, true);
      expectStatus(res, 200);
      expect(res.json()).toEqual({ sentTo: 4 });
      expect(writes).toEqual([
        { kind: 'geekmail', username: 'GmMod', args: [['GmA', 'GmC', 'GmCoMod', 'GmTwo'], 'Day 2', 'Cc: GmA, GmC, GmCoMod, GmTwo\n\nVotes are in.'] },
      ]);
    });

    it('works in Sign-up too', async () => {
      expect((await recipients('mod', 751, false)).json()).toEqual({ names: ['GmA', 'GmCoMod'] });
    });

    it('players, outsiders, staff and admins who don\'t moderate it are refused; a canceled game too; nothing is sent', async () => {
      // A fresh app, so the tries the earlier tests used don't answer 429 here (logins live in the database).
      await app.close();
      app = newApp();
      writes.length = 0;
      for (const who of ['a', 'out', 'admin', 'rep'] as Who[]) {
        expectStatus(await recipients(who, 750, false), 403, 'moderators_only');
        expectStatus(await mail(who, 750), 403, 'moderators_only');
      }
      expectStatus(await mail('mod', 753), 409, 'game_canceled');
      expectStatus(await mail('mod', 999999), 404, 'game_not_found');
      expect(writes).toEqual([]);
    });
  });
});
