// The auth hook and the route rules (src/api/session.ts), the cross-site
// checks (src/api/csrf.ts) and the login endpoints (src/api/routes/auth.ts),
// with a stand-in login library: no database.
import { Writable } from 'node:stream';
import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { accountFor, addSessionHook } from '../../src/api/session.ts';
import type { callProc } from '../../src/db/callProc.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { fakeAuth, NEW_TOKEN, TOKEN, USERS } from '../support/fake-auth.ts';

const JS = { 'x-cassy-request': '1' };

function appWith(auth = fakeAuth()) {
  const lines: string[] = [];
  const logStream = new Writable({
    write(chunk: Buffer, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const app = buildApp(
    { logLevel: 'info', trustProxy: false, logStream },
    { auth, callProc: (async () => [{ db_time: null }]) as unknown as typeof callProc },
  );
  return { app, auth, log: () => lines.join('') };
}

describe('cross-site protection (every request but GET and HEAD)', () => {
  it.each([
    ['no X-Cassy-Request', {}, 403],
    ['X-Cassy-Request: 1', JS, 204],
    ['X-Cassy-Request: 2', { 'x-cassy-request': '2' }, 403],
    ['Sec-Fetch-Site same-origin', { ...JS, 'sec-fetch-site': 'same-origin' }, 204],
    ['Sec-Fetch-Site none (typed or bookmarked)', { ...JS, 'sec-fetch-site': 'none' }, 204],
    ['Sec-Fetch-Site same-site (another subdomain)', { ...JS, 'sec-fetch-site': 'same-site' }, 403],
    ['Sec-Fetch-Site cross-site', { ...JS, 'sec-fetch-site': 'cross-site' }, 403],
    ['Origin of this site', { ...JS, origin: 'http://localhost:80' }, 204],
    ['Origin of another site', { ...JS, origin: 'https://evil.example' }, 403],
    ['Origin of this host over the other scheme', { ...JS, origin: 'https://localhost:80' }, 403],
    ['Sec-Fetch-Site same-origin beats a wrong Origin', { ...JS, 'sec-fetch-site': 'same-origin', origin: 'https://evil.example' }, 204],
  ])('%s → %s', async (_label, headers, status) => {
    const { app } = appWith();
    const res = await app.inject({ method: 'POST', url: '/api/logout', headers });
    expect(res.statusCode).toBe(status);
    if (status === 403) {
      expect(res.json()).toEqual({ error: 'forbidden', message: 'For your safety this request was not carried out.' });
    }
  });

  it('refuses before looking at the login, and logs why', async () => {
    const { app, auth, log } = appWith();
    await app.inject({ method: 'POST', url: '/api/logout', headers: { 'sec-fetch-site': 'cross-site', cookie: 'who=player' } });
    expect(auth.calls.seenCookies).toEqual([]);
    expect(log()).toContain('"csrf":"cross-site request"');
  });

  it('leaves GET alone', async () => {
    const { app } = appWith();
    const res = await app.inject({ method: 'GET', url: '/api/me', headers: { 'sec-fetch-site': 'cross-site', cookie: 'who=player' } });
    expect(res.statusCode).toBe(200);
  });
});

describe('the auth hook', () => {
  it('reads cookies raw, as sent: the login code decodes the old ones itself', async () => {
    const { app, auth } = appWith();
    await app.inject({ method: 'GET', url: '/api/health', headers: { cookie: 'cassy_pwd=a+b%21; who=player' } });
    expect(auth.calls.seenCookies[0]).toMatchObject({ cassy_pwd: 'a+b%21', who: 'player' });
  });

  it('logs the user id in the access log, never in a header the browser sees', async () => {
    const { app, log } = appWith();
    // From another address: the container's own health checks (127.0.0.1) get no log line.
    const res = await app.inject({ method: 'GET', url: '/api/health', headers: { cookie: 'who=player' }, remoteAddress: '10.251.0.7' });
    expect(res.headers['x-cassy-uid']).toBeUndefined();
    expect(log()).toContain('"uid":3');
    await app.inject({ method: 'GET', url: '/api/health', remoteAddress: '10.251.0.7' });
    expect(log()).toContain('"uid":null');
  });

  it('logs out a user blocked after logging in, and says so', async () => {
    const { app, auth } = appWith();
    const res = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: 'who=blocked' } });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'blocked', message: 'This user has been blocked from the Cassandra site.' });
    expect(auth.calls.loggedOut).toEqual([TOKEN]);
    expect(res.headers['set-cookie']).toMatch(new RegExp(`^${AUTH_COOKIE}=;`));
    expect(res.headers['x-cassy-uid']).toBeUndefined();
  });

  it.each([
    [null, 'guest'],
    [USERS.admin!, 'admin'],
    [USERS.staff!, 'staff'],
    [USERS.player!, 'player'],
    [USERS.blocked!, 'guest'],
  ])('runs %o as the %s account', (user, account) => {
    expect(accountFor(user)).toBe(account);
  });
});

describe('route rules', () => {
  async function ruled() {
    const app = Fastify();
    await app.register(cookie);
    await app.register(async (api) => {
      addSessionHook(api, fakeAuth());
      api.get('/open', async (req) => ({ account: req.auth.account }));
      api.get('/login', { config: { login: true } }, async (req) => ({ account: req.auth.account }));
      api.get('/staff', { config: { maxLevel: 2 } }, async (req) => ({ account: req.auth.account }));
      api.get('/admin', { config: { maxLevel: 1 } }, async (req) => ({ account: req.auth.account }));
    });
    return app;
  }

  it.each([
    ['/open', undefined, 200, 'guest'],
    ['/open', 'player', 200, 'player'],
    ['/login', undefined, 401, 'logged_out'],
    ['/login', 'player', 200, 'player'],
    ['/staff', undefined, 401, 'logged_out'],
    ['/staff', 'player', 403, 'forbidden'],
    ['/staff', 'staff', 200, 'staff'],
    ['/staff', 'admin', 200, 'admin'],
    ['/admin', 'staff', 403, 'forbidden'],
    ['/admin', 'admin', 200, 'admin'],
  ])('%s as %s → %s', async (url, who, status, what) => {
    const app = await ruled();
    const res = await app.inject({ method: 'GET', url, ...(who ? { headers: { cookie: `who=${who}` } } : {}) });
    expect(res.statusCode).toBe(status);
    expect(status === 200 ? res.json().account : res.json().error).toBe(what);
  });
});

describe('POST /api/login', () => {
  const login = (app: ReturnType<typeof appWith>['app'], payload: unknown, cookieHeader?: string) =>
    app.inject({ method: 'POST', url: '/api/login', headers: { ...JS, ...(cookieHeader ? { cookie: cookieHeader } : {}) }, payload: payload as object });
  const good = { name: 'P1', password: 'pw', remember: true };

  it('answers the user and sets the login cookie', async () => {
    const { app, auth, log } = appWith();
    const res = await login(app, good);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: 3, name: 'P1', level: 3, avatar: null, passwordBreached: false });
    expect(res.headers['set-cookie']).toBe(
      `${AUTH_COOKIE}=${NEW_TOKEN.selector}.${NEW_TOKEN.validator}; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax`,
    );
    expect(auth.calls.logins).toEqual([{ ...good, ip: '127.0.0.1' }]);
    expect(auth.calls.deleted).toEqual([]);
    expect(log()).toContain('"uid":3');
    expect(log()).not.toContain('"pw"');
  });

  it("replaces this browser's old login", async () => {
    const { app, auth } = appWith();
    await login(app, good, 'who=staff');
    expect(auth.calls.deleted).toEqual([TOKEN]);
  });

  it.each([
    ['nothing', undefined],
    ['no remember', { name: 'P1', password: 'pw' }],
    ['remember as text', { ...good, remember: 'yes' }],
    ['a number for a name', { ...good, name: 7 }],
  ])('refuses %s with 400', async (_label, payload) => {
    const { app } = appWith();
    const res = await login(app, payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('bad_request');
  });

  it.each([
    [{ status: 'bad_credentials' }, 401, 'bad_credentials', "That user name and password don't match."],
    [{ status: 'blocked' }, 403, 'blocked', 'This user has been blocked from the Cassandra site.'],
    [{ status: 'throttled', wait: 15 }, 429, 'throttled', 'Too many failed logins. Please wait 15 minutes and try again.'],
    [{ status: 'throttled', wait: 1 }, 429, 'throttled', 'Too many failed logins. Please wait 1 minute and try again.'],
  ] as const)('answers %o with %s', async (result, status, error, message) => {
    const auth = fakeAuth();
    auth.loginResult = result;
    const { app } = appWith(auth);
    const res = await login(app, good);
    expect(res.statusCode).toBe(status);
    expect(res.json()).toEqual({ error, message });
    expect(res.headers['set-cookie']).toBeUndefined();
    if (result.status === 'throttled') expect(res.headers['retry-after']).toBe(String(result.wait * 60));
  });
});

describe('POST /api/logout and GET /api/me', () => {
  it('logs out with an empty 204, logged in or not', async () => {
    const { app, auth } = appWith();
    const res = await app.inject({ method: 'POST', url: '/api/logout', headers: { ...JS, cookie: 'who=player' } });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(res.headers['set-cookie']).toMatch(new RegExp(`^${AUTH_COOKIE}=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970`));
    expect(auth.calls.loggedOut).toEqual([TOKEN]);
    expect((await app.inject({ method: 'POST', url: '/api/logout', headers: JS })).statusCode).toBe(204);
  });

  it('says who is logged in, or 401', async () => {
    const { app } = appWith();
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: 'who=admin' } })).json()).toEqual({
      id: 1,
      name: 'Admin',
      level: 1,
      avatar: null,
      passwordBreached: false,
    });
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: 'who=pictured' } })).json()).toEqual({
      id: 7,
      name: 'Pictured',
      level: 3,
      avatar: '/avatars/7-135556.webp',
      passwordBreached: false,
    });
    // A Bio value that isn't one of our files is never shown.
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: 'who=oldAvatar' } })).json()).toMatchObject({ avatar: null });
    // The last login found the password breached (step 7.3): the site asks to change it.
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: 'who=breached' } })).json()).toMatchObject({ passwordBreached: true });
    const out = await app.inject({ method: 'GET', url: '/api/me' });
    expect(out.statusCode).toBe(401);
    expect(out.json()).toEqual({ error: 'logged_out', message: 'Please log in.' });
  });
});

describe('every answer', () => {
  it.each([
    ['GET', '/api/me'],
    ['GET', '/api/health'],
    ['GET', '/api/nothing-here'],
    ['POST', '/api/logout'],
  ])('%s %s is never cached', async (method, url) => {
    const { app } = appWith();
    const res = await app.inject({ method: method as 'GET', url, headers: JS });
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
