// Who is asking and for which site (src/web/net.ts), the app-wide hooks
// (src/web/hooks.ts: the real address, the Host guard, the headers, the
// access log) and the keep-alive timeout.
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { buildApp, type AppOptions } from '../../src/api/app.ts';
import type { callProc } from '../../src/db/callProc.ts';
import { allowedHosts, CLOUDFLARED_KEEP_ALIVE_MS, hostAllowed, realIp, SITE_HOST, trustedNets } from '../../src/web/net.ts';
import { UA_MAX } from '../../src/web/hooks.ts';
import { fakeAuth } from '../support/fake-auth.ts';

const TUNNEL = '10.250.0.0/24';

/**
 * An app with a fake database and login, its log captured.
 *
 * @param over - options to change
 * @returns the app, the fake login and the log lines as parsed JSON
 */
function appWith(over: Partial<AppOptions> = {}) {
  const lines: string[] = [];
  const logStream = new Writable({
    write(chunk: Buffer, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const auth = fakeAuth();
  const app = buildApp(
    { logLevel: 'info', trustProxy: TUNNEL, logStream, ...over },
    { auth, live: null, callProc: (async () => [{ db_time: null }]) as unknown as typeof callProc },
  );
  const log = () => lines.join('').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
  return { app, auth, log };
}

describe('the tunnel ranges', () => {
  it('reads ranges and single addresses, IPv4 and IPv6', () => {
    const list = trustedNets('10.250.0.0/24, fd00:cafe::/64,192.0.2.7')!;
    expect(list.check('10.250.0.9', 'ipv4')).toBe(true);
    expect(list.check('10.250.1.9', 'ipv4')).toBe(false);
    expect(list.check('fd00:cafe::12', 'ipv6')).toBe(true);
    expect(list.check('192.0.2.7', 'ipv4')).toBe(true);
  });

  it('none given: null', () => {
    expect(trustedNets(false)).toBeNull();
    expect(trustedNets('')).toBeNull();
    expect(trustedNets(' , ')).toBeNull();
  });

  it.each(['10.250.0.0/33', 'tunnel', '10.250.0/24', '10.250.0.0/x', 'fd00::/129'])('refuses %s', (bad) => {
    expect(() => trustedNets(bad)).toThrow(/not an address range/);
  });
});

describe("the visitor's address", () => {
  const nets = trustedNets(TUNNEL);

  it('believes CF-Connecting-IP from the tunnel network', () => {
    expect(realIp('10.250.0.3', '203.0.113.9', nets)).toBe('203.0.113.9');
    expect(realIp('::ffff:10.250.0.3', '2001:db8::5', nets)).toBe('2001:db8::5');
  });

  it('ignores a forged header from anywhere else', () => {
    expect(realIp('198.51.100.7', '203.0.113.9', nets)).toBe('198.51.100.7');
    expect(realIp('10.250.1.3', '203.0.113.9', nets)).toBe('10.250.1.3');
  });

  it('ignores the header when no tunnel range is set', () => {
    expect(realIp('10.250.0.3', '203.0.113.9', null)).toBe('10.250.0.3');
  });

  it.each([
    ['missing', undefined],
    ['not an address', 'evil'],
    ['a list', '203.0.113.9, 198.51.100.1'],
    ['sent twice', ['203.0.113.9', '198.51.100.1']],
  ])('uses the socket address when the header is %s', (_why, header) => {
    expect(realIp('10.250.0.3', header, nets)).toBe('10.250.0.3');
  });

  it('unwraps an IPv4 address seen through an IPv6 socket', () => {
    expect(realIp('::ffff:198.51.100.7', undefined, nets)).toBe('198.51.100.7');
    expect(realIp('::ffff:10.250.0.3', '::ffff:203.0.113.9', nets)).toBe('203.0.113.9');
  });

  it('reaches the login limits through the app: a forged header from outside is ignored', async () => {
    const { app, auth } = appWith();
    const body = { name: 'P1', password: 'pw', remember: false };
    const headers = { 'x-cassy-request': '1', 'cf-connecting-ip': '203.0.113.9' };
    await app.inject({ method: 'POST', url: '/api/login', payload: body, headers, remoteAddress: '10.250.0.3' });
    await app.inject({ method: 'POST', url: '/api/login', payload: body, headers, remoteAddress: '198.51.100.7' });
    expect(auth.calls.logins).toEqual([
      { ...body, ip: '203.0.113.9' },
      { ...body, ip: '198.51.100.7' },
    ]);
  });
});

describe('the Host guard', () => {
  it('defaults to the one site name; * means any', () => {
    expect(allowedHosts(undefined)).toEqual([SITE_HOST]);
    expect(allowedHosts(' ')).toEqual([SITE_HOST]);
    expect(allowedHosts('*')).toBeNull();
    expect(allowedHosts('Example.test, localhost:3100')).toEqual(['example.test', 'localhost:3100']);
  });

  it.each([
    ['cassandrawerewolf.com', true],
    ['CassandraWerewolf.com', true],
    ['cassandrawerewolf.com:443', true],
    ['www.cassandrawerewolf.com', false],
    ['cassandrawerewolf.com.evil.test', false],
    ['evil.test', false],
    [undefined, false],
  ])('Host %s: %s', (host, ok) => {
    expect(hostAllowed(host, [SITE_HOST])).toBe(ok);
  });

  it('a name with a port matches only that port; IPv6 hosts keep their brackets', () => {
    expect(hostAllowed('localhost:3100', ['localhost:3100'])).toBe(true);
    expect(hostAllowed('localhost:3101', ['localhost:3100'])).toBe(false);
    expect(hostAllowed('[::1]:3100', ['[::1]'])).toBe(true);
  });

  it('the app refuses another site name with 400, but not the health check', async () => {
    const { app } = appWith({ allowedHosts: [SITE_HOST] });
    const bad = await app.inject({ method: 'GET', url: '/api/me', headers: { host: 'evil.test' } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ error: 'bad_host' });
    expect(bad.headers['x-content-type-options']).toBe('nosniff');
    const good = await app.inject({ method: 'GET', url: '/api/me', headers: { host: SITE_HOST, cookie: 'who=player' } });
    expect(good.statusCode).toBe(200);
    const health = await app.inject({ method: 'GET', url: '/api/health', headers: { host: '127.0.0.1:3100' } });
    expect(health.statusCode).toBe(200);
  });

  it('without a list (development, tests) any Host is answered', async () => {
    const { app } = appWith();
    expect((await app.inject({ method: 'GET', url: '/api/health', headers: { host: 'anything.test' } })).statusCode).toBe(200);
  });
});

describe('the headers hook', () => {
  it('API answers: locked CSP, no-store, nosniff, referrer and permissions policies', async () => {
    const { app } = appWith();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.headers).toMatchObject({
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    });
  });

  it('errors and 404s carry them too', async () => {
    const { app } = appWith();
    const res = await app.inject({ method: 'GET', url: '/api/nothing' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('the access log', () => {
  it('one line per request: duration, host, user id, method, path without the query, status, address, country, browser', async () => {
    const { app, log } = appWith();
    await app.inject({
      method: 'GET',
      url: '/api/me?token=secret-in-query',
      headers: { host: SITE_HOST, cookie: 'who=player; cassy_auth=secret-cookie', 'cf-connecting-ip': '203.0.113.9', 'cf-ipcountry': 'US', 'user-agent': 'Mozilla/5.0 (test)' },
      remoteAddress: '10.250.0.3',
    });
    const lines = log();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      msg: 'request',
      host: SITE_HOST,
      uid: 3,
      method: 'GET',
      path: '/api/me',
      status: 200,
      ip: '203.0.113.9',
      country: 'US',
      ua: 'Mozilla/5.0 (test)',
    });
    expect(typeof lines[0]!.ms).toBe('number');
    expect(typeof lines[0]!.time).toBe('number');
    const text = JSON.stringify(lines);
    expect(text).not.toContain('secret-in-query');
    expect(text).not.toContain('secret-cookie');
  });

  it('an odd country header is left out', async () => {
    const { app, log } = appWith();
    await app.inject({ method: 'GET', url: '/api/health', headers: { 'cf-ipcountry': '<script>' }, remoteAddress: '10.251.0.7' });
    expect(log()[0]).toMatchObject({ country: null, uid: null });
  });

  it("leaves out the container's own health checks, but not anyone else's", async () => {
    const { app, log } = appWith();
    await app.inject({ method: 'GET', url: '/api/health', remoteAddress: '127.0.0.1' });
    await app.inject({ method: 'GET', url: '/api/health', remoteAddress: '10.251.0.7' });
    await app.inject({ method: 'GET', url: '/api/me', remoteAddress: '127.0.0.1' });
    expect(log().map((l) => [l.path, l.ip])).toEqual([['/api/health', '10.251.0.7'], ['/api/me', '127.0.0.1']]);
  });

  it('no browser name gives null; a long one is cut to 300 characters', async () => {
    const { app, log } = appWith();
    await app.inject({ method: 'GET', url: '/api/health', headers: { 'user-agent': '' }, remoteAddress: '10.251.0.7' });
    await app.inject({ method: 'GET', url: '/api/health', headers: { 'user-agent': 'x'.repeat(1000) }, remoteAddress: '10.251.0.7' });
    expect(log()[0]).toMatchObject({ ua: null });
    expect(log()[1]!.ua).toBe('x'.repeat(UA_MAX));
  });
});

describe('keep-alive', () => {
  it("idle connections outlive cloudflared's, so it always closes them first", () => {
    const { app } = appWith();
    expect(app.server.keepAliveTimeout).toBeGreaterThan(CLOUDFLARED_KEEP_ALIVE_MS);
  });
});
