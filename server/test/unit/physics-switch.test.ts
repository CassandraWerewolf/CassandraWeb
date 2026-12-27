// Physics orders are carried out only while physics is switched on
// (CASSY_PHYSICS=on; Todd, 2026-12-26): otherwise a moderator's "Process now"
// answers 409 physics_off before reading the body or touching the database,
// and the jobs service's rounds leave physics out (orders wait).
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { PHYSICS_OFF } from '../../src/api/routes/physicsOrders.ts';
import { roundTasks } from '../../src/jobs/cli.ts';
import { fakeAuth } from '../support/fake-auth.ts';

const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

/**
 * Presses "Process now".
 *
 * @param physics - the switch the app is built with (undefined: the default)
 * @param who - the fake login, or null for nobody
 * @returns the answer's status and JSON body
 */
async function runNow(physics: boolean | undefined, who: string | null) {
  const app = buildApp(
    { logLevel: 'silent', trustProxy: false, ...(physics === undefined ? {} : { physics }) },
    {
      auth: fakeAuth(),
      live: null,
      callProc: async () => {
        throw new Error('the database must not be called');
      },
    },
  );
  const res = await app.inject({
    method: 'POST',
    url: '/api/games/5034/physics/run',
    headers: { ...JS, ...(who ? { cookie: `who=${who}` } : {}) },
    payload: { anything: 'at all' },
  });
  await app.close();
  return { status: res.statusCode, body: res.json() as { error: string; message: string } };
}

describe('"Process now" while physics is off', () => {
  it('is refused with 409 physics_off, in words that name Cassandra', async () => {
    for (const physics of [false, undefined]) {
      const res = await runNow(physics, 'player');
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: 'physics_off', message: PHYSICS_OFF });
    }
    expect(PHYSICS_OFF).toContain('Cassandra');
  });

  it('still asks you to log in first', async () => {
    expect((await runNow(false, null)).status).toBe(401);
  });

  it('goes on to check the request when physics is on', async () => {
    const res = await runNow(true, 'player');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('bad_request');
  });
});

describe("the jobs service's round tasks", () => {
  const names = (env: NodeJS.ProcessEnv) => roundTasks(env, () => {}).map((t) => `${t.name}@${t.at ?? 'end'}`);

  it('carry out physics (at the start) only with CASSY_PHYSICS=on, and automod only with CASSY_AUTOMOD=on', () => {
    expect(names({})).toEqual([]);
    expect(names({ CASSY_PHYSICS: 'off', CASSY_AUTOMOD: 'off' })).toEqual([]);
    expect(names({ CASSY_PHYSICS: 'yes' })).toEqual([]);
    expect(names({ CASSY_PHYSICS: 'on' })).toEqual(['physics@start']);
    expect(names({ CASSY_PHYSICS: 'on', CASSY_AUTOMOD: 'on' })).toEqual(['physics@start', 'automod@end']);
  });
});
