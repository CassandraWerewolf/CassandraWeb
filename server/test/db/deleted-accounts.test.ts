// The deleted-accounts job's routines against the database (Todd, 2026-12-30):
// game_mods_all_deleted, deleted_accounts_list, game_cancel_deleted_mods,
// seat_remove_deleted, games_orphan_notice and staff_mail_list, and the
// avatars list now including moderators. Its own users 2090-2095 and games
// 2090-2093, made here and removed afterwards; the lists cover the whole
// database, so the checks keep to these games.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { callProc } from '../../src/db/callProc.ts';
import { deletedAccountsList } from '../../src/jobs/deletedAccounts.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const GAMES = [2090, 2091, 2092, 2093];
const USERS = [2090, 2091, 2092, 2093, 2094, 2095];

async function tidy() {
  const g = GAMES.join(',');
  await rootQuery(`DELETE FROM Bgg_actions WHERE game_id IN (${g}) OR user_id IN (${USERS.join(',')})`);
  await rootQuery(`DELETE FROM Live_events WHERE game_id IN (${g})`);
  await rootQuery(`DELETE FROM Players WHERE game_id IN (${g})`);
  await rootQuery(`DELETE FROM Seats WHERE game_id IN (${g})`);
  await rootQuery(`DELETE FROM Moderators WHERE game_id IN (${g})`);
  await rootQuery(`DELETE FROM Games WHERE id IN (${g})`);
  await rootQuery(`DELETE FROM Users WHERE id IN (${USERS.join(',')})`);
}

describe.runIf(withFixtures)('the deleted-accounts job (database)', () => {
  beforeAll(async () => {
    await tidy();
    // Da Gone, Da Gone2 and Da Gone Admin have deleted BGG accounts.
    await rootQuery(
      `INSERT INTO Users (id, name, level, bgg_deleted_at) VALUES
         (2090,'Da Gone',3,NOW()),(2091,'Da Mod',3,NULL),(2092,'Da Gone2',3,NOW()),
         (2093,'Da Staff',2,NULL),(2094,'Da Player',3,NULL),(2095,'Da Gone Admin',1,NOW())`,
    );
    // 2090 Sign-up, moderated by Da Gone only; 2091 Sign-up, Da Gone and Da Mod;
    // 2092 In Progress, Da Gone and Da Gone2; 2093 In Progress, Da Mod.
    await rootQuery(
      `INSERT INTO Games (id, title, status, thread_id, deadline_speed, swf, start_date, max_players, phase, day) VALUES
         (2090,'Da solo','Sign-up',9209001,'Standard','No','2027-03-01 18:00:00',8,'night',0),
         (2091,'Da co-mod','Sign-up',9209002,'Standard','No','2027-03-01 18:00:00',8,'night',0),
         (2092,'Da orphan','In Progress',9209003,'Standard','No','2026-12-01 18:00:00',8,'day',2),
         (2093,'Da fine','In Progress',9209004,'Standard','No','2026-12-01 18:00:00',8,'day',2)`,
    );
    await rootQuery('INSERT INTO Moderators (user_id, game_id) VALUES (2090,2090),(2090,2091),(2091,2091),(2090,2092),(2092,2092),(2091,2093)');
    // In 2091: Da Gone2 (deleted) and Da Player hold seats.
    await rootQuery('INSERT INTO Seats (id, game_id) VALUES (209101,2091),(209102,2091)');
    await rootQuery('INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (209101,2091,2092,1),(209102,2091,2094,1)');
  });

  afterAll(tidy);

  it('game_mods_all_deleted: every moderator deleted, not just one', async () => {
    const rows = await rootQuery<{ id: number; all: number }>(
      `SELECT id, game_mods_all_deleted(id) AS \`all\` FROM Games WHERE id IN (${GAMES.join(',')}) ORDER BY id`,
    );
    expect(rows.map((r) => [Number(r.id), Number(r.all)])).toEqual([[2090, 1], [2091, 0], [2092, 1], [2093, 0]]);
  });

  it('deleted_accounts_list: cancel the solo sign-up, unseat the deleted player elsewhere, report the orphaned game', async () => {
    const mine = (await deletedAccountsList()).filter((r) => GAMES.includes(r.id));
    expect(mine).toEqual([
      { step: 'cancel', id: 2090, title: 'Da solo', thread_id: 9209001, seat_id: null, accounts: [{ id: 2090, name: 'Da Gone' }] },
      { step: 'unseat', id: 2091, title: 'Da co-mod', thread_id: 9209002, seat_id: 209101, accounts: [{ id: 2092, name: 'Da Gone2' }] },
      {
        step: 'notify', id: 2092, title: 'Da orphan', thread_id: 9209003, seat_id: null,
        accounts: [{ id: 2090, name: 'Da Gone' }, { id: 2092, name: 'Da Gone2' }],
      },
    ]);
  });

  it('game_cancel_deleted_mods: only a sign-up whose moderators are all deleted, once', async () => {
    const cancel = async (id: number) => Number((await callProc<{ canceled: number }>('jobs', 'game_cancel_deleted_mods', [id]))[0]!.canceled);
    expect(await cancel(2091)).toBe(0);
    expect(await cancel(2092)).toBe(0); // in progress: reported, never canceled
    expect(await cancel(2090)).toBe(1);
    expect(await cancel(2090)).toBe(0);
    expect((await rootQuery<{ status: string }>('SELECT status FROM Games WHERE id = 2090'))[0]!.status).toBe('Canceled');
    expect(await rootQuery("SELECT kind FROM Bgg_actions WHERE game_id = 2090")).toEqual([{ kind: 'game_canceled' }]);
  });

  it("seat_remove_deleted: only a deleted account's seat; the sign-up post and the moderators' GeekMail are queued", async () => {
    const remove = async (seat: number) => Number((await callProc<{ removed: number }>('jobs', 'seat_remove_deleted', [2091, seat]))[0]!.removed);
    expect(await remove(209102)).toBe(0);
    expect(await remove(209101)).toBe(1);
    expect(await remove(209101)).toBe(0);
    expect(await rootQuery('SELECT id FROM Seats WHERE game_id = 2091')).toEqual([{ id: 209102 }]);
    const actions = await rootQuery<{ kind: string; user_id: number | null }>('SELECT kind, user_id FROM Bgg_actions WHERE game_id = 2091 ORDER BY id');
    expect(actions.map((a) => [a.kind, a.user_id === null ? null : Number(a.user_id)])).toEqual([['player_list', null], ['mail_player_left', 2092]]);
  });

  it('games_orphan_notice: records a game in progress once; then it leaves the list', async () => {
    const notice = async (ids: number[]) =>
      (await callProc<{ id: number }>('jobs', 'games_orphan_notice', [JSON.stringify(ids)])).map((r) => Number(r.id));
    expect(await notice([2092, 2093])).toEqual([2092]);
    expect(await notice([2092])).toEqual([]);
    expect((await deletedAccountsList()).filter((r) => GAMES.includes(r.id))).toEqual([]);
  });

  it('staff_mail_list: Admin and Staff whose BGG accounts exist', async () => {
    const ids = (await callProc<{ id: number }>('jobs', 'staff_mail_list')).map((r) => Number(r.id));
    expect(ids).toContain(2093);
    expect(ids).not.toContain(2095);
    expect(ids).not.toContain(2094);
  });

  it('avatar_refresh_list: a moderator of a game in Sign-up or In Progress is checked, though not playing', async () => {
    const ids = (await callProc<{ id: number }>('jobs', 'avatar_refresh_list')).map((r) => Number(r.id));
    expect(ids).toContain(2091);
    expect(ids).not.toContain(2090);
  });
});
