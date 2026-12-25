// The BGG outbox against the database (phase 6, step 6): the procedures
// bgg_actions_due, bgg_action_claim, bgg_password_claim, bgg_action_sent,
// _failed, _skipped, _unknown, bgg_outbox_counts, password_request_name and
// password_request; an outbox round of src/jobs/outbox.ts with a fake writer
// (no BGG); and POST /api/password-request. Test data: users 2019-2025,
// games 2018-2021 (fixtures.sql, the jobs section).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import type { BggWriter, WriteResult } from '../../src/bgg/write.ts';
import { hashPassword } from '../../src/auth/passwords.ts';
import { callProc } from '../../src/db/callProc.ts';
import { playerListText } from '../../src/jobs/bggTexts.ts';
import { outboxSender } from '../../src/jobs/outbox.ts';
import { errnoOf, rootQuery, useCallProc, withFixtures } from './helpers.ts';

const GAMES = [2018, 2019, 2020, 2021];
const NEW_NAMES = ['Jb Brandnew'];

async function clean() {
  await rootQuery(`DELETE FROM Bgg_actions WHERE game_id IN (${GAMES.join(',')}) OR user_id BETWEEN 2019 AND 2025
                    OR user_id IN (SELECT id FROM Users WHERE name IN (?))`, [NEW_NAMES]);
  await rootQuery('DELETE FROM Users WHERE name IN (?)', [NEW_NAMES]);
  await rootQuery('UPDATE Games SET player_list_id = NULL WHERE id = 2018');
  await rootQuery("DELETE FROM Auth_attempts WHERE kind IN ('signup', 'password_sent')");
}

/** Adds an outbox row as root (bgg_action_add has no account's grant); returns its id. */
async function add(kind: string, game: number | null, seat: number | null, user: number | null, extra = ''): Promise<number> {
  await rootQuery('CALL bgg_action_add(?, ?, ?, ?, NULL)', [kind, game, seat, user]);
  const [row] = await rootQuery<{ id: number }>('SELECT MAX(id) AS id FROM Bgg_actions');
  if (extra) await rootQuery(`UPDATE Bgg_actions SET ${extra} WHERE id = ?`, [row!.id]);
  return Number(row!.id);
}
const action = async (id: number) => (await rootQuery<Record<string, unknown>>('SELECT * FROM Bgg_actions WHERE id = ?', [id]))[0]!;
const due = async () =>
  (await callProc<{ id: number; kind: string; user_name: string | null }>('jobs', 'bgg_actions_due', [100000]))
    .filter((r) => r.user_name === null ? true : String(r.user_name).startsWith('Jb '))
    .map((r) => Number(r.id));
const claim = async (id: number) => (await callProc<Record<string, unknown>>('jobs', 'bgg_action_claim', [id]))[0];

describe.runIf(withFixtures)('the BGG outbox', () => {
  useCallProc();
  beforeEach(clean);
  afterAll(clean);

  it('bgg_actions_due: oldest first; not sent, given up, being sent, or waiting to try again', async () => {
    const a = await add('player_list', 2018, null, null);
    const b = await add('mail_player_joined', 2018, 201801, 2020);
    const later = await add('thread_replacement_wanted', 2019, 201901, 2023, 'next_try_at = NOW(3) + INTERVAL 5 MINUTE');
    const taken = await add('vote_counter_rules', 2019, null, null, 'sending_at = NOW(3)');
    const sent = await add('game_canceled', 2020, null, null, 'sending_at = NOW(3), sent_at = NOW(3)');
    const gone = await add('mail_player_left', 2018, null, 2021, 'gave_up_at = NOW(3)');
    const ready = await add('thread_replacement_withdrawn', 2019, 201901, 2023, 'next_try_at = NOW(3) - INTERVAL 1 MINUTE');
    const ids = await due();
    expect(ids.filter((id) => [a, b, later, taken, sent, gone, ready].includes(id))).toEqual([a, b, ready]);
    const rows = await callProc<{ id: number; user_name: string | null }>('jobs', 'bgg_actions_due', [100000]);
    expect(rows.find((r) => Number(r.id) === b)!.user_name).toBe('Jb Zed');
  });

  it('bgg_action_claim: takes a row once and returns what its text needs', async () => {
    const id = await add('mail_player_joined', 2018, 201801, 2020);
    const row = await claim(id);
    expect(row).toMatchObject({
      kind: 'mail_player_joined', game_id: 2018, seat_id: 201801, user_id: 2020, attempts: 1, title: 'Outbox signup', status: 'Sign-up',
      thread_id: 92018, player_list_id: null, user_name: 'Jb Zed', first_article: null,
      // Cassandra (306) moderates too but is never written to; names sorted.
      moderators: ['Jb Mod'], players: ['Jb Amy', 'Jb Zed'],
    });
    expect(Number(row!.list_post_unknown)).toBe(0);
    expect(await claim(id)).toBeUndefined();
    expect((await action(id)).sending_at).not.toBeNull();
  });

  it('stored text (migration 40): bgg_action_add_text keeps it; the claim returns it; it goes with its row', async () => {
    /** Adds a row with stored text as root; returns its id (the newest row, as add() does). */
    const addText = async (kind: string, user: number | null, subject: string | null, body: string) => {
      await rootQuery('CALL bgg_action_add_text(?, 2018, NULL, ?, ?, ?, NULL, @id)', [kind, user, subject, body]);
      const [row] = await rootQuery<{ id: number }>('SELECT MAX(id) AS id FROM Bgg_actions');
      return Number(row!.id);
    };
    const id = await addText('mail_user_text', 2020, 'Confirm', 'Body [b]x[/b]');
    expect(await claim(id)).toMatchObject({ kind: 'mail_user_text', user_name: 'Jb Zed', subject: 'Confirm', body: 'Body [b]x[/b]' });
    const id2 = await addText('thread_text', null, null, 'Dawn');
    expect(id2).toBeGreaterThan(id);
    expect(await claim(id2)).toMatchObject({ kind: 'thread_text', subject: null, body: 'Dawn' });
    // Ids-only rows have no text.
    expect(await claim(await add('player_list', 2018, null, null))).toMatchObject({ subject: null, body: null });
    await rootQuery('DELETE FROM Bgg_actions WHERE id IN (?, ?)', [id, id2]);
    expect(await rootQuery('SELECT * FROM Bgg_action_texts WHERE action_id IN (?, ?)', [id, id2])).toEqual([]);
  });

  it("bgg_action_thread_made: the game takes the new thread and queues its player list; only once; never another game's thread", async () => {
    await rootQuery('UPDATE Games SET thread_id = NULL WHERE id = 2018');
    try {
      await rootQuery("CALL bgg_action_add_text('thread_create', 2018, NULL, NULL, 'Game', 'Rules', NULL, @id)");
      const [row] = await rootQuery<{ id: number }>('SELECT MAX(id) AS id FROM Bgg_actions');
      const id = Number(row!.id);
      // Not taken yet: nothing happens.
      expect(await callProc('jobs', 'bgg_action_thread_made', [id, 95018, 950181])).toEqual([{ game_id: null, thread_set: 0 }]);
      expect(await claim(id)).toMatchObject({ kind: 'thread_create', thread_id: null, subject: 'Game', body: 'Rules' });
      // Another game's thread id is never taken.
      await rootQuery("CALL bgg_action_add_text('thread_create', 2018, NULL, NULL, 'Game', 'Rules', NULL, @id)");
      const [row2] = await rootQuery<{ id: number }>('SELECT MAX(id) AS id FROM Bgg_actions');
      const id2 = Number(row2!.id);
      await claim(id2);
      expect(await callProc('jobs', 'bgg_action_thread_made', [id2, 92019, 1])).toEqual([{ game_id: 2018, thread_set: 0 }]);
      expect((await action(id2)).sent_at).not.toBeNull();

      expect(await callProc('jobs', 'bgg_action_thread_made', [id, 95018, 950181])).toEqual([{ game_id: 2018, thread_set: 1 }]);
      expect((await rootQuery<{ thread_id: number }>('SELECT thread_id FROM Games WHERE id = 2018'))[0]!.thread_id).toBe(95018);
      expect(await action(id)).toMatchObject({ result_post_id: 950181 });
      expect(await rootQuery("SELECT id FROM Bgg_actions WHERE game_id = 2018 AND kind = 'player_list' AND sent_at IS NULL")).toHaveLength(1);
      // Once only.
      expect(await callProc('jobs', 'bgg_action_thread_made', [id, 95019, 1])).toEqual([{ game_id: null, thread_set: 0 }]);
    } finally {
      await rootQuery('UPDATE Games SET thread_id = 92018 WHERE id = 2018');
    }
  });

  it('a hand-over: the replaced player is the holder just before; the players are the current holders', async () => {
    const row = await claim(await add('thread_player_replaced', 2019, 201901, 2023));
    expect(row).toMatchObject({ user_name: 'Jb New', replaced_name: 'Jb Old', seat_alias: null, players: ['Jb New'], first_article: 201901, auto_vt: 'lhv', allow_nightfall: 'No' });
    // A hand-over undone before sending: no replaced player.
    const stale = await claim(await add('mail_player_replaced', 2019, 201901, 2024));
    expect(stale!.replaced_name).toBeNull();
  });

  it("the seat's alias, only when the game shows aliases and the alias isn't blank", async () => {
    try {
      await rootQuery("UPDATE Seats SET player_alias = 'Fox' WHERE id = 201901");
      expect((await claim(await add('thread_replacement_wanted', 2019, 201901, 2023)))!.seat_alias).toBeNull();
      await rootQuery("UPDATE Games SET alias_display = 'Public' WHERE id = 2019");
      const shown = await claim(await add('thread_player_replaced', 2019, 201901, 2023));
      expect(shown).toMatchObject({ seat_alias: 'Fox', user_name: 'Jb New', replaced_name: 'Jb Old' });
      await rootQuery("UPDATE Games SET alias_display = 'Private' WHERE id = 2019");
      expect((await claim(await add('mail_player_replaced', 2019, 201901, 2023)))!.seat_alias).toBe('Fox');
      await rootQuery("UPDATE Seats SET player_alias = '  ' WHERE id = 201901");
      expect((await claim(await add('mail_replacement_wanted', 2019, 201901, 2023)))!.seat_alias).toBeNull();
    } finally {
      await rootQuery("UPDATE Seats SET player_alias = NULL WHERE id = 201901");
      await rootQuery("UPDATE Games SET alias_display = 'None' WHERE id = 2019");
    }
  });

  it('a mail about a player who left: no seat, the name from the user', async () => {
    const row = await claim(await add('mail_player_left', 2018, null, 2025));
    expect(row).toMatchObject({ seat_id: null, user_name: 'Jb Spare', replaced_name: null });
  });

  it('an earlier player-list post with an unknown result is reported, so no second post is made', async () => {
    await add('player_list', 2018, null, null, 'sending_at = NOW(3)');
    const row = await claim(await add('player_list', 2018, null, null));
    expect(Number(row!.list_post_unknown)).toBe(1);
  });

  it('bgg_action_sent: a new player-list post becomes the game\'s; other replies leave it alone', async () => {
    const list = await add('player_list', 2018, null, null);
    await claim(list);
    await callProc('jobs', 'bgg_action_sent', [list, 77001]);
    expect(await action(list)).toMatchObject({ result_post_id: 77001, last_error: null });
    expect((await action(list)).sent_at).not.toBeNull();
    expect((await rootQuery<{ p: number }>('SELECT player_list_id AS p FROM Games WHERE id = 2018'))[0]!.p).toBe(77001);
    const other = await add('thread_replacement_wanted', 2018, 201801, 2020);
    await claim(other);
    await callProc('jobs', 'bgg_action_sent', [other, 77002]);
    expect((await rootQuery<{ p: number }>('SELECT player_list_id AS p FROM Games WHERE id = 2018'))[0]!.p).toBe(77001);
    // A row not taken can't be marked sent.
    const untaken = await add('vote_counter_rules', 2019, null, null);
    await callProc('jobs', 'bgg_action_sent', [untaken, 1]);
    expect((await action(untaken)).sent_at).toBeNull();
  });

  it('bgg_action_failed: try again later, or give up; a player-list edit with a newer one waiting is superseded', async () => {
    const r = await add('vote_counter_rules', 2019, null, null);
    await claim(r);
    await callProc('jobs', 'bgg_action_failed', [r, 'BGG answered 429', 5]);
    const [t] = await rootQuery<{ secs: number }>('SELECT TIMESTAMPDIFF(SECOND, NOW(3), next_try_at) AS secs FROM Bgg_actions WHERE id = ?', [r]);
    expect(Number(t!.secs)).toBeGreaterThan(240);
    expect(await action(r)).toMatchObject({ sending_at: null, sent_at: null, gave_up_at: null, last_error: 'BGG answered 429', attempts: 1 });
    await claim(r).catch(() => undefined);
    await rootQuery('UPDATE Bgg_actions SET sending_at = NOW(3) WHERE id = ?', [r]);
    await callProc('jobs', 'bgg_action_failed', [r, 'x'.repeat(600), null]);
    const gaveUp = await action(r);
    expect(gaveUp.gave_up_at).not.toBeNull();
    expect(String(gaveUp.last_error)).toHaveLength(500);

    const first = await add('player_list', 2021, null, null);
    await claim(first);
    const newer = await add('player_list', 2021, null, null);
    expect(newer).not.toBe(first);
    await callProc('jobs', 'bgg_action_failed', [first, 'BGG answered 400', 1]);
    expect((await action(first)).sent_at).not.toBeNull();
    expect(String((await action(first)).last_error)).toBe('superseded by a newer edit, after: BGG answered 400');
    expect((await action(newer)).sending_at).toBeNull();
    // Alone, it waits to try again (it is the game's one waiting edit).
    await claim(newer);
    await callProc('jobs', 'bgg_action_failed', [newer, 'BGG answered 400', 1]);
    expect(await action(newer)).toMatchObject({ sending_at: null, sent_at: null, pending_player_list: 2021 });
  });

  it('bgg_action_skipped and bgg_action_unknown; bgg_outbox_counts', async () => {
    const before = (await callProc<Record<string, number>>('jobs', 'bgg_outbox_counts'))[0]!;
    const s = await add('game_canceled', 2018, null, null);
    await claim(s);
    await callProc('jobs', 'bgg_action_skipped', [s, 'the game has no player-list post']);
    expect(await action(s)).toMatchObject({ last_error: 'skipped: the game has no player-list post' });
    expect((await action(s)).sent_at).not.toBeNull();
    const u = await add('mail_player_joined', 2018, 201801, 2020);
    await claim(u);
    await callProc('jobs', 'bgg_action_unknown', [u, 'no answer in time']);
    expect(await action(u)).toMatchObject({ sent_at: null, last_error: 'unknown: no answer in time' });
    await add('thread_replacement_wanted', 2019, 201901, 2023);
    const after = (await callProc<Record<string, number>>('jobs', 'bgg_outbox_counts'))[0]!;
    expect(Number(after.unknown) - Number(before.unknown)).toBe(1);
    expect(Number(after.waiting) - Number(before.waiting)).toBe(1);
  });

  it('bgg_password_claim: takes the row and sets the password in one go; only once, only for a password row', async () => {
    await rootQuery("UPDATE Users SET password = 'old-hash' WHERE id = 2024");
    const id = await add('password_geekmail', null, null, 2024);
    expect(await claim(id)).toBeUndefined();
    const fresh = await hashPassword('a generated password');
    const [row] = await callProc<Record<string, unknown>>('jobs', 'bgg_password_claim', [id, fresh]);
    expect(row).toMatchObject({ id, attempts: 1, user_name: 'Jb Known' });
    expect((await rootQuery<{ p: string }>('SELECT password AS p FROM Users WHERE id = 2024'))[0]!.p).toBe(fresh);
    expect(await callProc('jobs', 'bgg_password_claim', [id, await hashPassword('again')])).toEqual([]);
    expect((await rootQuery<{ p: string }>('SELECT password AS p FROM Users WHERE id = 2024'))[0]!.p).toBe(fresh);
    const other = await add('player_list', 2018, null, null);
    expect(await callProc('jobs', 'bgg_password_claim', [other, await hashPassword('nope')])).toEqual([]);
  });

  it.each([
    ['plain text', 'test-only plain'],
    ['bcrypt (no longer made)', '$2y$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234'],
    ['Argon2i, not Argon2id', 'ARGON2I'],
  ])('bgg_password_claim refuses a new password hash in %s, and leaves the GeekMail waiting', async (_label, hash) => {
    await rootQuery("UPDATE Users SET password = 'old-hash' WHERE id = 2024");
    const id = await add('password_geekmail', null, null, 2024);
    const bad = hash === 'ARGON2I' ? (await hashPassword('x y z w v u')).replace('$argon2id$', '$argon2i$') : hash;
    await expect(callProc('jobs', 'bgg_password_claim', [id, bad])).rejects.toMatchObject({ name: 'ProcRefusal', code: 'bad_hash' });
    expect((await rootQuery<{ p: string }>('SELECT password AS p FROM Users WHERE id = 2024'))[0]!.p).toBe('old-hash');
    expect(await action(id)).toMatchObject({ sending_at: null, attempts: 0 });
  });

  it('password_request: an account is queued; a new name gets an account first; names with spaces at an end are refused', async () => {
    expect(await callProc('guest', 'password_request_name', ['jb KNOWN'])).toEqual([{ id: 2024, name: 'Jb Known' }]);
    expect(await callProc('guest', 'password_request_name', ['Jb Brandnew'])).toEqual([]);
    expect(await callProc('guest', 'password_request', ['Jb Known', null])).toEqual([{ id: 2024, name: 'Jb Known' }]);
    const [made] = await callProc<{ id: number; name: string }>('player', 'password_request', ['Jb Brandnew', 2019]);
    expect(made!.name).toBe('Jb Brandnew');
    const [user] = await rootQuery<{ password: string; level: number }>('SELECT password, level FROM Users WHERE id = ?', [made!.id]);
    expect(user).toEqual({ password: 'none', level: 3 });
    const rows = await rootQuery<{ user_id: number; kind: string; requested_by: number | null }>(
      "SELECT user_id, kind, requested_by FROM Bgg_actions WHERE kind = 'password_geekmail' AND user_id IN (2024, ?) ORDER BY id",
      [made!.id],
    );
    expect(rows).toEqual([
      { user_id: 2024, kind: 'password_geekmail', requested_by: null },
      { user_id: made!.id, kind: 'password_geekmail', requested_by: 2019 },
    ]);
    expect(await errnoOf(callProc('guest', 'password_request', ['Jb Spaced ', null]))).toBe(4025);
  });

  it('an outbox round sends each row and records it (fake writer)', async () => {
    const list = await add('player_list', 2018, null, null);
    const joined = await add('mail_player_joined', 2018, 201801, 2020);
    const canceled = await add('game_canceled', 2020, null, null);
    const replaced = await add('thread_player_replaced', 2019, 201901, 2023);
    const noMod = await add('mail_player_left', 2021, null, 2025);
    const asked: unknown[] = [];
    const results: WriteResult[] = [{ kind: 'sent', status: 200, postId: 88001 }];
    const next = async (what: unknown): Promise<WriteResult> => (asked.push(what), results.shift() ?? { kind: 'sent', status: 200, postId: null });
    const writer = {
      ready: async () => true, allowsThread: () => true, allowsMail: () => true,
      reply: (threadId: number, replyTo: number | null, body: string) => next({ reply: threadId, replyTo, body }),
      edit: (articleId: number, threadId: number, body: string) => next({ edit: articleId, threadId, body }),
      geekmail: (to: string[], subject: string) => next({ mail: to, subject }),
    } as unknown as BggWriter;
    const log: string[] = [];
    const firstAsked: number[] = [];
    // Only this test's rows: hold the others back for the round.
    await rootQuery(`UPDATE Bgg_actions SET next_try_at = NOW(3) + INTERVAL 1 DAY WHERE sent_at IS NULL AND id NOT IN (${[list, joined, canceled, replaced, noMod].join(',')})
                      AND next_try_at IS NULL`);
    const round = await outboxSender({ writer, firstArticle: async (t) => (firstAsked.push(t), 4242), log: (l) => log.push(l) })();
    expect(round).toMatchObject({ sent: 4, skipped: 1, failed: 0, unknown: 0 });
    expect(asked).toEqual([
      { reply: 92018, replyTo: 4242, body: playerListText(92018, ['Jb Amy', 'Jb Zed']) },
      { mail: ['Jb Mod'], subject: 'Player List for Outbox signup has been updated' },
      { edit: 92020001, threadId: 92020, body: 'This game has been canceled. Sign-ups are closed.\n' },
      { reply: 92019, replyTo: 201901, body: expect.stringContaining('Jb New has replaced Jb Old.') },
    ]);
    expect(firstAsked).toEqual([92018]);
    expect((await rootQuery<{ p: number }>('SELECT player_list_id AS p FROM Games WHERE id = 2018'))[0]!.p).toBe(88001);
    expect(await action(noMod)).toMatchObject({ last_error: 'skipped: no moderator to write to' });
    for (const id of [list, joined, canceled, replaced, noMod]) expect((await action(id)).sent_at).not.toBeNull();
    await rootQuery("UPDATE Bgg_actions SET next_try_at = NULL WHERE next_try_at > NOW(3) + INTERVAL 23 HOUR");
  });
});

describe.runIf(withFixtures)('POST /api/password-request', () => {
  const asked: string[] = [];
  const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
    live: null,
    refreshAvatar: async () => ({ result: 'unchanged', file: null }),
    checkThread: async () => 'found',
    checkUser: async (name) => {
      asked.push(name);
      if (name === 'nobody') return { kind: 'missing' };
      return { kind: 'found', name: 'Jb Brandnew' };
    },
  });
  const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };
  const ask = (name: unknown) => app.inject({ method: 'POST', url: '/api/password-request', headers: JS, payload: { name } });
  useCallProc();
  beforeAll(clean);
  afterAll(async () => {
    await clean();
    await app.close();
  });

  it('logged out: queues a GeekMail for an account or a new BGG name; refuses unknown names; one per name an hour', async () => {
    const known = await ask(' jb known ');
    expect(known.statusCode, known.body).toBe(200);
    expect(known.json()).toEqual({ name: 'Jb Known' });
    expect(asked).toEqual([]);
    const fresh = await ask('jb brandnew');
    expect(fresh.json()).toEqual({ name: 'Jb Brandnew' });
    expect(asked).toEqual(['jb brandnew']);
    const nobody = await ask('nobody');
    expect(nobody.statusCode).toBe(400);
    expect(nobody.json().error).toBe('no_bgg_user');
    expect((await ask('   ')).statusCode).toBe(400);
    const again = await ask('Jb Known');
    expect(again.statusCode).toBe(429);
    expect(again.json().message).toMatch(/^A password was sent to Jb Known's BGG GeekMail in the last hour/);
    expect(again.headers['retry-after']).toBeDefined();
    const queued = await rootQuery<{ n: number }>(
      "SELECT COUNT(*) AS n FROM Bgg_actions a JOIN Users u ON u.id = a.user_id WHERE a.kind = 'password_geekmail' AND u.name IN ('Jb Known', 'Jb Brandnew')",
    );
    expect(Number(queued[0]!.n)).toBe(2);
  });

  it('5 requests an hour from one connection', async () => {
    await clean();
    for (let i = 0; i < 5; i++) expect((await ask('nobody')).statusCode).toBe(400);
    const sixth = await ask('nobody');
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json().message).toMatch(/^There have been too many password requests from your connection/);
  });
});
