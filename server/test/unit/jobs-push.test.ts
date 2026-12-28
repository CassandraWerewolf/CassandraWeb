// Web Push without a database or a push service: the address guard, what a
// notification says (never the room's name, the poster or the words), where
// it opens, the sender round's flow with callProc stubbed and a fake
// transport (answers, 429 back-off, a restart resuming from the saved
// place), deadline reminders across a clock change, the VAPID settings and
// the real transport's mapping with web-push mocked. Who is told about a
// message (the 2-minute wait, read pointers, one notice per unread spell,
// mentions) is SQL: test/db/push.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls: { name: string; params: unknown[] }[] = [];
let answers: Record<string, (params: unknown[]) => unknown[]> = {};
vi.mock('../../src/db/callProc.ts', () => ({
  callProc: async (_account: string, name: string, params: unknown[] = []) => {
    calls.push({ name, params });
    const answer = answers[name];
    if (!answer) throw new Error(`no stub for ${name}`);
    return answer(params);
  },
}));

const sent: { subscription: unknown; payload: unknown; options: Record<string, unknown> }[] = [];
let webPushAnswer: () => Promise<unknown> = async () => ({ statusCode: 201 });
vi.mock('web-push', () => ({
  sendNotification: async (subscription: unknown, payload: unknown, options: Record<string, unknown>) => {
    sent.push({ subscription, payload, options });
    return webPushAnswer();
  },
}));

const { checkSubscription, cleanLabel, pushEndpointAllowed, pushKey } = await import('../../src/push/subscription.ts');
const { messagePayload, pushPath, pushRound, reminderText, TEST_TEXT, webPushTransport } = await import('../../src/jobs/push.ts');
const { vapidFromEnv } = await import('../../src/jobs/cli.ts');
const { runService } = await import('../../src/jobs/service.ts');
type PushTarget = import('../../src/jobs/push.ts').PushTarget;
type PushOptions = import('../../src/jobs/push.ts').PushOptions;
type PushResult = import('../../src/jobs/push.ts').PushResult;

const P256DH = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 3)]).toString('base64url');
const AUTH = Buffer.alloc(16, 5).toString('base64url');

beforeEach(() => {
  calls.length = 0;
  sent.length = 0;
  answers = {};
  webPushAnswer = async () => ({ statusCode: 201 });
});

describe('the subscription guard', () => {
  it('takes https addresses on the push services only', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc:APA91b',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
      'https://web.push.apple.com/QGuQyavXutnMH',
      'https://wns2-par02p.notify.windows.com/w/?token=BQYAAA',
    ]) {
      expect(pushEndpointAllowed(ok), ok).toBe(true);
    }
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/abc', // not https
      'https://169.254.169.254/latest/meta-data', // a private address
      'https://127.0.0.1/x',
      'https://localhost/x',
      'https://fcm.googleapis.com.evil.example/x', // another host
      'https://evilpush.apple.com/x', // not under .push.apple.com
      'https://push.apple.com/x',
      'https://fcm.googleapis.com:8443/x', // another port
      'https://user:pw@fcm.googleapis.com/x',
      'https://fcm.googleapis.com/a b',
      `https://fcm.googleapis.com/${'x'.repeat(1000)}`, // too long
      'not a url',
    ]) {
      expect(pushEndpointAllowed(bad), bad).toBe(false);
    }
  });

  it('keys must decode to exactly 65 bytes (a P-256 point) and 16 bytes; padding and standard base64 are tidied', () => {
    const ep = 'https://fcm.googleapis.com/fcm/send/x';
    expect(checkSubscription(ep, { p256dh: P256DH, auth: AUTH })).toEqual({ endpoint: ep, p256dh: P256DH, auth: AUTH });
    const padded = Buffer.alloc(16, 0xfb).toString('base64');
    expect(pushKey(padded, 16)).toBe(Buffer.alloc(16, 0xfb).toString('base64url'));
    expect(checkSubscription(ep, { p256dh: P256DH.slice(0, -2), auth: AUTH })).toBeNull();
    expect(checkSubscription(ep, { p256dh: P256DH, auth: `${AUTH}AA` })).toBeNull();
    expect(checkSubscription(ep, { p256dh: Buffer.alloc(65, 3).toString('base64url'), auth: AUTH })).toBeNull(); // not 0x04 first
    expect(checkSubscription(ep, { p256dh: '!!', auth: AUTH })).toBeNull();
    expect(checkSubscription('https://example.com/x', { p256dh: P256DH, auth: AUTH })).toBeNull();
  });

  it('cleans a device label', () => {
    expect(cleanLabel(' Chrome\u0000 on\n Mac ')).toBe('Chrome on Mac');
    expect(cleanLabel('\u0007')).toBeNull();
    expect(cleanLabel(undefined)).toBeNull();
    expect(cleanLabel('x'.repeat(150))).toHaveLength(100);
  });
});

/** A push_message_targets row, with columns a careless procedure might add (they must never reach a payload). */
const messageRow = (over: Record<string, unknown> = {}) => ({
  id: 7, user_id: 70, endpoint: 'https://fcm.googleapis.com/fcm/send/seven', p256dh: P256DH, auth: AUTH, app: 'desktop',
  notice: 'message', game_id: 34, game_title: 'Moon Game', thread_id: 9034, room_id: 12, root_id: null,
  room_name: 'Wolf chat', message: 'kill the seer tonight', poster: 'Alpha Wolf', ...over,
});

describe('what a notification says and where it opens', () => {
  it('names the game only: never the room, the poster or the words', () => {
    for (const notice of ['message', 'mention', 'thread'] as const) {
      const p = messagePayload(messageRow({ notice, root_id: notice === 'thread' ? 99 : null }) as never);
      const text = JSON.stringify(p);
      expect(Object.keys(p).sort()).toEqual(['body', 'path', 'tag', 'title']);
      expect(text).not.toMatch(/Wolf chat|kill the seer|Alpha Wolf/);
      expect(p.body).toContain('Moon Game');
    }
    expect(messagePayload(messageRow() as never)).toEqual({ title: 'Cassandra', body: 'New messages in Moon Game', path: '/game/9034/chat/12', tag: 'room-12' });
    expect(messagePayload(messageRow({ notice: 'mention' }) as never).body).toBe('You were mentioned in Moon Game');
    expect(messagePayload(messageRow({ notice: 'thread', root_id: 99, app: 'mobile' }) as never)).toEqual({
      title: 'Cassandra', body: 'New thread replies in Moon Game', path: '/m/chat/12?thread=99', tag: 'thread-99',
    });
  });

  it('opens a path on our own site, in the device\'s app', () => {
    expect(pushPath('desktop')).toBe('/');
    expect(pushPath('desktop', { threadId: 5 })).toBe('/game/5');
    expect(pushPath('desktop', { threadId: 5, roomId: 6, rootId: 7 })).toBe('/game/5/chat/6?thread=7');
    expect(pushPath('desktop', { threadId: null, roomId: 6 })).toBe('/');
    expect(pushPath('mobile')).toBe('/m/');
    expect(pushPath('mobile', { threadId: 5 })).toBe('/m/');
    expect(pushPath('mobile', { roomId: 6 })).toBe('/m/chat/6');
  });

  it('a reminder: the same words for everyone; "in N minutes" only when late', () => {
    expect(reminderText('day', 'Moon Game', 3600)).toBe('Dusk in Moon Game in 1 hour');
    expect(reminderText('night', 'Moon Game', 3300)).toBe('Dawn in Moon Game in 1 hour');
    expect(reminderText('night', 'Moon Game', 1800)).toBe('Dawn in Moon Game in 30 minutes');
    expect(reminderText('day', 'Moon Game', 20)).toBe('Dusk in Moon Game in 1 minute');
  });
});

/** A fake transport: records each send and answers from `answer`. */
function fakeTransport(answer: (t: PushTarget) => PushResult = () => ({ ok: true })) {
  const log: { id: number; payload: Record<string, unknown>; options: PushOptions }[] = [];
  const transport = async (t: PushTarget, payload: string, options: PushOptions) => {
    log.push({ id: t.id, payload: JSON.parse(payload) as Record<string, unknown>, options });
    return answer(t);
  };
  return { transport, log };
}

const quiet = () => ({ push_tests_due: () => [], push_events_due: () => [], push_deadline_games: () => [] });
const at = (iso: string) => () => Temporal.Instant.from(iso);

describe('a sender round', () => {
  it('sends the tests, then each due message\'s devices, then moves the saved place', async () => {
    const { transport, log } = fakeTransport();
    answers = {
      ...quiet(),
      push_tests_due: () => [{ id: 1, user_id: 10, endpoint: 'https://fcm.googleapis.com/fcm/send/one', p256dh: P256DH, auth: AUTH, app: 'mobile' }],
      push_events_due: () => [
        { event_id: 500, message_id: 50, scan_to: 520 },
        { event_id: 510, message_id: 51, scan_to: 520 },
        { event_id: null, message_id: null, scan_to: 520 },
      ],
      push_message_targets: ([, event]) => (event === 500 ? [messageRow(), messageRow({ id: 8, notice: 'mention' })] : []),
      push_sent: () => [],
      push_cursor_set: () => [],
    };
    const lines: string[] = [];
    const r = await pushRound({ transport, log: (l) => lines.push(l) })();
    expect(r).toMatchObject({ sent: 3, messages: 2, failed: 0, deleted: 0 });
    expect(log.map((s) => [s.id, s.payload.body, s.options])).toEqual([
      [1, TEST_TEXT, { ttl: 300, topic: 'test' }],
      [7, 'New messages in Moon Game', { ttl: 3600, topic: 'room-12' }],
      [8, 'You were mentioned in Moon Game', { ttl: 3600, topic: 'room-12' }],
    ]);
    expect(log[0]!.payload.path).toBe('/m/');
    // The procedure's row had the room's name, the poster and the words: none reach a payload.
    expect(JSON.stringify(log)).not.toMatch(/Wolf chat|kill the seer|Alpha Wolf|fcm\.googleapis/);
    expect(calls.filter((c) => c.name === 'push_message_targets').map((c) => c.params)).toEqual([['push', 500, 50], ['push', 510, 51]]);
    expect(calls.filter((c) => c.name === 'push_sent').map((c) => c.params)).toEqual([[1], [7], [8]]);
    expect(calls.at(-2)).toEqual({ name: 'push_cursor_set', params: ['push', 520] });
    expect(lines).toEqual(['[push] 3 sent, 0 held (429), 0 failed, 0 devices deleted']);
    expect(lines.join('')).not.toContain('fcm.googleapis.com');
  });

  it('nothing new: no cursor move and no log line', async () => {
    const lines: string[] = [];
    answers = quiet();
    await pushRound({ transport: fakeTransport().transport, log: (l) => lines.push(l) })();
    expect(calls.map((c) => c.name)).toEqual(['push_tests_due', 'push_events_due', 'push_deadline_games']);
    expect(lines).toEqual([]);
  });

  it('404 and 410 delete the device; other failures count; the log names subscription ids only', async () => {
    const status: Record<number, number | null> = { 1: 404, 2: 410, 3: 500, 4: null };
    const { transport } = fakeTransport((t) => ({ ok: false, status: status[t.id] === undefined ? 500 : status[t.id]!, retryAfter: null }));
    const targets = [1, 2, 3, 4].map((id) => ({ id, user_id: 10, endpoint: `https://fcm.googleapis.com/fcm/send/secret-${id}`, p256dh: P256DH, auth: AUTH, app: 'desktop' }));
    answers = {
      ...quiet(),
      push_tests_due: () => targets,
      push_failed: ([id, gone]) => [{ deleted: gone === 1 || id === 3 ? 1 : 0 }],
    };
    const lines: string[] = [];
    const r = await pushRound({ transport, log: (l) => lines.push(l) })();
    expect(calls.filter((c) => c.name === 'push_failed').map((c) => c.params)).toEqual([[1, 1], [2, 1], [3, 0], [4, 0]]);
    expect(r).toMatchObject({ sent: 0, deleted: 3, failed: 2 });
    expect(lines).toContain('[push] sub 1: 404, deleted');
    expect(lines).toContain('[push] sub 4: no answer');
    expect(lines.join('\n')).not.toContain('secret');
  });

  it('a 429 pauses that push service (Retry-After, else a minute): what falls in the pause is dropped, other services go on', async () => {
    let now = Temporal.Instant.from('2026-12-25T12:00:00Z');
    let first = true;
    const { transport, log } = fakeTransport((t) => {
      if (t.endpoint.includes('fcm') && first) {
        first = false;
        return { ok: false, status: 429, retryAfter: 30 };
      }
      return { ok: true };
    });
    const fcm = (id: number) => ({ id, user_id: 10, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, p256dh: P256DH, auth: AUTH, app: 'desktop' });
    const moz = { id: 9, user_id: 11, endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/x', p256dh: P256DH, auth: AUTH, app: 'desktop' };
    answers = { ...quiet(), push_tests_due: () => [fcm(1), fcm(2), moz], push_sent: () => [] };
    const round = pushRound({ transport, log: () => {}, now: () => now });
    const r1 = await round();
    expect(log.map((s) => s.id)).toEqual([1, 9]);
    expect(r1).toMatchObject({ sent: 1, held: 2 });
    expect(calls.some((c) => c.name === 'push_failed')).toBe(false);

    now = now.add({ seconds: 20 });
    await round();
    expect(log.map((s) => s.id)).toEqual([1, 9, 9]);
    now = now.add({ seconds: 11 });
    await round();
    expect(log.map((s) => s.id)).toEqual([1, 9, 9, 1, 2, 9]);
  });

  it('after a restart it resumes from the saved place: nothing repeated, nothing skipped', async () => {
    // The database: the saved place, moved by push_message_targets itself.
    let place = 100;
    let down = false;
    const events = [101, 102, 103];
    answers = {
      ...quiet(),
      push_events_due: () => [
        ...events.filter((e) => e > place).map((e) => ({ event_id: e, message_id: e - 100, scan_to: 103 })),
        { event_id: null, message_id: null, scan_to: 103 },
      ],
      push_message_targets: ([, event]) => {
        if (event === 102 && down) throw new Error('database down');
        if (Number(event) <= place) return [];
        place = Number(event);
        return [messageRow({ id: Number(event) })];
      },
      push_sent: () => [],
      push_cursor_set: ([, to]) => {
        place = Math.max(place, Number(to));
        return [];
      },
    };
    const before = fakeTransport();
    down = true;
    await expect(pushRound({ transport: before.transport, log: () => {} })()).rejects.toThrow('database down');
    expect(before.log.map((s) => s.id)).toEqual([101]);
    expect(place).toBe(101);

    down = false;
    const after = fakeTransport(); // a new service: nothing kept in memory
    await pushRound({ transport: after.transport, log: () => {} })();
    expect(after.log.map((s) => s.id)).toEqual([102, 103]);
    expect(place).toBe(103);
  });
});

/** A push_deadline_games row: a standard game with its dusk at 18:00 and dawn at 09:00 (Central). */
const game = (over: Record<string, unknown> = {}) => ({
  id: 34, title: 'Moon Game', phase: 'day', day: 2, deadline_speed: 'Standard', lynch_time: '18:00:00', na_deadline: '09:00:00',
  day_length: null, night_length: null, automod_nextdeadline: null, automod_phase_change: null, dusk_days: null, parent_times: null, ...over,
});
const reminderRow = { id: 5, user_id: 50, endpoint: 'https://fcm.googleapis.com/fcm/send/five', p256dh: P256DH, auth: AUTH, app: 'desktop', game_id: 34, game_title: 'Moon Game', thread_id: 9034 };

describe('deadline reminders', () => {
  it('an hour before dusk, once: the database records it, so a second round sends nothing', async () => {
    let claimed = false;
    answers = {
      ...quiet(),
      push_deadline_games: () => [game()],
      push_reminder_targets: () => {
        if (claimed) return [];
        claimed = true;
        return [reminderRow];
      },
      push_sent: () => [],
    };
    const { transport, log } = fakeTransport();
    // 18:00 CST is 00:00 UTC the next day.
    const round = pushRound({ transport, log: () => {}, now: at('2026-12-25T23:00:00Z') });
    await round();
    await round();
    expect(calls.filter((c) => c.name === 'push_reminder_targets').map((c) => c.params)).toEqual([[34, 2, 'day'], [34, 2, 'day']]);
    expect(log).toEqual([
      { id: 5, payload: { title: 'Cassandra', body: 'Dusk in Moon Game in 1 hour', path: '/game/9034', tag: 'game-34' }, options: { ttl: 3600, topic: 'game-34' } },
    ]);
  });

  it('not earlier than an hour, and not once the deadline has passed', async () => {
    answers = { ...quiet(), push_deadline_games: () => [game()], push_reminder_targets: () => [reminderRow] };
    await pushRound({ transport: fakeTransport().transport, log: () => {}, now: at('2026-12-25T22:59:00Z') })();
    await pushRound({ transport: fakeTransport().transport, log: () => {}, now: at('2026-12-26T00:00:30Z') })();
    expect(calls.some((c) => c.name === 'push_reminder_targets')).toBe(false);
  });

  it('across the spring clock change: dawn at 09:00 is 14:00 UTC that Sunday, not 15:00', async () => {
    // US daylight saving starts Sunday, March 14, 2027 at 2 AM.
    answers = { ...quiet(), push_deadline_games: () => [game({ phase: 'night', day: 3 })], push_reminder_targets: () => [reminderRow], push_sent: () => [] };
    const early = fakeTransport();
    await pushRound({ transport: early.transport, log: () => {}, now: at('2027-03-14T12:59:00Z') })();
    expect(early.log).toEqual([]);
    const due = fakeTransport();
    await pushRound({ transport: due.transport, log: () => {}, now: at('2027-03-14T13:30:00Z') })();
    expect(due.log.map((s) => [s.payload.body, s.options.ttl])).toEqual([['Dawn in Moon Game in 30 minutes', 1800]]);
    expect(calls.filter((c) => c.name === 'push_reminder_targets').map((c) => c.params)).toEqual([[34, 3, 'night']]);
  });

  it('a game with no times is skipped', async () => {
    answers = { ...quiet(), push_deadline_games: () => [game({ lynch_time: null, na_deadline: null })] };
    await pushRound({ transport: fakeTransport().transport, log: () => {}, now: at('2026-12-25T23:00:00Z') })();
    expect(calls.some((c) => c.name === 'push_reminder_targets')).toBe(false);
  });
});

describe('the VAPID settings and the real transport', () => {
  const pub = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 8)]).toString('base64url');
  const priv = Buffer.alloc(32, 6).toString('base64url');

  it('off with neither key; refused with one, or a key of the wrong size; on with both', () => {
    expect(vapidFromEnv({})).toEqual({ keys: null, why: expect.stringContaining('Web Push is off') });
    expect(() => vapidFromEnv({ CASSY_VAPID_PUBLIC_KEY: pub })).toThrow('needs both');
    expect(() => vapidFromEnv({ CASSY_VAPID_PUBLIC_KEY: pub, CASSY_VAPID_PRIVATE_KEY: 'abc' })).toThrow('CASSY_VAPID_PRIVATE_KEY must be');
    expect(() => vapidFromEnv({ CASSY_VAPID_PUBLIC_KEY: 'abc', CASSY_VAPID_PRIVATE_KEY: priv })).toThrow('CASSY_VAPID_PUBLIC_KEY must be');
    expect(vapidFromEnv({ CASSY_VAPID_PUBLIC_KEY: pub, CASSY_VAPID_PRIVATE_KEY: `${priv}\n` })).toEqual({
      keys: { publicKey: pub, privateKey: priv, subject: 'https://cassandrawerewolf.com' },
      why: 'Web Push is on',
    });
  });

  const target: PushTarget = { id: 3, userId: 30, endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: P256DH, auth: AUTH, app: 'desktop' };
  const vapid = { publicKey: pub, privateKey: priv, subject: 'https://cassandrawerewolf.com' };

  it('passes the keys, time to live and topic on each send', async () => {
    expect(await webPushTransport(vapid)(target, '{"a":1}', { ttl: 60, topic: 'room-1' })).toEqual({ ok: true });
    expect(sent).toEqual([{
      subscription: { endpoint: target.endpoint, keys: { p256dh: P256DH, auth: AUTH } },
      payload: '{"a":1}',
      options: { vapidDetails: vapid, TTL: 60, topic: 'room-1', urgency: 'normal', timeout: 10_000 },
    }]);
  });

  it('turns a refusal into its status and Retry-After, and a network failure into no status', async () => {
    webPushAnswer = async () => {
      throw Object.assign(new Error('Received unexpected response code'), { statusCode: 429, headers: { 'retry-after': '30' }, endpoint: target.endpoint });
    };
    expect(await webPushTransport(vapid)(target, '{}', { ttl: 60, topic: 't' })).toEqual({ ok: false, status: 429, retryAfter: 30 });
    webPushAnswer = async () => {
      throw new Error('getaddrinfo ENOTFOUND');
    };
    expect(await webPushTransport(vapid)(target, '{}', { ttl: 60, topic: 't' })).toEqual({ ok: false, status: null, retryAfter: null });
  });
});

describe('the push loop in the jobs service', () => {
  afterEach(() => vi.useRealTimers());

  it('runs beside the rounds; a failed round is logged and the loop goes on', async () => {
    answers = { collector_due_games: () => [] };
    const stop = new AbortController();
    const log: string[] = [];
    let rounds = 0;
    const run = runService({
      deps: { fetchThread: async () => null, scanVotes: async () => ({ updatedTally: null }), log: (l: string) => log.push(l) },
      signal: stop.signal, roundMs: 60_000, statsEveryMs: 0, pushMs: 2,
      push: async () => {
        if (++rounds === 2) throw new Error('push broke');
      },
    });
    await new Promise((r) => setTimeout(r, 40));
    stop.abort();
    await run;
    expect(rounds).toBeGreaterThan(2);
    expect(log).toContain('[push] round failed: push broke');
  });
});
