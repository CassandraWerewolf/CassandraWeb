// Web Push in the database (rebuild migration 42, sql/procedures/push/): your
// devices and their owners, settings, mutes and tests; a block deleting
// devices; the sender's answers; who is told about a chat message (the
// chat's own read rules), once per unread spell, mentions and threads; the
// sender's place in the live events; deadline reminders once per phase.
// Test data: users 2043-2053, game 2034, room 203401 (fixtures.sql).
import { afterAll, describe, expect, it } from 'vitest';
import { callProc, ProcRefusal } from '../../src/db/callProc.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const GAME = 2034;
const ROOM = 203401;
const U = { mod: 2043, ann: 2044, ben: 2045, cal: 2046, dan: 2047, eve: 2048, out: 2049, blocked: 2050, mover: 2051, dead: 2052, gone: 2053 };
const USERS = Object.values(U);

/** A well-formed p256dh key (65 bytes, 0x04 first) and auth secret (16 bytes), base64url. */
const P256DH = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url');
const AUTH = Buffer.alloc(16, 9).toString('base64url');
const endpoint = (n: string | number) => `https://fcm.googleapis.com/fcm/send/pu-test-${n}`;
const refused = (name: string, code: string) => new ProcRefusal(name, code);
/** A JSON column, whichever way the driver hands it over (text when empty). */
const json = (v: unknown) => (typeof v === 'string' ? (JSON.parse(v) as unknown) : v);

type Device = { id: number; messages: number; mentions_threads: number; dusk: number; dawn: number };
const add = async (user: number, n: string | number) =>
  (await callProc<Device>('player', 'push_subscription_add', [user, endpoint(n), P256DH, AUTH, 'desktop', 'Test browser']))[0]!;
const ownerOf = async (n: string | number) =>
  (await rootQuery<{ user_id: number }>('SELECT user_id FROM Push_subscriptions WHERE endpoint = ?', [endpoint(n)]))[0]?.user_id;

describe.runIf(withFixtures)('Web Push (database)', () => {
  afterAll(async () => {
    await rootQuery(`DELETE FROM Push_subscriptions WHERE user_id IN (${USERS.join(',')})`);
    await rootQuery(`DELETE FROM Push_settings WHERE user_id IN (${USERS.join(',')})`);
    await rootQuery(`DELETE FROM Push_game_mutes WHERE user_id IN (${USERS.join(',')})`);
    await rootQuery(`DELETE FROM Push_room_state WHERE user_id IN (${USERS.join(',')})`);
    await rootQuery('DELETE FROM Push_reminders WHERE game_id = ?', [GAME]);
    await rootQuery("DELETE FROM Job_cursors WHERE name LIKE 'test_%'");
    await rootQuery('UPDATE Users SET level = 3 WHERE id = ?', [U.gone]);
  });

  describe('devices', () => {
    it('added with your choices; the same browser again keeps its switches; another player takes it over with theirs', async () => {
      const first = await add(U.mover, 'a');
      expect(first).toMatchObject({ messages: 1, mentions_threads: 1, dusk: 1, dawn: 1, label: 'Test browser', app: 'desktop' });
      expect(first).not.toHaveProperty('endpoint');
      const set = (await callProc<Device>('player', 'push_subscription_set', [U.mover, first.id, 0, 1, 1, 0]))[0]!;
      expect(set).toMatchObject({ id: first.id, messages: 0, mentions_threads: 1, dusk: 1, dawn: 0 });
      expect((await callProc('player', 'push_settings_get', [U.mover]))[0]).toMatchObject({ messages: 0, dawn: 0 });

      expect(await add(U.mover, 'a')).toMatchObject({ id: first.id, messages: 0, dawn: 0 });

      await callProc('player', 'push_settings_set', [U.gone, 1, 0, 0, 1]);
      const taken = await add(U.gone, 'a');
      expect(taken).toMatchObject({ id: first.id, messages: 1, mentions_threads: 0, dusk: 0, dawn: 1 });
      expect(await ownerOf('a')).toBe(U.gone);
      expect(await callProc('player', 'push_subscriptions_list', [U.mover])).toEqual([]);
      expect((await callProc('player', 'push_subscriptions_list', [U.gone])).map((d) => (d as Device).id)).toEqual([first.id]);
    });

    it('at most 10 a player; a subscription that does not fit, or a blocked player, is refused', async () => {
      for (let n = 1; n <= 10; n++) await add(U.mover, `limit-${n}`);
      await expect(add(U.mover, 'limit-11')).rejects.toEqual(refused('push_subscription_add', 'push_device_limit'));
      expect(await add(U.mover, 'limit-3')).toMatchObject({ messages: 0 }); // the same browser again is fine
      await rootQuery("DELETE FROM Push_subscriptions WHERE endpoint LIKE '%pu-test-limit-%'");

      const call = (...p: unknown[]) => callProc('player', 'push_subscription_add', p as never);
      await expect(call(U.mover, 'http://fcm.googleapis.com/x', P256DH, AUTH, 'desktop', null)).rejects.toEqual(refused('push_subscription_add', 'push_bad_subscription'));
      await expect(call(U.mover, endpoint('b'), P256DH.slice(1), AUTH, 'desktop', null)).rejects.toEqual(refused('push_subscription_add', 'push_bad_subscription'));
      await expect(call(U.mover, endpoint('b'), P256DH, `${AUTH}=`, 'desktop', null)).rejects.toEqual(refused('push_subscription_add', 'push_bad_subscription'));
      await expect(call(U.mover, endpoint('b'), P256DH, AUTH, 'tablet', null)).rejects.toEqual(refused('push_subscription_add', 'push_bad_subscription'));
      await expect(call(U.blocked, endpoint('b'), P256DH, AUTH, 'desktop', null)).rejects.toEqual(refused('push_subscription_add', 'not_allowed'));
    });

    it('only your own: changing or removing another player\'s device is refused as if it did not exist', async () => {
      const theirs = (await callProc<Device>('player', 'push_subscriptions_list', [U.gone]))[0]!;
      await expect(callProc('player', 'push_subscription_set', [U.mover, theirs.id, 1, 1, 1, 1])).rejects.toEqual(refused('push_subscription_set', 'not_allowed'));
      await expect(callProc('player', 'push_subscription_delete', [U.mover, theirs.id, null])).rejects.toEqual(refused('push_subscription_delete', 'not_allowed'));
      expect(await callProc('player', 'push_subscription_delete', [U.mover, null, endpoint('a')])).toEqual([{ deleted: 0 }]);
      expect(await ownerOf('a')).toBe(U.gone);
      const mine = await add(U.mover, 'c');
      expect(await callProc('player', 'push_subscription_delete', [U.mover, null, endpoint('c')])).toEqual([{ deleted: 1 }]);
      await expect(callProc('player', 'push_subscription_delete', [U.mover, mine.id, null])).rejects.toEqual(refused('push_subscription_delete', 'not_allowed'));
    });

    it('blocking a player deletes their devices', async () => {
      expect(await ownerOf('a')).toBe(U.gone);
      await callProc('admin', 'admin_user_level_set', [1, U.gone, 0]);
      expect(await ownerOf('a')).toBeUndefined();
      await callProc('admin', 'admin_user_level_set', [1, U.gone, 3]);
    });

    it('a failure counts; a success clears the count; the 5th in a row, or "gone", deletes the device', async () => {
      const d = await add(U.mover, 'f');
      for (let n = 1; n <= 4; n++) expect(await callProc('jobs', 'push_failed', [d.id, 0])).toEqual([{ deleted: 0 }]);
      await callProc('jobs', 'push_sent', [d.id]);
      const [row] = await rootQuery<{ failures: number; ok: number }>('SELECT failures, last_ok_at IS NOT NULL AS ok FROM Push_subscriptions WHERE id = ?', [d.id]);
      expect(row).toEqual({ failures: 0, ok: 1 });
      for (let n = 1; n <= 4; n++) await callProc('jobs', 'push_failed', [d.id, 0]);
      expect(await callProc('jobs', 'push_failed', [d.id, 0])).toEqual([{ deleted: 1 }]);

      const g = await add(U.mover, 'g');
      expect(await callProc('jobs', 'push_failed', [g.id, 1])).toEqual([{ deleted: 1 }]);
      // Failing with no success for 60 days.
      const old = await add(U.mover, 'h');
      await rootQuery('UPDATE Push_subscriptions SET created_at = NOW() - INTERVAL 61 DAY WHERE id = ?', [old.id]);
      expect(await callProc('jobs', 'push_failed', [old.id, 0])).toEqual([{ deleted: 1 }]);
    });
  });

  describe('settings, mutes and tests', () => {
    it('your choices start all on; mutes list the game; an unknown game is refused', async () => {
      const [start] = await callProc<{ mutes: unknown }>('player', 'push_settings_get', [U.out]);
      expect({ ...start, mutes: json(start!.mutes) }).toEqual({ messages: 1, mentions_threads: 1, dusk: 1, dawn: 1, updated_at: null, mutes: [] });
      expect((await callProc('player', 'push_settings_set', [U.out, 1, 1, 0, 1]))[0]).toMatchObject({ dusk: 0 });
      const muted = (await callProc<{ mutes: unknown }>('player', 'push_mute_set', [U.out, GAME, 1]))[0]!;
      expect(json(muted.mutes)).toEqual([{ id: GAME, title: 'Push game', thread_id: 92034 }]);
      expect(json((await callProc<{ mutes: unknown }>('player', 'push_mute_set', [U.out, GAME, 1]))[0]!.mutes)).toHaveLength(1);
      expect(json((await callProc<{ mutes: unknown }>('player', 'push_mute_set', [U.out, GAME, 0]))[0]!.mutes)).toEqual([]);
      await expect(callProc('player', 'push_mute_set', [U.out, 999_999, 1])).rejects.toEqual(refused('push_mute_set', 'game_not_found'));
      await callProc('player', 'push_settings_set', [U.out, 1, 1, 1, 1]);
    });

    it('a test: one a minute, only on your devices, taken by the sender once', async () => {
      await expect(callProc('player', 'push_test_ask', [U.dead, null])).rejects.toEqual(refused('push_test_ask', 'push_no_device'));
      const d = await add(U.dead, 'dead');
      const other = await add(U.mover, 't');
      await expect(callProc('player', 'push_test_ask', [U.dead, other.id])).rejects.toEqual(refused('push_test_ask', 'not_allowed'));
      expect(await callProc('player', 'push_test_ask', [U.dead, d.id])).toEqual([{ devices: 1 }]);
      await expect(callProc('player', 'push_test_ask', [U.dead, null])).rejects.toEqual(refused('push_test_ask', 'push_test_wait'));
      const due = await callProc<{ id: number; endpoint: string }>('jobs', 'push_tests_due');
      expect(due.filter((r) => r.id === d.id)).toEqual([expect.objectContaining({ id: d.id, user_id: U.dead, endpoint: endpoint('dead'), app: 'desktop' })]);
      expect((await callProc<{ id: number }>('jobs', 'push_tests_due')).filter((r) => r.id === d.id)).toEqual([]);
      await callProc('player', 'push_subscription_delete', [U.mover, other.id, null]);
    });
  });

  describe('chat messages', () => {
    /** Posts as `user` through chat_post, then makes its live event 3 minutes old. */
    async function post(user: number, text: string, options: { mentions?: string[]; root?: number } = {}) {
      const [row] = await callProc<{ message_id: number }>('player', 'chat_post', [
        user, ROOM, text, null, null, options.root ?? null, options.mentions ? JSON.stringify(options.mentions) : null,
      ]);
      const message = Number(row!.message_id);
      await rootQuery("UPDATE Live_events SET created_at = NOW(3) - INTERVAL 3 MINUTE WHERE kind = 'message' AND message_id = ?", [message]);
      const [e] = await rootQuery<{ id: number }>("SELECT id FROM Live_events WHERE kind = 'message' AND message_id = ?", [message]);
      return { message, event: Number(e!.id) };
    }
    /** push_message_targets for one message, the test cursor just before it: [user, notice] pairs. */
    async function told(m: { message: number; event: number }) {
      await rootQuery("INSERT INTO Job_cursors (name, position) VALUES ('test_push', ?) ON DUPLICATE KEY UPDATE position = VALUES(position)", [m.event - 1]);
      const rows = await callProc<{ user_id: number; notice: string; game_title: string; room_id: number }>('jobs', 'push_message_targets', ['test_push', m.event, m.message]);
      return rows.map((r) => [Number(r.user_id), r.notice]).sort((a, b) => Number(a[0]) - Number(b[0]));
    }
    const read = (user: number, message: number) =>
      rootQuery('INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE last_read_id = VALUES(last_read_id)', [user, ROOM, message]);
    let first: { message: number; event: number };

    it('tells those who may read it now: the moderator, the seat\'s current holder, a hidden member; never the poster, a replaced holder, a closed window, an outsider or a blocked player', async () => {
      for (const u of [U.mod, U.ann, U.ben, U.cal, U.dan, U.eve, U.out, U.dead]) await add(u, `chat-${u}`);
      await rootQuery("INSERT INTO Push_subscriptions (user_id, endpoint, p256dh, auth, app) VALUES (?, ?, ?, ?, 'desktop')", [U.blocked, endpoint('chat-blocked'), P256DH, AUTH]);
      first = await post(U.ann, 'first');
      await rootQuery("INSERT INTO Job_cursors (name, position) VALUES ('test_push', ?) ON DUPLICATE KEY UPDATE position = VALUES(position)", [first.event - 1]);
      const rows = await callProc<Record<string, unknown>>('jobs', 'push_message_targets', ['test_push', first.event, first.message]);
      expect(rows.map((r) => [Number(r.user_id), r.notice]).sort((a, b) => Number(a[0]) - Number(b[0]))).toEqual([
        [U.mod, 'message'], [U.cal, 'message'], [U.dan, 'message'],
      ]);
      expect(rows[0]).toMatchObject({ game_id: GAME, game_title: 'Push game', thread_id: 92034, room_id: ROOM, root_id: null, app: 'desktop' });
      expect(Object.keys(rows[0]!)).not.toContain('room_name');
      // Handled: the sender's place is past it.
      expect(await callProc('jobs', 'push_message_targets', ['test_push', first.event, first.message])).toEqual([]);
    });

    it('one notification per unread spell; after reading, the next message tells again; a read message tells nobody', async () => {
      expect(await told(await post(U.ann, 'second'))).toEqual([]);
      const third = await post(U.ann, 'third');
      await read(U.mod, third.message);
      expect(await told(third)).toEqual([]); // the moderator read it already; the others were told
      expect(await told(await post(U.ann, 'fourth'))).toEqual([[U.mod, 'message']]);
    });

    it('a mention is sent even while the room\'s notice is unread: a seat to its current holder, a person', async () => {
      // 'Pu Ben' held the seat before 'Pu Cal': the name no longer resolves.
      expect(await told(await post(U.ann, 'hey', { mentions: ['Pu Cal', 'Pu Ben'] }))).toEqual([[U.cal, 'mention']]);
      // A person (the moderator; the chat resolves only room places, so the row is written here).
      const m = await post(U.ann, 'to the moderator');
      await rootQuery('INSERT INTO Chat_mentions (message_id, user_id) VALUES (?, ?)', [m.message, U.mod]);
      expect(await told(m)).toEqual([[U.mod, 'mention']]);
    });

    it("a device's switches decide: messages off still gets mentions; a muted game gets nothing", async () => {
      const m = await post(U.ann, 'read up');
      for (const u of [U.mod, U.cal, U.dan]) await read(u, m.message);
      const cal = (await callProc<Device>('player', 'push_subscriptions_list', [U.cal]))[0]!;
      await callProc('player', 'push_subscription_set', [U.cal, cal.id, 0, 1, 1, 1]);
      await callProc('player', 'push_mute_set', [U.dan, GAME, 1]);
      expect(await told(await post(U.ann, 'plain'))).toEqual([[U.mod, 'message']]);
      expect(await told(await post(U.ann, 'ping', { mentions: ['Pu Cal'] }))).toEqual([[U.cal, 'mention']]);
      await callProc('player', 'push_mute_set', [U.dan, GAME, 0]);
    });

    it('a thread reply tells the thread\'s people (unread), not the room; a hidden message tells nobody', async () => {
      const reply = await post(U.cal, 'in thread', { root: first.message });
      expect(await told(reply)).toEqual([[U.ann, 'thread']]);
      const hidden = await post(U.ann, 'oops', { mentions: ['Pu Mod'] });
      await rootQuery('UPDATE Chat_messages SET hidden_by = ?, hidden_at = NOW() WHERE id = ?', [U.mod, hidden.message]);
      expect(await told(hidden)).toEqual([]);
    });

    it("push_events_due: messages at least 2 minutes old after the reader's place, then the place to move to; a new reader starts at the newest", async () => {
      const old = await post(U.ann, 'old enough');
      const [fresh] = await callProc<{ message_id: number }>('player', 'chat_post', [U.ann, ROOM, 'too new', null, null, null, null]);
      const [fe] = await rootQuery<{ id: number }>("SELECT id FROM Live_events WHERE kind = 'message' AND message_id = ?", [fresh!.message_id]);
      await rootQuery("INSERT INTO Job_cursors (name, position) VALUES ('test_due', ?) ON DUPLICATE KEY UPDATE position = VALUES(position)", [old.event - 1]);
      const rows = await callProc<{ event_id: number | null; message_id: number | null; scan_to: number }>('jobs', 'push_events_due', ['test_due']);
      expect(rows.filter((r) => r.event_id !== null).map((r) => Number(r.message_id))).toContain(old.message);
      expect(rows.map((r) => r.event_id)).not.toContain(fe!.id);
      expect(rows.at(-1)).toMatchObject({ event_id: null, message_id: null });
      const scanTo = Number(rows[0]!.scan_to);
      expect(scanTo).toBeGreaterThanOrEqual(old.event);
      expect(scanTo).toBeLessThan(Number(fe!.id));

      await callProc('jobs', 'push_cursor_set', ['test_due', scanTo]);
      await callProc('jobs', 'push_cursor_set', ['test_due', 1]); // never back
      expect((await rootQuery<{ position: number }>("SELECT position FROM Job_cursors WHERE name = 'test_due'"))[0]!.position).toBe(scanTo);

      expect(await callProc('jobs', 'push_events_due', ['test_new'])).toEqual([]);
      const [made] = await rootQuery<{ position: number; newest: number }>(
        "SELECT c.position, (SELECT MAX(id) FROM Live_events) AS newest FROM Job_cursors c WHERE c.name = 'test_new'",
      );
      expect(made!.position).toBe(made!.newest);
    });
  });

  describe('deadline reminders', () => {
    it('every living player with the switch on, once per game, day and phase; never a dead seat, a replaced holder, a moderator', async () => {
      const out = (await callProc<Device>('player', 'push_subscriptions_list', [U.out]))[0]!;
      await callProc('player', 'push_subscription_set', [U.out, out.id, 1, 1, 0, 1]);
      expect((await callProc<{ id: number }>('jobs', 'push_deadline_games')).map((g) => Number(g.id))).toContain(GAME);

      const rows = await callProc<{ user_id: number; game_title: string }>('jobs', 'push_reminder_targets', [GAME, 2, 'day']);
      expect(rows.map((r) => Number(r.user_id)).sort()).toEqual([U.ann, U.cal, U.dan, U.eve]);
      expect(rows[0]).toMatchObject({ game_id: GAME, game_title: 'Push game', thread_id: 92034 });
      expect(await callProc('jobs', 'push_reminder_targets', [GAME, 2, 'day'])).toEqual([]);
      // The game has moved on (or isn't at that phase): nothing.
      expect(await callProc('jobs', 'push_reminder_targets', [GAME, 1, 'day'])).toEqual([]);
      expect(await callProc('jobs', 'push_reminder_targets', [GAME, 2, 'night'])).toEqual([]);
    });
  });
});
