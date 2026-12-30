// The deleted-accounts job without a database or BGG (src/jobs/deletedAccounts.ts):
// callProc stubbed, a fake BGG re-check. Each account is checked once more
// before anything is done; one BGG knows again is unmarked and its games are
// left alone; one BGG can't be asked about waits. Then cancel, unseat and one
// GeekMail per Admin and Staff user about games in progress. A dry run asks
// BGG nothing and changes nothing.
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

const { deletedAccountsDaily, deletedAccountsRun, orphanMail } = await import('../../src/jobs/deletedAccounts.ts');

const acc = (id: number, name: string) => ({ id, name });
const LIST = [
  { step: 'cancel', id: 1, title: 'Solo', thread_id: 101, seat_id: null, accounts: JSON.stringify([acc(7, 'Gone')]) },
  { step: 'cancel', id: 2, title: 'Back', thread_id: 102, seat_id: null, accounts: JSON.stringify([acc(8, 'Back Again')]) },
  { step: 'unseat', id: 3, title: 'Other', thread_id: 103, seat_id: 301, accounts: JSON.stringify([acc(7, 'Gone')]) },
  { step: 'unseat', id: 4, title: 'Played', thread_id: 104, seat_id: 401, accounts: JSON.stringify([acc(7, 'Gone')]) },
  { step: 'unseat', id: 5, title: 'Unknown', thread_id: 105, seat_id: 501, accounts: JSON.stringify([acc(9, 'Ask Later')]) },
  { step: 'notify', id: 6, title: 'Running', thread_id: 106, seat_id: null, accounts: JSON.stringify([acc(7, 'Gone')]) },
];
const BGG: Record<string, 'deleted' | 'found' | 'error'> = { Gone: 'deleted', 'Back Again': 'found', 'Ask Later': 'error' };

describe('the deleted-accounts job', () => {
  beforeEach(() => {
    calls.length = 0;
    answers = {
      deleted_accounts_list: () => LIST,
      avatar_bgg_deleted_set: () => [],
      game_cancel_deleted_mods: () => [{ canceled: 1 }],
      seat_remove_deleted: (p) => {
        if (p[1] === 401) throw new Error('seat_has_history');
        return [{ removed: 1 }];
      },
      games_orphan_notice: () => [{ id: 6 }],
      staff_mail_list: () => [acc(1, 'Admin'), acc(5, 'Staff')],
      bgg_mail_user_add: () => [{ id: 99 }],
    };
  });

  it('re-checks each account once, then cancels, unseats and reports only what is still deleted', async () => {
    const asked: string[] = [];
    const log: string[] = [];
    const r = await deletedAccountsRun({
      log: (l) => log.push(l),
      apply: true,
      recheck: async (name) => (asked.push(name), BGG[name]!),
      sleep: async () => {},
    });
    expect(asked).toEqual(['Gone', 'Back Again', 'Ask Later']);
    expect(r).toMatchObject({ canceled: [1], unseated: [301], reported: [6], found: [8], waiting: 2 });
    expect(r.mailed.map((m) => m.id)).toEqual([1, 5]);
    expect(calls.map((c) => c.name)).toEqual([
      'deleted_accounts_list', 'avatar_bgg_deleted_set', 'game_cancel_deleted_mods', 'seat_remove_deleted', 'seat_remove_deleted',
      'games_orphan_notice', 'staff_mail_list', 'bgg_mail_user_add', 'bgg_mail_user_add',
    ]);
    expect(calls.find((c) => c.name === 'avatar_bgg_deleted_set')!.params).toEqual([8, 0]);
    expect(calls.find((c) => c.name === 'games_orphan_notice')!.params).toEqual(['[6]']);
    const mails = calls.filter((c) => c.name === 'bgg_mail_user_add').map((c) => [c.params[0], c.params[1]]);
    expect(mails).toEqual([[1, 'Game "Running" has no moderator left on BGG'], [5, 'Game "Running" has no moderator left on BGG']]);
    expect(log).toContain('[deleted] game 4, seat 401: left on the list (seat_has_history)');
    expect(log.join('\n')).not.toMatch(/Gone|Back Again|Ask Later/);
  });

  it('a dry run lists what it would do and asks BGG nothing', async () => {
    const recheck = vi.fn();
    const r = await deletedAccountsRun({ log: () => {}, apply: false, recheck });
    expect(recheck).not.toHaveBeenCalled();
    expect(calls.map((c) => c.name)).toEqual(['deleted_accounts_list', 'staff_mail_list']);
    expect(r).toMatchObject({ canceled: [1, 2], unseated: [301, 401, 501], reported: [6] });
  });

  it('without a BGG token nothing is done (it must re-check first)', async () => {
    const log: string[] = [];
    expect(await deletedAccountsDaily({ log: (l) => log.push(l), bggToken: null })).toBe(
      '0 canceled, 0 taken off sign-up lists, 0 games reported to 0 Admin and Staff, 0 accounts found on BGG again, 6 waiting',
    );
    expect(calls.map((c) => c.name)).toEqual(['deleted_accounts_list']);
    expect(log[0]).toMatch(/BGG_API_TOKEN is not set/);
  });

  it('nothing to do: BGG is not asked', async () => {
    answers.deleted_accounts_list = () => [];
    const recheck = vi.fn();
    await deletedAccountsRun({ log: () => {}, apply: true, recheck });
    expect(recheck).not.toHaveBeenCalled();
  });

  it("the Admin and Staff GeekMail lists each game, its moderators and its page, and says Cassandra's words", () => {
    const g = (id: number, title: string, names: string[]) => ({ step: 'notify' as const, id, title, thread_id: 1000 + id, seat_id: null, accounts: names.map((n, i) => acc(i + 1, n)) });
    expect(orphanMail([g(1, 'Alpha', ['Gone'])])).toEqual({
      subject: 'Game "Alpha" has no moderator left on BGG',
      body:
        'The BGG account of every moderator of this game in progress has been deleted, so nobody can moderate it:\n\n' +
        '- "Alpha" (moderated by Gone)\n  https://cassandrawerewolf.com/game/1001\n\n' +
        'On its game page you can add a moderator, or close the game.\n',
    });
    const two = orphanMail([g(1, 'Alpha', ['Gone']), g(2, 'Beta', ['A', 'B'])]);
    expect(two.subject).toBe('2 games in progress have no moderator left on BGG');
    expect(two.body).toContain('accounts of every moderator of these games in progress have been deleted, so nobody can moderate them');
    expect(two.body).toContain('- "Beta" (moderated by A, B)\n  https://cassandrawerewolf.com/game/1002\n');
    expect(two.body).not.toMatch(/cassy|lynch/i);
  });
});
