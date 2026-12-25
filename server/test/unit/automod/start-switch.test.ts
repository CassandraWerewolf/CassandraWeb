// New automod games only while automod is switched on (CASSY_AUTOMOD=on;
// Todd, 2026-12-25): otherwise POST /api/automod/games answers 409
// automod_off before reading the body or touching the database.
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../../src/api/app.ts';
import { AUTOMOD_OFF } from '../../../src/api/routes/automod.ts';
import { fakeAuth } from '../../support/fake-auth.ts';

const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

/**
 * Asks to start an automod game.
 *
 * @param automod - the switch the app is built with (undefined: the default)
 * @param who - the fake login, or null for nobody
 * @returns the answer's status and JSON body
 */
async function start(automod: boolean | undefined, who: string | null) {
  const app = buildApp(
    { logLevel: 'silent', trustProxy: false, ...(automod === undefined ? {} : { automod }) },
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
    url: '/api/automod/games',
    headers: { ...JS, ...(who ? { cookie: `who=${who}` } : {}) },
    payload: { anything: 'at all' },
  });
  await app.close();
  return { status: res.statusCode, body: res.json() as { error: string; message: string } };
}

describe('starting an automod game while automod is off', () => {
  it('is refused with 409 automod_off, in words that name Cassandra', async () => {
    for (const automod of [false, undefined]) {
      const res = await start(automod, 'player');
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: 'automod_off', message: AUTOMOD_OFF });
    }
    expect(AUTOMOD_OFF).toContain('Cassandra');
    expect(AUTOMOD_OFF).not.toMatch(/Cassy\b/);
  });

  it('still asks you to log in first', async () => {
    expect((await start(false, null)).status).toBe(401);
  });

  it('goes on to check the request when automod is on', async () => {
    const res = await start(true, 'player');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('bad_request');
  });
});
