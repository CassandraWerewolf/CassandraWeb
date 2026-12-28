// The BGG write client against a fake BGG (a fetch that records each request
// and answers as told): no BGG traffic. Covers the login, the exact requests
// the old Perl made, how answers are sorted (sent, failed, unknown), the
// allow lists and the CASSY_BGG_WRITE switch.
import { describe, expect, it } from 'vitest';
import { TEST_BGG_USER_AGENT } from '../setup-bgg-agent.ts';
import {
  BGG_ARTICLE_URL,
  BGG_GEEKMAIL_URL,
  BGG_LOGIN_URL,
  BGG_THREAD_URL,
  BggWriter,
  bggWriterFromEnv,
  LOGIN_RETRY_MS,
  postIdFromAnswer,
  sessionIdFrom,
  loginCookies,
  threadIdFromAnswer,
} from '../../src/bgg/write.ts';
import { setBggUserAgent } from '../../src/bgg/client.ts';

interface Seen {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}

type Reply = Response | Error | ((req: Seen) => Response | Error);

const CREDS = { username: 'Cassandra Test', password: 'pw-secret-1' };

/** A fake BGG: answers in order from `script` per URL kind (login, article, thread, mail). */
function fakeBgg(script: { login?: Reply[]; article?: Reply[]; thread?: Reply[]; mail?: Reply[] }) {
  const seen: Seen[] = [];
  const queues = { login: [...(script.login ?? [])], article: [...(script.article ?? [])], thread: [...(script.thread ?? [])], mail: [...(script.mail ?? [])] };
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const req: Seen = {
      url,
      method: String(init?.method ?? 'GET'),
      headers: { ...(init?.headers as Record<string, string>) },
      body: String(init?.body ?? ''),
    };
    seen.push(req);
    expect(init?.redirect).toBe('manual');
    const kind =
      url === BGG_LOGIN_URL ? 'login' : url.startsWith(BGG_ARTICLE_URL) ? 'article' : url === BGG_THREAD_URL ? 'thread' : url === BGG_GEEKMAIL_URL ? 'mail' : null;
    if (!kind) throw new Error(`unexpected URL ${url}`);
    const next = queues[kind].shift();
    if (!next) throw new Error(`no answer scripted for ${kind}`);
    const r = typeof next === 'function' ? next(req) : next;
    if (r instanceof Error) throw r;
    return r;
  };
  return { seen, fetchImpl };
}

const loggedIn = () => {
  const headers = new Headers();
  for (const c of ['bggusername=Cassandra; Path=/', 'bggpassword=hashed; Path=/', 'SessionID=abc123; Path=/; HttpOnly', 'old=deleted; expires=Thu, 01 Jan 1970'])
    headers.append('set-cookie', c);
  return new Response('{}', { status: 200, headers });
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const writer = (fetchImpl: typeof fetch, extra: ConstructorParameters<typeof BggWriter>[1] = {}) =>
  new BggWriter(CREDS, { fetch: fetchImpl, gapMs: 0, ...extra });
const connRefused = () => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });

describe('the BGG write client', () => {
  it('logs in once with JSON credentials and replies with the GeekAuth token, as the Perl did', async () => {
    const bgg = fakeBgg({ login: [loggedIn()], article: [json({ id: '900001' }), json({ id: 900002 })] });
    const w = writer(bgg.fetchImpl);
    expect(await w.reply(55, 700, 'Hello & [b]bold[/b]')).toEqual({ kind: 'sent', status: 200, postId: 900001 });
    expect(await w.reply(55, null, 'again')).toEqual({ kind: 'sent', status: 200, postId: 900002 });
    const [login, reply, reply2] = bgg.seen;
    expect(login).toMatchObject({ url: BGG_LOGIN_URL, method: 'POST' });
    expect(login!.headers).toEqual({ 'User-Agent': TEST_BGG_USER_AGENT, 'Content-Type': 'application/json', Referer: 'https://boardgamegeek.com/' });
    expect(JSON.parse(login!.body)).toEqual({ credentials: { username: CREDS.username, password: CREDS.password } });
    expect(reply).toMatchObject({ url: BGG_ARTICLE_URL, method: 'POST' });
    expect(reply!.headers).toEqual({
      'User-Agent': TEST_BGG_USER_AGENT,
      'Content-Type': 'application/x-www-form-urlencoded',
      Referer: 'https://boardgamegeek.com/',
      Authorization: 'GeekAuth abc123',
    });
    expect(Object.fromEntries(new URLSearchParams(reply!.body))).toEqual({ rollsEnabled: '0', threadid: '55', replytoid: '700', body: 'Hello & [b]bold[/b]' });
    expect(new URLSearchParams(reply2!.body).has('replytoid')).toBe(false);
    expect(bgg.seen).toHaveLength(3);
    // The password goes only into the login's body.
    for (const r of bgg.seen.slice(1)) expect(JSON.stringify(r)).not.toContain(CREDS.password);
  });

  it('edits with a JSON PATCH and sends GeekMail as a form, with BGG\'s GeekMail referer', async () => {
    const bgg = fakeBgg({ login: [loggedIn()], article: [json({ id: 42 })], mail: [new Response('<html>ok</html>')] });
    const w = writer(bgg.fetchImpl);
    expect(await w.edit(42, 55, 'new list')).toEqual({ kind: 'sent', status: 200, postId: null });
    expect(await w.geekmail(['Mod A', 'Mod B'], 'Subject', 'Body', true)).toEqual({ kind: 'sent', status: 200, postId: null });
    const [, edit, mail] = bgg.seen;
    expect(edit).toMatchObject({ url: `${BGG_ARTICLE_URL}/42`, method: 'PATCH' });
    expect(edit!.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(edit!.body)).toEqual({ rollsEnabled: 0, body: 'new list' });
    expect(mail).toMatchObject({ url: BGG_GEEKMAIL_URL, method: 'POST' });
    expect(mail!.headers).toMatchObject({ Referer: 'https://boardgamegeek.com/geekmail', Authorization: 'GeekAuth abc123', 'User-Agent': TEST_BGG_USER_AGENT });
    expect(Object.fromEntries(new URLSearchParams(mail!.body))).toEqual({
      action: 'save', B1: 'Send', touser: 'Mod A, Mod B', subject: 'Subject', body: 'Body', savecopy: '1',
    });
  });

  it('logs in again once after a 401 or 403, then tries the write again', async () => {
    const bgg = fakeBgg({
      login: [loggedIn(), new Response('{}', { headers: { 'set-cookie': 'SessionID=fresh9; Path=/' } })],
      article: [new Response('', { status: 401 }), json({ id: 7 })],
    });
    expect(await writer(bgg.fetchImpl).reply(55, 1, 'x')).toMatchObject({ kind: 'sent', postId: 7 });
    expect(bgg.seen.map((r) => r.headers.Authorization ?? 'login')).toEqual(['login', 'GeekAuth abc123', 'login', 'GeekAuth fresh9']);
  });

  it("a refused login fails the write without sending it, and isn't tried again for a while", async () => {
    let clock = 1_000_000;
    const bgg = fakeBgg({ login: [new Response('{"errors":["bad"]}', { status: 401 }), loggedIn()], article: [json({ id: 3 })] });
    const w = writer(bgg.fetchImpl, { now: () => clock });
    expect(await w.reply(55, 1, 'x')).toEqual({ kind: 'failed', reason: 'BGG refused the login (401)', login: true });
    expect(await w.ready()).toBe(false);
    expect(bgg.seen).toHaveLength(1);
    clock += LOGIN_RETRY_MS;
    expect(await w.ready()).toBe(true);
    expect(await w.reply(55, 1, 'x')).toMatchObject({ kind: 'sent' });
  });

  it('a 200 login without a SessionID cookie is a refusal too', async () => {
    const bgg = fakeBgg({ login: [new Response('{}')] });
    expect(await writer(bgg.fetchImpl).ready()).toBe(false);
  });

  it('sorts answers: 4xx and unreachable are failed (safe to retry); 5xx, redirects and time-outs are unknown', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    const reset = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
    const bgg = fakeBgg({
      login: [loggedIn()],
      article: [
        new Response('', { status: 400 }),
        new Response('', { status: 429 }),
        connRefused(),
        new Response('', { status: 502 }),
        new Response('', { status: 302, headers: { location: '/login' } }),
        timeout,
        reset,
      ],
    });
    const w = writer(bgg.fetchImpl);
    const results = [];
    for (let i = 0; i < 7; i++) results.push(await w.reply(55, 1, 'x'));
    expect(results).toEqual([
      { kind: 'failed', reason: 'BGG answered 400' },
      { kind: 'failed', reason: 'BGG answered 429' },
      { kind: 'failed', reason: "BGG couldn't be reached (ECONNREFUSED)" },
      { kind: 'unknown', reason: 'BGG answered 502' },
      { kind: 'unknown', reason: 'BGG answered 302 (a redirect)' },
      { kind: 'unknown', reason: 'no answer in time' },
      { kind: 'unknown', reason: 'the request broke off (ECONNRESET)' },
    ]);
  });

  it('a login BGG can\'t be reached for fails the write, and is tried again next time', async () => {
    const bgg = fakeBgg({ login: [connRefused(), loggedIn()], article: [json({ id: 1 })] });
    const w = writer(bgg.fetchImpl);
    expect(await w.reply(55, 1, 'x')).toEqual({ kind: 'failed', reason: "login: BGG couldn't be reached (ECONNREFUSED)", login: true });
    expect(await w.reply(55, 1, 'x')).toMatchObject({ kind: 'sent' });
  });

  it('the allow lists stop a write before anything is sent', async () => {
    const bgg = fakeBgg({ login: [loggedIn()], article: [json({ id: 1 })], mail: [new Response('ok')] });
    const w = writer(bgg.fetchImpl, { threads: new Set([55]), mailTo: new Set(['Beowulf']) });
    expect(await w.reply(56, 1, 'x')).toEqual({ kind: 'failed', reason: "thread 56 isn't allowed here (CASSY_BGG_WRITE_THREADS)", notAllowed: true });
    expect(await w.edit(9, 56, 'x')).toMatchObject({ kind: 'failed', notAllowed: true });
    expect(await w.geekmail(['beowulf', 'Other'], 's', 'b')).toMatchObject({ kind: 'failed', notAllowed: true });
    expect(bgg.seen).toHaveLength(0);
    expect(await w.reply(55, 1, 'x')).toMatchObject({ kind: 'sent' });
    expect(await w.geekmail(['BEOWULF'], 's', 'b')).toMatchObject({ kind: 'sent' });
  });

  it('writes go one at a time, at least the gap apart', async () => {
    let clock = 0;
    const waits: number[] = [];
    const bgg = fakeBgg({ login: [loggedIn()], article: [json({ id: 1 }), json({ id: 2 }), json({ id: 3 })] });
    const w = new BggWriter(CREDS, {
      fetch: bgg.fetchImpl, gapMs: 2000, now: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
    });
    const all = await Promise.all([w.reply(55, 1, 'a'), w.reply(55, 1, 'b'), w.reply(55, 1, 'c')]);
    expect(all.map((r) => (r.kind === 'sent' ? r.postId : null))).toEqual([1, 2, 3]);
    expect(bgg.seen.slice(1).map((r) => new URLSearchParams(r.body).get('body'))).toEqual(['a', 'b', 'c']);
    expect(waits).toEqual([2000, 2000]);
  });

  it('reads the post id and the session cookie', () => {
    expect(postIdFromAnswer('{"id":"123","body":"x"}')).toBe(123);
    expect(postIdFromAnswer('{"id":0}')).toBeNull();
    expect(postIdFromAnswer('not json')).toBeNull();
    expect(sessionIdFrom(['bggusername=x; Path=/', 'SessionID=ab-12_c; Path=/'])).toBe('ab-12_c');
    expect(sessionIdFrom(['SessionID=deleted; expires=Thu, 01 Jan 1970'])).toBeNull();
    expect(loginCookies(['a=1; Path=/', ' SessionID=x; HttpOnly', 'b=deleted; expires=Thu, 01 Jan 1970', 'junk'])).toBe('a=1; SessionID=x');
  });
});

describe('making a thread (the request BGG\'s own page sends; off by default)', () => {
  it('only in the forum CASSY_BGG_FORUM_ID names; nothing is sent otherwise', async () => {
    const bgg = fakeBgg({});
    expect(await writer(bgg.fetchImpl).createThread(7, 'S', 'B')).toMatchObject({ kind: 'failed', notAllowed: true });
    expect(await writer(bgg.fetchImpl, { threadForum: 8 }).createThread(7, 'S', 'B')).toMatchObject({ kind: 'failed', notAllowed: true });
    expect(bgg.seen).toHaveLength(0);
  });

  it('sends the JSON body to /api/thread with every login cookie, and reads the thread id', async () => {
    const answer = { type: 'thread', id: '3817355', href: '/thread/3817355/game-1-village' };
    const bgg = fakeBgg({ login: [loggedIn()], thread: [json(answer, 201)] });
    const w = writer(bgg.fetchImpl, { threadForum: 58 });
    expect(w.threadForum).toBe(58);
    expect(await w.createThread(58, 'Game 1: Village', 'Rules [b]here[/b]')).toEqual({ kind: 'sent', status: 201, postId: null, threadId: 3817355 });
    const req = bgg.seen[1]!;
    expect(req.url).toBe('https://boardgamegeek.com/api/thread');
    expect(req.method).toBe('POST');
    expect(JSON.parse(req.body)).toEqual({ subject: 'Game 1: Village', body: 'Rules [b]here[/b]', forumuid: '58', rollsEnabled: false });
    expect(req.headers).toMatchObject({
      'User-Agent': TEST_BGG_USER_AGENT,
      'Content-Type': 'application/json',
      Cookie: 'bggusername=Cassandra; bggpassword=hashed; SessionID=abc123',
      Origin: 'https://boardgamegeek.com',
    });
    expect(req.headers.Authorization).toBeUndefined();
  });

  it('a 201 that names no thread is sent, thread unknown (the outbox then asks an admin)', async () => {
    const bgg = fakeBgg({ login: [loggedIn()], thread: [json({ ok: true }, 201)] });
    expect(await writer(bgg.fetchImpl, { threadForum: 58 }).createThread(58, 'S', 'B')).toEqual({ kind: 'sent', status: 201, postId: null, threadId: null });
  });

  it('a refused session logs in once more and sends again, still as the cookie', async () => {
    const bgg = fakeBgg({
      login: [loggedIn(), loggedIn()],
      thread: [new Response('', { status: 401 }), json({ type: 'thread', id: '42', href: '/thread/42/x' }, 201)],
    });
    expect(await writer(bgg.fetchImpl, { threadForum: 58 }).createThread(58, 'S', 'B')).toMatchObject({ kind: 'sent', threadId: 42 });
    expect(bgg.seen.map((r) => r.url)).toEqual([BGG_LOGIN_URL, BGG_THREAD_URL, BGG_LOGIN_URL, BGG_THREAD_URL]);
    expect(bgg.seen[3]!.headers.Cookie).toBe('bggusername=Cassandra; bggpassword=hashed; SessionID=abc123');
  });

  it('sends nothing to BGG while no User-Agent is set', async () => {
    const bgg = fakeBgg({});
    setBggUserAgent(null);
    try {
      expect(await writer(bgg.fetchImpl, { threadForum: 58 }).createThread(58, 'S', 'B')).toMatchObject({ kind: 'failed' });
    } finally {
      setBggUserAgent(TEST_BGG_USER_AGENT);
    }
    expect(bgg.seen).toHaveLength(0);
  });

  it('reads only BGG\'s thread answer', () => {
    expect(threadIdFromAnswer('{"type":"thread","id":"3817355","href":"/thread/3817355/x"}')).toBe(3817355);
    expect(threadIdFromAnswer('{"type":"thread","id":3817355}')).toBe(3817355);
    expect(threadIdFromAnswer('{"type":"article","id":"900010"}')).toBeNull();
    expect(threadIdFromAnswer('{"threadid":"3300001"}')).toBeNull();
    expect(threadIdFromAnswer('{"type":"thread","id":"0"}')).toBeNull();
    expect(threadIdFromAnswer('not json')).toBeNull();
    expect(threadIdFromAnswer(null)).toBeNull();
  });
});

describe('the CASSY_BGG_WRITE switch', () => {
  const read = (env: Record<string, string>) => (name: string) => env[name] ?? null;

  it('is off unless CASSY_BGG_WRITE=on, and on needs a name and a password', () => {
    expect(bggWriterFromEnv({}, read({ BGG_PASSWORD: 'x' }))).toEqual({ writer: null, why: 'writing to BGG is off (CASSY_BGG_WRITE is not on)' });
    expect(bggWriterFromEnv({ CASSY_BGG_WRITE: 'yes', BGG_USERNAME: 'C' }, read({ BGG_PASSWORD: 'x' })).writer).toBeNull();
    const noPassword = bggWriterFromEnv({ CASSY_BGG_WRITE: 'on', BGG_USERNAME: 'C' }, read({}));
    expect(noPassword.writer).toBeNull();
    expect(noPassword.why).toMatch(/BGG_PASSWORD/);
    expect(bggWriterFromEnv({ CASSY_BGG_WRITE: 'on', BGG_USERNAME: 'C', CASSY_BGG_WRITE_THREADS: '12, x' }, read({ BGG_PASSWORD: 'x' })).writer).toBeNull();
  });

  it('turns on with the allow lists, and never says the name or password', () => {
    const on = bggWriterFromEnv(
      { CASSY_BGG_WRITE: 'on', BGG_USERNAME: 'Secret Name', CASSY_BGG_WRITE_THREADS: '12, 34', CASSY_BGG_MAIL_TO: 'Beowulf' },
      read({ BGG_PASSWORD: 'hunter22' }),
    );
    expect(on.writer).not.toBeNull();
    expect(on.writer!.allowsThread(34)).toBe(true);
    expect(on.writer!.allowsThread(35)).toBe(false);
    expect(on.writer!.allowsMail(['beowulf'])).toBe(true);
    expect(on.why).toBe('writing to BGG is on (threads 12, 34 only; GeekMail to 1 names only)');
    expect(on.why).not.toMatch(/Secret Name|hunter22/);
  });

  it('new threads need CASSY_BGG_CREATE_THREADS=on and a forum id', () => {
    const env = { CASSY_BGG_WRITE: 'on', BGG_USERNAME: 'C' };
    expect(bggWriterFromEnv(env, read({ BGG_PASSWORD: 'x' })).writer!.threadForum).toBeNull();
    expect(bggWriterFromEnv({ ...env, CASSY_BGG_FORUM_ID: '76' }, read({ BGG_PASSWORD: 'x' })).writer!.threadForum).toBeNull();
    const bad = bggWriterFromEnv({ ...env, CASSY_BGG_CREATE_THREADS: 'on' }, read({ BGG_PASSWORD: 'x' }));
    expect(bad).toEqual({ writer: null, why: 'CASSY_BGG_CREATE_THREADS is on, but CASSY_BGG_FORUM_ID is not a forum id' });
    const on = bggWriterFromEnv({ ...env, CASSY_BGG_CREATE_THREADS: 'on', CASSY_BGG_FORUM_ID: '76' }, read({ BGG_PASSWORD: 'x' }));
    expect(on.writer!.threadForum).toBe(76);
    expect(on.why).toBe('writing to BGG is on (new threads in forum 76)');
  });
});
