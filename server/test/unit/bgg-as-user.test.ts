// Writing to BGG as yourself (Todd, 2026-12-27), without a database or BGG:
// the BGG side logs in as the person and sends one write (or nothing while
// writing is off); the API finds the password (typed or saved), keeps it only
// when asked and BGG took it, forgets a saved one BGG refuses, limits tries,
// and puts the Cc line on a moderator's mail. Who may is tested on the
// database (test/db/api-bgg-send.test.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_BGG_USER_AGENT } from '../setup-bgg-agent.ts';

const procCalls: { name: string; params: unknown[] }[] = [];
let procAnswer: (name: string, params: unknown[]) => Record<string, unknown>[] = () => [];
vi.mock('../../src/db/callProc.ts', async (orig) => ({
  ...(await orig<typeof import('../../src/db/callProc.ts')>()),
  callProc: async (_account: string, name: string, params: unknown[]) => {
    procCalls.push({ name, params });
    return procAnswer(name, params);
  },
}));

const { buildApp } = await import('../../src/api/app.ts');
const { BGG_COOKIE, encryptBggPassword, parseCookieKey } = await import('../../src/auth/bggCookie.ts');
const { realBggAsUser, withCcLine } = await import('../../src/bgg/asUser.ts');
const { TryLimit } = await import('../../src/games/bggAsUser.ts');
const { fakeAuth } = await import('../support/fake-auth.ts');
type BggAsUser = import('../../src/bgg/asUser.ts').BggAsUser;
type UserWriteResult = import('../../src/bgg/asUser.ts').UserWriteResult;

const KEY = parseCookieKey(Buffer.alloc(32, 7).toString('base64'))!;
const PLAYER_ID = 3; // fake-auth's "player", named P1
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

/** A stand-in for BGG's side that records each write and answers `result`. */
function fakeBgg(result: UserWriteResult = { kind: 'sent', status: 200, postId: 1 }) {
  const writes: { kind: string; who: { username: string; password: string }; args: unknown[] }[] = [];
  const bgg: BggAsUser = {
    reply: async (who, ...args) => (writes.push({ kind: 'reply', who, args }), result),
    geekmail: async (who, ...args) => (writes.push({ kind: 'geekmail', who, args }), result),
  };
  return { bgg, writes };
}

function app(bgg: BggAsUser, key: Buffer | null = KEY) {
  return buildApp({ logLevel: 'silent', trustProxy: false, bggCookieKey: key }, { auth: fakeAuth(), live: null, bggAsUser: bgg });
}

function post(a: ReturnType<typeof app>, url: string, payload: object, cookies: Record<string, string> = {}) {
  const cookie = Object.entries({ who: 'player', ...cookies })
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  return a.inject({ method: 'POST', url, headers: { ...JS, cookie }, payload });
}

/** The cookies a reply sets: name → value ('' when deleted). */
function setCookies(res: { headers: Record<string, unknown> }): Record<string, string> {
  const raw = res.headers['set-cookie'];
  const list = raw === undefined ? [] : Array.isArray(raw) ? raw : [String(raw)];
  return Object.fromEntries(list.map((c: string) => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1).split(';')[0]!]));
}

beforeEach(() => {
  procCalls.length = 0;
  procAnswer = (name) =>
    name === 'signup_post_thread' ? [{ thread_id: 4242 }] : name === 'game_mail_recipients' ? [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Co Mod' }] : [];
});

describe('the BGG side: one write, logged in as the person', () => {
  function bggFetch() {
    const seen: { url: string; body: string; headers: Record<string, string> }[] = [];
    const f = (async (url: URL, init?: RequestInit) => {
      seen.push({ url: String(url), body: String(init?.body), headers: init?.headers as Record<string, string> });
      if (String(url).includes('/login/')) return new Response('{}', { status: 200, headers: { 'Set-Cookie': 'SessionID=s1; Path=/' } });
      return new Response('{"id":"77"}', { status: 200 });
    }) as typeof fetch;
    return { f, seen };
  }
  const who = { username: 'Beowulf', password: 'hunter2hunter2' };
  /** The thread's first post, as BGG's XML API would give it. */
  const FIRST = async () => 900;
  /** BGG didn't say (or must not be asked). */
  const NO_FIRST = async () => null;

  it('sends nothing while writing to BGG is off', async () => {
    const { f, seen } = bggFetch();
    const bgg = realBggAsUser({ on: false, threads: null, mailTo: null }, FIRST, f);
    expect(await bgg.reply(who, 1, 'hi')).toEqual({ kind: 'off' });
    expect(await bgg.geekmail(who, ['A'], 's', 'b')).toEqual({ kind: 'off' });
    expect(seen).toEqual([]);
  });

  it('logs in with the person\'s own name and password, then replies in the thread', async () => {
    const { f, seen } = bggFetch();
    const bgg = realBggAsUser({ on: true, threads: null, mailTo: null }, FIRST, f);
    expect(await bgg.reply(who, 4242, 'I just signed up on Cassandra.')).toMatchObject({ kind: 'sent' });
    expect(JSON.parse(seen[0]!.body)).toEqual({ credentials: who });
    expect(seen[1]!.url).toBe('https://api.geekdo.com/api/article');
    expect(new URLSearchParams(seen[1]!.body).get('threadid')).toBe('4242');
    expect(new URLSearchParams(seen[1]!.body).get('replytoid')).toBe('900');
    expect(seen[1]!.headers).toMatchObject({ Authorization: 'GeekAuth s1', 'User-Agent': TEST_BGG_USER_AGENT });
  });

  it('sends no reply when BGG doesn\'t say which post starts the thread (BGG refuses a reply to no post)', async () => {
    const { f, seen } = bggFetch();
    const bgg = realBggAsUser({ on: true, threads: null, mailTo: null }, NO_FIRST, f);
    expect(await bgg.reply(who, 4242, 'hi')).toMatchObject({ kind: 'failed' });
    expect(seen).toEqual([]);
  });

  it('a GeekMail is one mail to every name, with a copy kept in the sender\'s sent mail', async () => {
    const { f, seen } = bggFetch();
    const bgg = realBggAsUser({ on: true, threads: null, mailTo: null }, FIRST, f);
    await bgg.geekmail(who, ['Alice', 'Bob'], 'Day 2', withCcLine(['Alice', 'Bob'], 'Votes are in.'));
    const form = new URLSearchParams(seen[1]!.body);
    expect(form.get('touser')).toBe('Alice, Bob');
    expect(form.get('savecopy')).toBe('1');
    expect(form.get('body')).toBe('Cc: Alice, Bob\n\nVotes are in.');
  });

  it('keeps to the test limits: another thread or another person is refused before logging in', async () => {
    const { f, seen } = bggFetch();
    const bgg = realBggAsUser({ on: true, threads: new Set([1]), mailTo: new Set(['beowulf']) }, NO_FIRST, f);
    expect(await bgg.reply(who, 2, 'hi')).toMatchObject({ kind: 'failed', notAllowed: true });
    expect(await bgg.geekmail(who, ['Beowulf', 'Alice'], 's', 'b')).toMatchObject({ kind: 'failed', notAllowed: true });
    expect(seen).toEqual([]);
  });
});

describe('POST /api/games/:id/signup/post', () => {
  it('posts as the logged-in player, in the thread the procedure names, and keeps nothing', async () => {
    const { bgg, writes } = fakeBgg();
    const res = await post(app(bgg), '/api/games/5/signup/post', { message: '  I just signed up on Cassandra.  ', bggPassword: 'pw-typed' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(procCalls).toEqual([{ name: 'signup_post_thread', params: [PLAYER_ID, 5] }]);
    expect(writes).toEqual([{ kind: 'reply', who: { username: 'P1', password: 'pw-typed' }, args: [4242, 'I just signed up on Cassandra.'] }]);
    expect(setCookies(res)).toEqual({});
  });

  it('remember saves the password, encrypted, only once BGG took it', async () => {
    const sent = await post(app(fakeBgg().bgg), '/api/games/5/signup/post', { message: 'hi', bggPassword: 'pw-typed', remember: true });
    const saved = setCookies(sent)[BGG_COOKIE];
    expect(saved).toMatch(/^v2\./);
    expect(saved).not.toContain('pw-typed');
    const refused = await post(app(fakeBgg({ kind: 'failed', reason: 'no', login: true }).bgg), '/api/games/5/signup/post', {
      message: 'hi', bggPassword: 'wrong', remember: true,
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('bgg_login');
    expect(setCookies(refused)[BGG_COOKIE]).toBeUndefined();
  });

  it('uses the saved password when none is typed, and forgets it once BGG refuses it', async () => {
    const cookie = { [BGG_COOKIE]: encryptBggPassword(KEY, PLAYER_ID, 'pw-saved') };
    const { bgg, writes } = fakeBgg();
    expect((await post(app(bgg), '/api/games/5/signup/post', { message: 'hi' }, cookie)).statusCode).toBe(200);
    expect(writes[0]!.who).toEqual({ username: 'P1', password: 'pw-saved' });

    const refused = await post(app(fakeBgg({ kind: 'failed', reason: 'no', login: true }).bgg), '/api/games/5/signup/post', { message: 'hi' }, cookie);
    expect(refused.json().error).toBe('bgg_login');
    expect(setCookies(refused)[BGG_COOKIE]).toBe('');
  });

  it('no password typed or saved asks for one, and BGG is never asked', async () => {
    const { bgg, writes } = fakeBgg();
    const res = await post(app(bgg), '/api/games/5/signup/post', { message: 'hi' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('bgg_password_needed');
    expect(writes).toEqual([]);
  });

  it.each([
    [{ kind: 'off' } as const, 409, 'bgg_off'],
    [{ kind: 'failed', reason: 'x', notAllowed: true } as const, 409, 'bgg_not_allowed'],
    [{ kind: 'failed', reason: 'BGG answered 400' } as const, 502, 'bgg_error'],
    [{ kind: 'unknown', reason: 'no answer in time' } as const, 502, 'bgg_unknown'],
  ])('BGG\'s answer %j is %i %s', async (result, status, code) => {
    const res = await post(app(fakeBgg(result).bgg), '/api/games/5/signup/post', { message: 'hi', bggPassword: 'pw' });
    expect(res.statusCode).toBe(status);
    expect(res.json().error).toBe(code);
  });

  it('a procedure refusal answers before anything goes to BGG', async () => {
    const { ProcRefusal } = await import('../../src/db/callProc.ts');
    procAnswer = () => {
      throw new ProcRefusal('signup_post_thread', 'not_signed_up');
    };
    const { bgg, writes } = fakeBgg();
    const res = await post(app(bgg), '/api/games/5/signup/post', { message: 'hi', bggPassword: 'pw' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('not_signed_up');
    expect(writes).toEqual([]);
  });
});

describe('POST /api/games/:id/geekmail', () => {
  it('one mail to the names the procedure gives, with the Cc line, as the moderator', async () => {
    const { bgg, writes } = fakeBgg();
    const res = await post(app(bgg), '/api/games/5/geekmail', { subject: ' Day 2 ', message: 'Votes are in.', aliveOnly: true, bggPassword: 'pw' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ sentTo: 3 });
    expect(procCalls).toEqual([{ name: 'game_mail_recipients', params: [PLAYER_ID, 5, 1] }]);
    expect(writes).toEqual([
      {
        kind: 'geekmail',
        who: { username: 'P1', password: 'pw' },
        args: [['Alice', 'Bob', 'Co Mod'], 'Day 2', 'Cc: Alice, Bob, Co Mod\n\nVotes are in.'],
      },
    ]);
  });

  it('nobody to send to is 409, and BGG is never asked', async () => {
    procAnswer = () => [];
    const { bgg, writes } = fakeBgg();
    const res = await post(app(bgg), '/api/games/5/geekmail', { subject: 's', message: 'm', aliveOnly: false, bggPassword: 'pw' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('no_recipients');
    expect(writes).toEqual([]);
  });

  it('the recipients list for the form, living only with alive=1', async () => {
    const a = app(fakeBgg().bgg);
    const res = await a.inject({ method: 'GET', url: '/api/games/5/geekmail/recipients?alive=1', headers: { cookie: 'who=player' } });
    expect(res.json()).toEqual({ names: ['Alice', 'Bob', 'Co Mod'] });
    expect(procCalls).toEqual([{ name: 'game_mail_recipients', params: [PLAYER_ID, 5, 1] }]);
  });
});

describe('the limits', () => {
  it('5 tries in 10 minutes per person, both writes together; then 429 with how long to wait', async () => {
    const a = app(fakeBgg({ kind: 'failed', reason: 'no', login: true }).bgg);
    for (let i = 0; i < 3; i++) expect((await post(a, '/api/games/5/signup/post', { message: 'hi', bggPassword: `guess${i}` })).statusCode).toBe(400);
    for (let i = 0; i < 2; i++) {
      expect((await post(a, '/api/games/5/geekmail', { subject: 's', message: 'm', aliveOnly: false, bggPassword: 'x' })).statusCode).toBe(400);
    }
    const sixth = await post(a, '/api/games/5/signup/post', { message: 'hi', bggPassword: 'guess6' });
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json().error).toBe('too_many');
    expect(Number(sixth.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('a try counts once the window has moved past it', () => {
    let now = 0;
    const limit = new TryLimit(2, 1000, () => now);
    expect(limit.take(1)).toBe(0);
    now = 500;
    expect(limit.take(1)).toBe(0);
    expect(limit.take(1)).toBe(500);
    expect(limit.take(2)).toBe(0);
    now = 1001;
    expect(limit.take(1)).toBe(0);
  });
});

describe('GET /api/me/bgg-password', () => {
  it('says whether this browser holds a BGG password for you (another account\'s cookie doesn\'t count)', async () => {
    const a = app(fakeBgg().bgg);
    const ask = (cookie: string) => a.inject({ method: 'GET', url: '/api/me/bgg-password', headers: { cookie: `who=player${cookie}` } });
    expect((await ask('')).json()).toEqual({ saved: false });
    expect((await ask(`; ${BGG_COOKIE}=${encryptBggPassword(KEY, PLAYER_ID, 'pw')}`)).json()).toEqual({ saved: true });
    expect((await ask(`; ${BGG_COOKIE}=${encryptBggPassword(KEY, 99, 'pw')}`)).json()).toEqual({ saved: false });
  });
});
