// The live stream end to end on the real procedures: two API copies (as the
// three replicas will be), a post saved through one reaching the viewers of
// the other through the doorbell, or through the 2-second poll without it,
// each viewer getting only what they may read. With the run's throwaway Valkey
// (test-db-local.sh, CI) the doorbell is the real one and its ACL users are
// checked too; without it the two copies share an in-process doorbell.
// Test data: game 525, users 997-1002, rooms 650-652 (fixtures.sql).
import type { AddressInfo } from 'node:net';
import { Redis } from 'ioredis';
import pino from 'pino';
import { LIVE_EVENTS, type LiveEventName } from 'cassy-shared/api';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { accountFor, type RequestAuth } from '../../src/api/session.ts';
import type { AuthUser } from '../../src/auth/login.ts';
import { chatPost } from '../../src/chat/rules.ts';
import { LocalDoorbell, ValkeyDoorbell, type Doorbell } from '../../src/live/doorbell.ts';
import { LiveService } from '../../src/live/service.ts';
import { fakeAuth } from '../support/fake-auth.ts';
import { openStream, type SseStream } from '../support/sse.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const log = pino({ level: 'silent' });
const U = { mod: 997, wolf: 998, villager: 999, hidden: 1000, outsider: 1001 } as const;
const TOWN = 651;
const WOLVES = 650;

const valkeyUrl = process.env.CASSY_TEST_VALKEY_URL;
const apiPassword = process.env.CASSY_TEST_VALKEY_API_PASSWORD ?? '';
const jobsPassword = process.env.CASSY_TEST_VALKEY_JOBS_PASSWORD ?? '';

const userOf = (id: number): AuthUser => ({ id, name: `user ${id}`, level: 3 });
const as = (id: number): RequestAuth => {
  const user = userOf(id);
  return { user, token: null, account: accountFor(user), ip: null, blocked: false };
};

/** The login library stand-in: the cookie who=<id> is that user, at level 3. */
function auth() {
  const fake = fakeAuth();
  fake.resolveSession = async (cookies) => {
    const id = Number(cookies.who);
    return Number.isInteger(id) && id > 0 ? { user: userOf(id), token: null, cookies: [] } : { user: null, token: null, cookies: [] };
  };
  return fake;
}

type Copy = { live: LiveService; base: string; close(): Promise<void> };
const copies: Copy[] = [];
const streams: SseStream[] = [];

async function copy(doorbell: Doorbell, pollMs = 60_000): Promise<Copy> {
  const live = new LiveService({ doorbell, log, pollMs });
  const app = buildApp({ logLevel: 'silent', trustProxy: false }, { auth: auth(), live });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const c = { live, base: `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api`, close: () => app.close() };
  copies.push(c);
  return c;
}

async function watch(c: Copy, who: number, room: number | null, after?: number): Promise<SseStream> {
  const query = new URLSearchParams();
  if (room !== null) query.set('room', String(room));
  if (after !== undefined) query.set('after', String(after));
  const s = await openStream(`${c.base}/live?${query}`, { cookie: `who=${who}` });
  streams.push(s);
  expect(s.status).toBe(200);
  await s.next((e) => e.event === 'hello');
  return s;
}

const doorbell = (): Doorbell => (valkeyUrl ? new ValkeyDoorbell({ url: valkeyUrl, user: 'api', password: apiPassword }, log) : shared);
const shared = new LocalDoorbell();

afterEach(async () => {
  // Every event any test received has the shape the apps expect (cassy-shared/api).
  for (const e of streams.flatMap((x) => x.events)) {
    const shape = LIVE_EVENTS[e.event as LiveEventName];
    expect(shape, `event ${e.event}`).toBeDefined();
    expect(shape.safeParse(e.data).error, `event ${e.event}`).toBeUndefined();
  }
  streams.splice(0).forEach((s) => s.close());
  for (const c of copies.splice(0)) await c.close();
});

const chatFor = (id: number) => (e: { event: string; data: unknown }) =>
  e.event === 'chat' && (e.data as { message: { id: number } }).message.id === id;

describe.runIf(withFixtures)(`two API copies, one database (${valkeyUrl ? 'Valkey' : 'in-process'} doorbell)`, () => {
  it('a post through one copy reaches the readers on the other within a second; nobody else', async () => {
    const [a, b] = [await copy(doorbell()), await copy(doorbell())];
    const villager = await watch(b, U.villager, TOWN);
    const wolf = await watch(a, U.wolf, null);
    const outsider = await watch(b, U.outsider, null);
    const loggedOut = await openStream(`${b.base}/live`);
    streams.push(loggedOut);

    const started = Date.now();
    const id = await chatPost(as(U.mod), TOWN, 'live stream hello');
    a.live.ring();
    const got = await villager.next(chatFor(id), 1000);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(got.data).toMatchObject({ kind: 'message', gameId: 525, roomId: TOWN, message: { id, sender: 'player' } });
    expect((got.data as { message: { message: string } }).message.message).toContain('live stream hello');
    expect(await wolf.next(chatFor(id), 1000)).toMatchObject({ id: got.id });
    expect(await outsider.during(400, (e) => e.event === 'chat')).toEqual([]);
    expect(loggedOut.events.filter((e) => e.event === 'chat')).toEqual([]);
  });

  it('the wolves room reaches only the wolves', async () => {
    const [a, b] = [await copy(doorbell()), await copy(doorbell())];
    const villager = await watch(b, U.villager, TOWN);
    const wolfB = await watch(b, 1002, WOLVES);
    const id = await chatPost(as(U.wolf), WOLVES, 'night plans');
    a.live.ring();
    expect(await wolfB.next(chatFor(id), 1000)).toMatchObject({ data: { roomId: WOLVES } });
    expect(await villager.during(400, (e) => e.event === 'chat')).toEqual([]);
  });

  it('without a ring, the poll brings it within about 2 seconds', async () => {
    const quiet = new LocalDoorbell();
    const b = await copy(quiet, 2000);
    const villager = await watch(b, U.villager, TOWN);
    const id = await chatPost(as(U.mod), TOWN, 'no doorbell');
    await villager.next(chatFor(id), 3000);
  });

  it('typing crosses copies to that room only, under the room’s name', async () => {
    const [a, b] = [await copy(doorbell()), await copy(doorbell())];
    const town = await watch(b, U.villager, TOWN);
    const wolfInWolves = await watch(b, 1002, WOLVES);
    const typist = await watch(a, U.wolf, TOWN);
    const hello = typist.events.find((e) => e.event === 'hello')!.data as { stream: string };
    const typing = (room: number) =>
      fetch(`${a.base}/live/typing`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cassy-request': '1', cookie: `who=${U.wolf}` },
        body: JSON.stringify({ room, stream: hello.stream }),
      });
    expect((await typing(TOWN)).status).toBe(204);
    expect(await town.next((e) => e.event === 'typing', 1000)).toEqual({
      event: 'typing',
      id: undefined,
      data: { roomId: TOWN, name: 'LiveWolf', color: '#000000' },
    });
    expect(await wolfInWolves.during(300, (e) => e.event === 'typing')).toEqual([]);
    expect(typist.events.filter((e) => e.event === 'typing')).toEqual([]);
  });

  it('a hidden member typing: refused, and nothing is sent', async () => {
    const a = await copy(doorbell());
    const town = await watch(a, U.villager, TOWN);
    const res = await fetch(`${a.base}/live/typing`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-cassy-request': '1', cookie: `who=${U.hidden}` },
      body: JSON.stringify({ room: TOWN, stream: 'x' }),
    });
    expect(res.status).toBe(403);
    expect(await town.during(300, (e) => e.event === 'typing')).toEqual([]);
  });

  it('a reconnect resumes after its last id; one older than the outbox resets', async () => {
    const a = await copy(doorbell());
    const [before] = await rootQuery<{ id: number }>('SELECT MAX(id) AS id FROM Live_events');
    const id = await chatPost(as(U.mod), TOWN, 'while you were away');
    const back = await watch(a, U.villager, TOWN, Number(before!.id));
    expect(await back.next(chatFor(id), 1000)).toMatchObject({ event: 'chat' });
    const [oldest] = await rootQuery<{ id: number }>('SELECT MIN(id) AS id FROM Live_events');
    if (Number(oldest!.id) > 1) {
      const s = await openStream(`${a.base}/live?after=0`, { cookie: `who=${U.villager}` });
      streams.push(s);
      expect(await s.next((e) => e.event === 'reset', 1000)).toMatchObject({ event: 'reset' });
    }
  });
});

describe.runIf(withFixtures && valkeyUrl)('the Valkey users may do only their part', () => {
  const clients: Redis[] = [];
  const connect = (username: string, password: string) => {
    const url = new URL(valkeyUrl!);
    const r = new Redis({ host: url.hostname, port: Number(url.port || 6379), username, password, maxRetriesPerRequest: 0, enableReadyCheck: false, retryStrategy: () => null });
    r.on('error', () => {}); // the refused logins below; each command's own error is what's checked
    clients.push(r);
    return r;
  };
  afterAll(() => clients.forEach((c) => c.disconnect()));

  it('api: publish and subscribe on live:* only', async () => {
    const api = connect('api', apiPassword);
    expect(await api.ping()).toBe('PONG');
    expect(typeof (await api.publish('live:events', '1'))).toBe('number');
    await expect(api.publish('other', '1')).rejects.toThrow(/NOPERM/);
    await expect(api.set('k', 'v')).rejects.toThrow(/NOPERM/);
    await expect(api.keys('*')).rejects.toThrow(/NOPERM/);
    await expect(api.config('GET', '*')).rejects.toThrow(/NOPERM/);
    await expect(api.flushall()).rejects.toThrow(/NOPERM/);
  });

  it('jobs: publish on live:* only, never subscribe', async () => {
    const jobs = connect('jobs', jobsPassword);
    expect(typeof (await jobs.publish('live:events', '1'))).toBe('number');
    await expect(jobs.subscribe('live:events')).rejects.toThrow(/NOPERM/);
    await expect(jobs.publish('other', '1')).rejects.toThrow(/NOPERM/);
  });

  it('the default user is off, and a wrong password is refused', async () => {
    await expect(connect('default', '').ping()).rejects.toThrow();
    await expect(connect('api', 'wrong').ping()).rejects.toThrow();
  });
});

beforeAll(() => {
  if (withFixtures && !valkeyUrl) console.warn('live-stream: no CASSY_TEST_VALKEY_URL, using the in-process doorbell');
});
