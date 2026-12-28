// Automod step 8: the engine against the database. The snapshot, the step's
// save (am_step_apply) and its refusals, sign-up, and a whole game played
// through: each of Cassandra's posts is "sent" (bgg_action_claim,
// bgg_action_sent), stored as a post and read by the vote scanner, as the
// outbox and the collector would. No BGG call is made.
// Test data: users 3010-3017, template 3004, games 3000 and 3002-3004
// (fixtures.sql, the automod section).
import { describe, expect, it } from 'vitest';
import { parseSnapshot } from '../../src/automod/snapshot.ts';
import { ProcRefusal, callProc } from '../../src/db/callProc.ts';
import { automodRound } from '../../src/jobs/automod.ts';
import { NEW_VOTE_SCAN, runVoteScan } from '../../src/jobs/votes.ts';
import { seeded } from '../unit/automod/rules-helpers.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

const G = 3002;
const lines: string[] = [];
const log = (line: string) => lines.push(line);

/**
 * The game's snapshot, parsed.
 *
 * @param game - the game
 * @returns its snapshot
 */
async function snapshot(game: number) {
  const [row] = await callProc('jobs', 'am_game_snapshot', [game]);
  return parseSnapshot(row);
}

/**
 * One automod round for one game, with a seeded random.
 *
 * @param game - the game
 * @param now - the round's time
 * @param seed - the random seed
 * @returns what the round did
 */
async function round(game: number, now: Temporal.Instant, seed = 1) {
  return automodRound(log, { gameId: game, now, random: seeded(seed) });
}

let article = 9_300_200;

/**
 * What the outbox and the collector do with the post the game waits for:
 * mark it sent, store it as Cassandra's post, and scan it for votes.
 *
 * @param game - a game waiting for a post
 */
async function sendAndScan(game: number) {
  const [g] = await rootQuery<{ wait: number | null }>('SELECT automod_wait_action_id AS wait FROM Games WHERE id = ?', [game]);
  const id = g!.wait!;
  const [claimed] = await callProc<{ body: string }>('jobs', 'bgg_action_claim', [id]);
  const post = ++article;
  await callProc('jobs', 'bgg_action_sent', [id, post]);
  const html = claimed!.body.replace(/\[b\]/g, '<b>').replace(/\[\/b\]/g, '</b>').replace(/\n/g, '<br/>');
  await rootQuery('INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text, num_edits) VALUES (?, ?, 306, NOW(), ?, 0)', [post, game, html]);
  await runVoteScan(game, { options: NEW_VOTE_SCAN });
}

/**
 * A player's post in the thread, now.
 *
 * @param game - the game
 * @param user - the player
 * @param text - the post's HTML
 */
async function playerPost(game: number, user: number, text: string) {
  await rootQuery('INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text, num_edits) VALUES (?, ?, ?, NOW(), ?, 0)', [++article, game, user, text]);
}

const state = async (game: number) =>
  (await rootQuery<{ state: string; status: string; phase: string; day: number; winner: string }>(
    'SELECT automod_state AS state, status, phase, day, winner FROM Games WHERE id = ?',
    [game],
  ))[0]!;
const outbox = async (game: number) =>
  rootQuery<{ kind: string; seat_id: number | null; subject: string | null; body: string | null }>(
    'SELECT a.kind, a.seat_id, t.subject, t.body FROM Bgg_actions a LEFT JOIN Bgg_action_texts t ON t.action_id = a.id WHERE a.game_id = ? ORDER BY a.id',
    [game],
  );
const pastDeadline = async (game: number) => (await snapshot(game)).deadline!.add({ minutes: 1 }).toInstant();

describe.runIf(withFixtures)('the automod engine', () => {
  useCallProc();

  it('the snapshot: the game, its template and its seats', async () => {
    const s = await snapshot(G);
    expect(s).toMatchObject({ id: G, state: 'signup', maxPlayers: 5, weekends: true, tieBreak: 'lhlv', dayKillAt: 17 * 3600 + 60, wait: null });
    expect(s.template.playerSets).toEqual([5]);
    expect(s.template.roles.map((r) => r.role)).toEqual(['werewolf', 'seer', 'villager', 'villager', 'villager']);
    expect(s.template.roles[1]!.view).toEqual({ hits: ['werewolf'], show: { kind: 'role' } });
    expect(s.seats.map((x) => [x.id, x.name, x.alive, x.checkedAt !== null])).toEqual([
      [300201, 'Amalpha', true, true],
      [300202, 'Ambravo', true, true],
      [300203, 'Amcharlie', true, true],
      [300204, 'Amdelta', true, true],
      [300205, 'Amecho', true, true],
    ]);
    expect(await callProc('jobs', 'am_game_snapshot', [99999])).toEqual([]);
    expect((await callProc<{ id: number }>('jobs', 'am_games_due', [null])).map((r) => Number(r.id))).toEqual(expect.arrayContaining([3000, 3002, 3003, 3004]));
  });

  it('refuses a step on a game that moved on, and a change it doesn’t know', async () => {
    const changes = JSON.stringify([{ kind: 'log', step: 'test', text: 'x' }]);
    await expect(callProc('jobs', 'am_step_apply', [G, 'day', 0, null, changes])).rejects.toEqual(new ProcRefusal('am_step_apply', 'step_conflict'));
    await expect(callProc('jobs', 'am_step_apply', [G, 'signup', 0, null, JSON.stringify([{ kind: 'explode' }])])).rejects.toEqual(
      new ProcRefusal('am_step_apply', 'bad_automod_change'),
    );
    await expect(callProc('jobs', 'am_step_apply', [G, 'signup', 0, null, JSON.stringify([{ kind: 'lock', seat: 300301 }])])).rejects.toEqual(
      new ProcRefusal('am_step_apply', 'bad_automod_change'),
    );
    await expect(callProc('jobs', 'am_step_apply', [99999, 'signup', 0, null, changes])).rejects.toEqual(new ProcRefusal('am_step_apply', 'game_not_found'));
    // Nothing was written.
    expect(await rootQuery('SELECT * FROM AM_game_log WHERE game_id = ?', [G])).toEqual([]);
  });

  it('sign-up: the unconfirmed go, the week-old are asked; an empty old game is canceled', async () => {
    const now = Temporal.Now.instant();
    await round(3003, now);
    expect((await rootQuery<{ id: number }>('SELECT id FROM Seats WHERE game_id = 3003 ORDER BY id')).map((r) => r.id)).toEqual([300302, 300303]);
    const [asked] = await rootQuery<{ need_to_confirm: number; recent: number }>(
      'SELECT need_to_confirm, signup_checked_at > NOW() - INTERVAL 1 MINUTE AS recent FROM Seats WHERE id = 300302',
    );
    expect(asked).toEqual({ need_to_confirm: 1, recent: 1 });
    expect(await outbox(3003)).toEqual([
      { kind: 'player_list', seat_id: null, subject: null, body: null },
      { kind: 'mail_user_text', seat_id: 300302, subject: 'Please confirm your interest in playing Am signup game', body: expect.stringContaining('/game/93003') },
    ]);
    // Asked already: nothing more this round.
    expect((await round(3003, now)).steps).toEqual([]);

    await round(3004, now);
    expect(await state(3004)).toMatchObject({ state: 'finished', status: 'Canceled' });
    expect((await outbox(3004)).map((a) => a.kind)).toEqual(['game_canceled']);
  });

  it('a whole game: start, Night 0, dawn, the day kill of the wolf, Good wins', async () => {
    const start = Temporal.Now.instant();
    // The start.
    expect((await round(G, start)).steps).toEqual([{ gameId: G, step: 'start', changes: expect.any(Number) }]);
    expect(await state(G)).toMatchObject({ state: 'night0', status: 'In Progress', phase: 'night', day: 0 });
    const seats = await rootQuery<{ id: number; automod_role_id: number; role_id: number; ga_desc: string | null; modchat_id: number | null; user_id: number }>(
      `SELECT s.id, s.automod_role_id, s.role_id, s.ga_desc, s.modchat_id, p.user_id FROM Seats s JOIN Players p ON p.seat_id = s.id
        WHERE s.game_id = ? ORDER BY s.id`,
      [G],
    );
    expect(seats.map((s) => s.automod_role_id).sort()).toEqual([3040, 3041, 3042, 3043, 3044]);
    expect(seats.every((s) => s.modchat_id !== null)).toBe(true);
    const wolf = seats.find((s) => s.automod_role_id === 3040)!;
    const seer = seats.find((s) => s.automod_role_id === 3041)!;
    expect(wolf).toMatchObject({ role_id: 2, ga_desc: 'Kill' });
    const rooms = await rootQuery<{ name: string; places: number }>(
      'SELECT r.name, (SELECT COUNT(*) FROM Chat_users cu WHERE cu.room_id = r.id) AS places FROM Chat_rooms r WHERE r.game_id = ? ORDER BY r.id',
      [G],
    );
    // Five moderator chats (the seat and Cassandra), the wolves' room, Dead Chat (Cassandra).
    expect(rooms.map((r) => [r.name.startsWith('Mod chat - ') ? 'Mod chat' : r.name, Number(r.places)])).toEqual([
      ...Array.from({ length: 5 }, () => ['Mod chat', 2]),
      ['Wolves', 2],
      ['Dead Chat', 1],
    ]);
    expect((await outbox(G)).map((a) => a.kind)).toEqual(['vote_counter_rules', 'mail_players_text', 'thread_text']);
    expect((await outbox(G))[2]!.body).toMatch(/^It is Night 0\./);

    // Night 0: the seer views the wolf; at the deadline, dawn.
    await rootQuery("INSERT INTO Game_orders (user_id, seat_id, game_id, `desc`, target_id, user_text, day) VALUES (?, ?, ?, 'View', ?, '', 0)", [
      seer.user_id, seer.id, G, wolf.user_id,
    ]);
    const night0End = await pastDeadline(G);
    expect((await round(G, night0End)).steps.map((s) => s.step)).toEqual(['dawn']);
    expect(await state(G)).toMatchObject({ state: 'dawn_wait' });
    const [view] = await rootQuery<{ message: string }>(
      "SELECT m.message FROM Chat_messages m WHERE m.room_id = ? AND m.user_id = 306 AND m.kind = 'notice' ORDER BY m.id DESC LIMIT 1",
      [seer.modchat_id],
    );
    expect(view!.message).toMatch(/^Am\w+ is a Werewolf\.$/);
    // Waits for the Dawn post to be sent and read.
    expect((await round(G, night0End)).steps).toEqual([]);
    await sendAndScan(G);
    expect(await state(G)).toMatchObject({ state: 'dawn_wait', phase: 'day', day: 1 });
    expect((await round(G, night0End)).steps.map((s) => s.step)).toEqual(['day']);

    // Day 1: everyone else votes for the wolf; at the deadline, dusk. The wolf
    // asks for a replacement, which the day kill ends.
    await rootQuery('UPDATE Seats SET need_replace = 1 WHERE id = ?', [wolf.id]);
    const wolfName = (await rootQuery<{ name: string }>('SELECT name FROM Users WHERE id = ?', [wolf.user_id]))[0]!.name;
    for (const s of seats) if (s.id !== wolf.id) await playerPost(G, s.user_id, `<b>[vote ${wolfName}]</b>`);
    await runVoteScan(G, { options: NEW_VOTE_SCAN });
    const dayEnd = await pastDeadline(G);
    expect((await round(G, dayEnd)).steps.map((s) => s.step)).toEqual(['dusk']);
    await sendAndScan(G);
    expect(await state(G)).toMatchObject({ state: 'dusk_wait', phase: 'night', day: 1 });
    // The day kill.
    expect((await round(G, dayEnd)).steps.map((s) => s.step)).toEqual(['daykill']);
    const posts = await outbox(G);
    expect(posts.at(-1)).toMatchObject({ kind: 'thread_text', body: `[b][Killed ${wolfName}][/b]\n${wolfName} was a Werewolf\n` });
    await sendAndScan(G);
    const [dead] = await rootQuery<{ death_phase: string; death_day: number }>('SELECT death_phase, death_day, need_replace FROM Seats WHERE id = ?', [wolf.id]);
    expect(dead).toEqual({ death_phase: 'Day', death_day: 1, need_replace: null });
    // Read: Good wins.
    expect((await round(G, dayEnd)).steps.map((s) => s.step)).toEqual(['finish']);
    expect(await state(G)).toMatchObject({ state: 'finished', status: 'Finished', winner: 'Good' });
    expect((await outbox(G)).at(-1)!.body).toBe('Game Over.\nVillage has killed all the wolves.');
    // The dead wolf is in Dead Chat, and locked out of the wolves' room.
    const places = await rootQuery<{ name: string; lock: string }>(
      'SELECT r.name, cu.`lock` FROM Chat_users cu JOIN Chat_rooms r ON r.id = cu.room_id WHERE cu.seat_id = ? AND r.name IN (?, ?) ORDER BY r.id',
      [wolf.id, 'Wolves', 'Dead Chat'],
    );
    expect(places).toEqual([
      { name: 'Wolves', lock: 'Secure' },
      { name: 'Dead Chat', lock: 'Off' },
    ]);
    const steps = (await rootQuery<{ step: string }>('SELECT step FROM AM_game_log WHERE game_id = ? ORDER BY id', [G])).map((r) => r.step);
    expect(steps).toEqual(['start', 'dawn', 'dusk', 'daykill', 'finish']);
    // Finished: nothing more to do.
    expect((await round(G, dayEnd)).steps).toEqual([]);
  });

  it('the change kinds the whole game doesn’t reach: promotion, Tough lives, a replacement request (once), an order', async () => {
    const [g] = await rootQuery<{ day: number }>('SELECT day FROM Games WHERE id = 3000');
    const cols = 'automod_promoted_id, game_action, ga_desc, ga_group, tough_lives, need_replace';
    const [before] = await rootQuery<Record<string, unknown>>(`SELECT ${cols} FROM Seats WHERE id = 300001`);
    const changes = [
      { kind: 'seat_promote', seat: 300001, amRole: 3011, targets: 'alive', actions: 'View', group: null },
      { kind: 'tough', seat: 300001, lives: 2 },
      { kind: 'need_replace', seat: 300001 },
      { kind: 'need_replace', seat: 300001 },
      { kind: 'order', seat: 300001, name: 'View', target: 300001, day: g!.day },
    ];
    const [r] = await callProc<{ changes: number }>('jobs', 'am_step_apply', [3000, 'day', g!.day, null, JSON.stringify(changes)]);
    expect(Number(r!.changes)).toBe(5);
    const [seat] = await rootQuery('SELECT automod_promoted_id, game_action, ga_desc, tough_lives, need_replace FROM Seats WHERE id = 300001');
    expect(seat).toEqual({ automod_promoted_id: 3011, game_action: 'alive', ga_desc: 'View', tough_lives: 2, need_replace: 1 });
    expect((await outbox(3000)).filter((a) => a.kind === 'thread_replacement_wanted')).toHaveLength(1);
    const orders = await rootQuery('SELECT user_id, `desc`, day FROM Game_orders WHERE seat_id = 300001');
    expect(orders).toEqual([{ user_id: 306, desc: 'View', day: g!.day }]);
    // Put the fixture seat back.
    await rootQuery('DELETE FROM Game_orders WHERE seat_id = 300001');
    await rootQuery('UPDATE Seats SET ? WHERE id = 300001', [before]);
  });

  it('a game stopped on a failed post is reported once and left alone', async () => {
    await rootQuery("INSERT INTO Bgg_actions (kind, game_id, sending_at, gave_up_at) VALUES ('thread_text', 3000, NOW(), NOW())");
    await rootQuery(
      "UPDATE Games SET automod_state = 'dawn_wait', automod_wait_action_id = (SELECT MAX(id) FROM Bgg_actions WHERE game_id = 3000) WHERE id = 3000",
    );
    lines.length = 0;
    const r = await automodRound(log, { gameId: 3000, now: Temporal.Now.instant(), random: seeded(1) });
    expect(r).toEqual({ steps: [], stuck: [3000] });
    await automodRound(log, { gameId: 3000, now: Temporal.Now.instant(), random: seeded(1) });
    expect(lines.filter((l) => l.includes('stopped on a BGG post'))).toHaveLength(1);
  });
});
