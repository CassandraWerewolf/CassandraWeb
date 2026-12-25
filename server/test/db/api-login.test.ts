// The login endpoints and the auth hook through real requests (app.inject),
// with the real login library and procedures, on the test data only.
import { Writable } from 'node:stream';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { failures, PW, resetLoginUsers, tokensOf, U } from './login-users.ts';

useCallProc();

const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };
// app.inject comes from 127.0.0.1.
const IP = '127.0.0.1';

function app() {
  const lines: string[] = [];
  const logStream = new Writable({
    write(chunk: Buffer, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { app: buildApp({ logLevel: 'info', trustProxy: false, logStream }), log: () => lines.join('') };
}

type App = ReturnType<typeof app>['app'];

function setCookies(res: { headers: Record<string, unknown> }): string[] {
  const h = res.headers['set-cookie'];
  return h === undefined ? [] : Array.isArray(h) ? (h as string[]) : [h as string];
}

function authCookieOf(res: { headers: Record<string, unknown> }): string {
  const line = setCookies(res).find((c) => c.startsWith(`${AUTH_COOKIE}=`) && !c.startsWith(`${AUTH_COOKIE}=;`));
  if (!line) throw new Error('no login cookie was set');
  return line.slice(AUTH_COOKIE.length + 1).split(';')[0]!;
}

const login = (a: App, name: string, password: string, remember = true, cookie?: string) =>
  a.inject({ method: 'POST', url: '/api/login', headers: { ...JS, ...(cookie ? { cookie } : {}) }, payload: { name, password, remember } });
const me = (a: App, cookie?: string) => a.inject({ method: 'GET', url: '/api/me', ...(cookie ? { headers: { cookie } } : {}) });

describe.runIf(withFixtures)('the login endpoints, through real requests', () => {
  beforeEach(resetLoginUsers);

  it('log in, see who is logged in, log out', async () => {
    const { app: a, log } = app();
    const res = await login(a, 'loginy', PW);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: U.y, name: 'LoginY', level: 3, avatar: null, passwordBreached: false });
    expect(setCookies(res)).toEqual([expect.stringMatching(new RegExp(`^${AUTH_COOKIE}=[0-9a-f]{16}\\.[0-9a-f]{64}; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax$`))]);
    const cookie = `${AUTH_COOKIE}=${authCookieOf(res)}`;

    const who = await me(a, cookie);
    expect(who.statusCode).toBe(200);
    expect(who.json()).toEqual({ id: U.y, name: 'LoginY', level: 3, avatar: null, passwordBreached: false });
    expect(who.headers['x-cassy-uid']).toBeUndefined();
    expect(log()).toContain(`"uid":${U.y}`);

    const out = await a.inject({ method: 'POST', url: '/api/logout', headers: { ...JS, cookie } });
    expect(out.statusCode).toBe(204);
    expect(setCookies(out)).toEqual([expect.stringMatching(new RegExp(`^${AUTH_COOKIE}=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970`))]);
    expect(await tokensOf(U.y)).toEqual([]);
    expect((await me(a, cookie)).statusCode).toBe(401);

    const written = log();
    expect(written).toContain(`"uid":${U.y}`);
    expect(written).not.toContain(PW);
    expect(written).not.toContain(authCookieOf(res).slice(17));
  });

  it('without "Permanent Login" the cookie has no Max-Age', async () => {
    const res = await login(app().app, 'LoginY', PW, false);
    expect(setCookies(res)[0]).not.toContain('Max-Age');
  });

  it("logging in again replaces this browser's old login", async () => {
    const { app: a } = app();
    const first = `${AUTH_COOKIE}=${authCookieOf(await login(a, 'LoginY', PW))}`;
    const second = await login(a, 'LoginY', PW, true, first);
    expect(second.statusCode).toBe(200);
    expect(await tokensOf(U.y)).toHaveLength(1);
    expect((await me(a, first)).statusCode).toBe(401);
  });

  it('a wrong password is 401, and too many are 429 with Retry-After', async () => {
    const { app: a } = app();
    const wrong = await login(a, 'LoginY', 'wrong');
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().error).toBe('bad_credentials');
    await failures(9, null, IP);
    const limited = await login(a, 'LoginY', PW);
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toBe('900');
    expect(limited.json()).toEqual({ error: 'throttled', message: 'Too many failed logins. Please wait 15 minutes and try again.' });
  });

  it('a blocked user gets 403 at login', async () => {
    const res = await login(app().app, 'LoginBlocked', PW);
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('blocked');
    expect(setCookies(res)).toEqual([]);
  });

  it('a user blocked after logging in is logged out at the next request', async () => {
    const { app: a } = app();
    const cookie = `${AUTH_COOKIE}=${authCookieOf(await login(a, 'LoginY', PW))}`;
    await rootQuery('UPDATE Users SET level = 0 WHERE id = ?', [U.y]);
    const res = await me(a, cookie);
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe('blocked');
    expect(setCookies(res)[0]).toMatch(new RegExp(`^${AUTH_COOKIE}=; Max-Age=0`));
    expect(await tokensOf(U.y)).toEqual([]);
  });

  it("the old site's cookies are moved to a login on the first request", async () => {
    const { app: a } = app();
    const res = await me(a, `cassy_uid=${U.y}; cassy_pwd=${PW.replaceAll(' ', '+')}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(U.y);
    const sent = setCookies(res);
    expect(sent.filter((c) => c.startsWith('cassy_uid=;') || c.startsWith('cassy_pwd=;'))).toHaveLength(4);
    expect(sent.some((c) => c.includes('Domain=cassandrawerewolf.com'))).toBe(true);
    expect((await me(a, `${AUTH_COOKIE}=${authCookieOf(res)}`)).statusCode).toBe(200);
  });

  it('refuses a login posted from another site, before checking the password', async () => {
    const { app: a } = app();
    const res = await a.inject({
      method: 'POST',
      url: '/api/login',
      headers: { 'x-cassy-request': '1', 'sec-fetch-site': 'cross-site' },
      payload: { name: 'LoginY', password: 'wrong', remember: false },
    });
    expect(res.statusCode).toBe(403);
    expect(await rootQuery('SELECT id FROM Auth_attempts')).toEqual([]);
  });
});
