// Web Push's API (part A) through the real HTTP app, real logins and the
// real procedures, on the test data (users 2049 and 2051, game 2034;
// fixtures.sql). What matters most: only addresses on the push services are
// taken, a device is only ever its owner's, and the endpoint never comes
// back in an answer or reaches the request log.
import { Writable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PushDevice, PushSettings } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { out: 2049, mover: 2051 } as const;
const NAMES: Record<number, string> = { [U.out]: 'Pu Out', [U.mover]: 'Pu Mover' };
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };
const KEY = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url');
const keys = { p256dh: KEY, auth: Buffer.alloc(16, 2).toString('base64url') };
const endpoint = (n: string) => `https://fcm.googleapis.com/fcm/send/pu-api-${n}`;

let logged = '';
const logStream = new Writable({
  write(chunk, _enc, done) {
    logged += String(chunk);
    done();
  },
});
const app = buildApp({ logLevel: 'info', trustProxy: false, logStream, vapidPublicKey: KEY }, {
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

const cleanup = async () => {
  for (const t of ['Push_subscriptions', 'Push_settings', 'Push_game_mutes']) {
    await rootQuery(`DELETE FROM ${t} WHERE user_id IN (${U.out}, ${U.mover})`);
  }
};

describe.runIf(withFixtures)('the Web Push API', () => {
  beforeAll(async () => {
    await cleanup();
    await rootQuery(`UPDATE Users SET password = ? WHERE id IN (${U.out}, ${U.mover})`, [php.bcrypt_y.hash]);
    cookies[U.out] = await login(U.out);
    cookies[U.mover] = await login(U.mover);
  });
  afterAll(async () => {
    await cleanup();
    await app.close();
  });

  it('the key is public; everything else needs a login', async () => {
    const key = await call('GET', '/push/key', null);
    expect(key.statusCode).toBe(200);
    expect(key.json()).toEqual({ publicKey: KEY });
    for (const [method, url] of [['GET', '/me/push/subscriptions'], ['GET', '/me/push/settings'], ['POST', '/me/push/test']] as const) {
      expect((await call(method, url, null, method === 'GET' ? undefined : {})).statusCode, url).toBe(401);
    }
  });

  it('adds a device, lists it without its address, and refuses an address that is not a push service', async () => {
    const res = await call('POST', '/me/push/subscriptions', U.out, { endpoint: endpoint('1'), keys, app: 'mobile', label: 'Safari\u0000 on  iPhone' });
    expect(res.statusCode, res.body).toBe(200);
    const d = res.json() as PushDevice;
    expect(d).toMatchObject({ app: 'mobile', label: 'Safari on iPhone', kinds: { messages: true, mentionsThreads: true, dusk: true, dawn: true }, lastOkAt: null });
    expect(d.createdAt).toMatch(/Z$/);
    expect(res.body).not.toContain('pu-api');
    const list = await call('GET', '/me/push/subscriptions', U.out);
    expect((list.json() as PushDevice[]).map((x) => x.id)).toEqual([d.id]);
    expect(list.body).not.toContain('pu-api');

    for (const bad of [
      { endpoint: 'https://169.254.169.254/latest/meta-data', keys },
      { endpoint: 'http://fcm.googleapis.com/fcm/send/x', keys },
      { endpoint: 'https://fcm.googleapis.com.evil.example/x', keys },
      { endpoint: 'https://fcm.googleapis.com:8443/fcm/send/x', keys },
      { endpoint: endpoint('2'), keys: { ...keys, p256dh: `${keys.p256dh}AAAA` } },
      { endpoint: endpoint('2'), keys: { ...keys, auth: 'short' } },
    ]) {
      const r = await call('POST', '/me/push/subscriptions', U.out, { ...bad, app: 'desktop' });
      expect(r.statusCode, bad.endpoint).toBe(400);
    }
  });

  it('switches, removal and "this device" only on your own devices; another player\'s answers 404', async () => {
    const mine = (await call('GET', '/me/push/subscriptions', U.out)).json() as PushDevice[];
    const id = mine[0]!.id;
    const kinds = { messages: false, mentionsThreads: true, dusk: false, dawn: true };
    expect((await call('PUT', `/me/push/subscriptions/${id}`, U.mover, { kinds })).statusCode).toBe(404);
    expect((await call('DELETE', `/me/push/subscriptions/${id}`, U.mover)).statusCode).toBe(404);
    expect((await call('DELETE', '/me/push/subscriptions', U.mover, { endpoint: endpoint('1') })).statusCode).toBe(204);
    const set = await call('PUT', `/me/push/subscriptions/${id}`, U.out, { kinds });
    expect(set.statusCode, set.body).toBe(200);
    expect((set.json() as PushDevice).kinds).toEqual(kinds);
    // Your next device starts with these.
    expect(((await call('GET', '/me/push/settings', U.out)).json() as PushSettings).kinds).toEqual(kinds);
    expect((await call('PUT', `/me/push/subscriptions/${id}`, U.out, { kinds: { messages: true } })).statusCode).toBe(400);

    expect((await call('DELETE', '/me/push/subscriptions', U.out, { endpoint: endpoint('1') })).statusCode).toBe(204);
    expect((await call('GET', '/me/push/subscriptions', U.out)).json()).toEqual([]);
  });

  it('renames only your own devices, as plain text, without changing your next device\'s switches', async () => {
    const add = await call('POST', '/me/push/subscriptions', U.out, { endpoint: endpoint('rename'), keys, app: 'mobile', label: 'Safari on iPhone' });
    expect(add.statusCode, add.body).toBe(200);
    const id = (add.json() as PushDevice).id;
    const before = ((await call('GET', '/me/push/settings', U.out)).json() as PushSettings).updatedAt;

    expect((await call('PUT', `/me/push/subscriptions/${id}/label`, U.mover, { label: 'Mine now' })).statusCode).toBe(404);
    const ok = await call('PUT', `/me/push/subscriptions/${id}/label`, U.out, { label: '  Work phone  ' });
    expect(ok.statusCode, ok.body).toBe(200);
    expect((ok.json() as PushDevice).label).toBe('Work phone');
    expect(((await call('GET', '/me/push/settings', U.out)).json() as PushSettings).updatedAt).toBe(before);

    for (const label of ['Work <b>phone</b>', 'a > b', '   ', 'x'.repeat(101)]) {
      const r = await call('PUT', `/me/push/subscriptions/${id}/label`, U.out, { label });
      expect(r.statusCode, label).toBe(400);
    }
    // The procedure refuses HTML by itself too, whatever Node sends.
    await expect(rootQuery(`CALL push_subscription_rename(${U.out}, ${id}, 'Work <i>phone</i>')`)).rejects.toThrow(/bad_label/);
    const [row] = (await rootQuery(`SELECT label FROM Push_subscriptions WHERE id = ${id}`)) as { label: string }[];
    expect(row!.label).toBe('Work phone');

    expect((await call('DELETE', `/me/push/subscriptions/${id}`, U.out)).statusCode).toBe(204);
  });

  it('settings and mutes', async () => {
    const all = { messages: true, mentionsThreads: true, dusk: true, dawn: true };
    const saved = await call('PUT', '/me/push/settings', U.mover, { kinds: { ...all, dawn: false } });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toMatchObject({ kinds: { ...all, dawn: false }, mutedGames: [] });
    const muted = await call('PUT', '/me/push/mutes/2034', U.mover);
    expect((muted.json() as PushSettings).mutedGames).toEqual([{ id: 2034, title: 'Push game', threadId: 92034 }]);
    expect((await call('PUT', '/me/push/mutes/999999', U.mover)).statusCode).toBe(404);
    expect(((await call('DELETE', '/me/push/mutes/2034', U.mover)).json() as PushSettings).mutedGames).toEqual([]);
  });

  it('a test: none without a device, one a minute', async () => {
    expect((await call('POST', '/me/push/test', U.mover, {})).json()).toMatchObject({ error: 'push_no_device' });
    await call('POST', '/me/push/subscriptions', U.mover, { endpoint: endpoint('3'), keys, app: 'desktop' });
    const first = await call('POST', '/me/push/test', U.mover, {});
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toEqual({ devices: 1 });
    const again = await call('POST', '/me/push/test', U.mover, {});
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ error: 'push_test_wait' });
  });

  it('never logs an endpoint', () => {
    expect(logged).toContain('/api/me/push/subscriptions');
    expect(logged).not.toContain('pu-api');
    expect(logged).not.toContain('169.254');
  });
});
