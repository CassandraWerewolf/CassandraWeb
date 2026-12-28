// The daily jobs without a database or BGG: the schedule (once a day, a
// missed day caught up after a restart, never twice), each job in its own
// try/catch, the daily loop in the service, and each job's flow with
// callProc stubbed: the stale-game job (its GeekMails' words too), the avatar
// refresh (a fake refresh, never BGG), the live-event trim and the Fun
// Statistics.
import { mkdtemp, rm, utimes, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

const { dailyRound, dailyTime, dueDay, refreshStats, trimLiveEvents } = await import('../../src/jobs/daily.ts');
const { runService } = await import('../../src/jobs/service.ts');
const { byModerator, canceledMail, dayText, deadlineText, staleGamesDaily, staleGamesRun, warningMail } = await import('../../src/jobs/staleGames.ts');
const { avatarsDaily, avatarsRun } = await import('../../src/jobs/avatars.ts');
type StaleGame = import('../../src/jobs/staleGames.ts').StaleGame;

const at = (iso: string) => () => Temporal.Instant.from(iso);

/** job_daily_claim and job_daily_done on a Map, as Job_runs keeps them across restarts. */
function fakeRuns() {
  const days = new Map<string, string>();
  const results = new Map<string, string>();
  return {
    days,
    results,
    claim: async (name: string, day: string) => {
      const last = days.get(name);
      if (last !== undefined && last >= day) return false;
      days.set(name, day);
      return true;
    },
    done: async (name: string, result: string) => void results.set(name, result),
  };
}

beforeEach(() => {
  calls.length = 0;
  answers = {};
});

describe('the daily schedule', () => {
  it('reads HH:MM times, and works out the day due: today once its time has come, else yesterday', () => {
    expect(dailyTime('10:00')).toEqual({ hour: 10, minute: 0 });
    expect(dailyTime(' 23:59 ')).toEqual({ hour: 23, minute: 59 });
    expect(dailyTime('24:00')).toBeNull();
    expect(dailyTime('9:00')).toBeNull();
    expect(dueDay(Temporal.Instant.from('2026-12-25T09:59:59Z'))).toBe('2026-12-24');
    expect(dueDay(Temporal.Instant.from('2026-12-25T10:00:00Z'))).toBe('2026-12-25');
    expect(dueDay(Temporal.Instant.from('2026-12-25T00:30:00Z'), '00:15')).toBe('2026-12-25');
    expect(dueDay(Temporal.Instant.from('2027-01-01T05:00:00Z'), '06:00')).toBe('2026-12-31');
    expect(dueDay(Temporal.Instant.from('2026-12-25T10:00:00Z'), 'nonsense')).toBe('2026-12-25'); // the default, 10:00
  });

  it('runs each job once a day, however many checks and restarts', async () => {
    const runs = fakeRuns();
    let n = 0;
    const tasks = [{ name: 'one', run: async () => `run ${++n}` }];
    const log: string[] = [];
    const deps = { log: (l: string) => log.push(l), claim: runs.claim, done: runs.done };
    expect(await dailyRound(tasks, { ...deps, now: at('2026-12-25T10:00:30Z') })).toEqual(['one']);
    expect(await dailyRound(tasks, { ...deps, now: at('2026-12-25T10:01:30Z') })).toEqual([]);
    // A restart: a new round with the same Job_runs.
    expect(await dailyRound(tasks, { ...deps, now: at('2026-12-25T23:00:00Z') })).toEqual([]);
    expect(await dailyRound(tasks, { ...deps, now: at('2026-12-26T09:00:00Z') })).toEqual([]);
    expect(await dailyRound(tasks, { ...deps, now: at('2026-12-26T10:00:00Z') })).toEqual(['one']);
    expect(n).toBe(2);
    expect(runs.results.get('one')).toBe('run 2');
    expect(log[0]).toMatch(/^\[daily\] one \(2026-12-25\): run 1 in \d+\.\d s$/);
  });

  it('catches up a day missed while the service was down, once', async () => {
    const runs = fakeRuns();
    runs.days.set('one', '2026-12-22');
    let n = 0;
    const tasks = [{ name: 'one', run: async () => `run ${++n}` }];
    const deps = { log: () => {}, claim: runs.claim, done: runs.done };
    // Back up at 08:00: yesterday's run is due.
    expect(await dailyRound(tasks, { ...deps, now: at('2026-12-25T08:00:00Z') })).toEqual(['one']);
    expect(runs.days.get('one')).toBe('2026-12-24');
    expect(await dailyRound(tasks, { ...deps, now: at('2026-12-25T09:00:00Z') })).toEqual([]);
    expect(await dailyRound(tasks, { ...deps, now: at('2026-12-25T10:00:00Z') })).toEqual(['one']);
    expect(n).toBe(2);
  });

  it('runs every job in its own try/catch: a failure is logged and recorded, the others still run', async () => {
    const runs = fakeRuns();
    const log: string[] = [];
    const tasks = [
      { name: 'first', run: async () => 'ok' },
      { name: 'broken', run: async () => { throw new Error('boom'); } },
      { name: 'last', run: async () => 'fine' },
    ];
    expect(await dailyRound(tasks, { log: (l) => log.push(l), claim: runs.claim, done: runs.done, now: at('2026-12-25T11:00:00Z') })).toEqual(['first', 'broken', 'last']);
    expect(log).toContain('[daily] broken (2026-12-25) failed: boom');
    expect(runs.results.get('broken')).toBe('failed: boom');
    expect(runs.results.get('last')).toBe('fine');
    // A failed job waits for the next day.
    expect(await dailyRound(tasks, { log: () => {}, claim: runs.claim, done: runs.done, now: at('2026-12-25T12:00:00Z') })).toEqual([]);
  });

  it("skips a job whose claim can't reach the database (tried again at the next check), and survives a failed record", async () => {
    const runs = fakeRuns();
    const log: string[] = [];
    let down = true;
    const claim = async (name: string, day: string) => {
      if (down && name === 'a') throw new Error('database down');
      return runs.claim(name, day);
    };
    const done = async () => {
      throw new Error('no record');
    };
    const tasks = [{ name: 'a', run: async () => 'A' }, { name: 'b', run: async () => 'B' }];
    const now = at('2026-12-25T11:00:00Z');
    expect(await dailyRound(tasks, { log: (l) => log.push(l), claim, done, now })).toEqual(['b']);
    expect(log).toContain("[daily] a: couldn't claim the run for 2026-12-25 (tried again at the next check): database down");
    expect(log).toContain("[daily] b: couldn't record the result: no record");
    down = false;
    expect(await dailyRound(tasks, { log: () => {}, claim, done, now })).toEqual(['a']);
  });

  it('the live-event trim reports what it deleted', async () => {
    answers.live_events_trim = () => [{ deleted: '12' }];
    expect(await trimLiveEvents()).toBe('12 live events deleted');
  });

  it('the Fun Statistics report how many stats were worked out', async () => {
    answers.stats_refresh = () => [{ stat_id: 1 }, { stat_id: 2 }, { stat_id: 3 }];
    expect(await refreshStats()).toBe('3 Fun Statistics worked out');
  });
});

describe('the daily loop in the jobs service', () => {
  afterEach(() => vi.useRealTimers());

  it('checks beside the rounds, rings the doorbell after a check that ran something, and stops with the service', async () => {
    answers.collector_due_games = () => [];
    const stop = new AbortController();
    const runs = fakeRuns();
    const log: string[] = [];
    let ran = 0;
    let rings = 0;
    const run = runService({
      deps: { fetchThread: async () => null, scanVotes: async () => ({ updatedTally: null }), log: (l: string) => log.push(l) },
      signal: stop.signal, roundMs: 60_000, dailyCheckMs: 2,
      ring: async () => void rings++,
      daily: [{ name: 'job', run: async () => `ran ${++ran}` }],
      dailyDeps: { claim: runs.claim, done: runs.done, now: at('2026-12-25T11:00:00Z') },
    });
    await new Promise((r) => setTimeout(r, 40));
    stop.abort();
    expect(await run).toBe(1);
    expect(ran).toBe(1);
    expect(rings).toBe(2); // the round's one (no start tasks), and the daily check's one
    expect(log.some((l) => l.startsWith('[daily] job (2026-12-25): ran 1'))).toBe(true);
  });

  it('logs a check that fails and goes on', async () => {
    answers.collector_due_games = () => [];
    const stop = new AbortController();
    const log: string[] = [];
    let checks = 0;
    const run = runService({
      deps: { fetchThread: async () => null, scanVotes: async () => ({ updatedTally: null }), log: (l: string) => log.push(l) },
      signal: stop.signal, roundMs: 60_000, dailyCheckMs: 2,
      daily: [{ name: 'job', run: async () => 'x' }],
      dailyDeps: {
        now: () => {
          if (++checks === 1) throw new Error('clock broke');
          return Temporal.Instant.from('2026-12-25T11:00:00Z');
        },
        claim: async () => false,
      },
    });
    await new Promise((r) => setTimeout(r, 30));
    stop.abort();
    await run;
    expect(log).toContain('[daily] check failed: clock broke');
    expect(checks).toBeGreaterThan(2);
  });
});

const game = (over: Partial<StaleGame> & { id: number }): StaleGame => ({
  title: `Game ${over.id}`, thread_id: 9000 + over.id, start_date: '2026-11-05 18:00:00', full_since: null, stale_notice_at: null,
  reason: 'date', step: 'warn', moderators: [{ id: 1, name: 'Mod A' }], ...over,
});

describe('the stale-game job', () => {
  it("writes dates as the old job did, on the game clock", () => {
    expect(dayText('2026-12-05 18:00:00')).toBe('December 5, 2026');
    expect(dayText(null)).toBe('an unknown day');
    // 03:00 UTC on Dec 25 is still Dec 24 in Chicago: 14 days on is Jan 7.
    expect(deadlineText(Temporal.Instant.from('2026-12-25T03:00:00Z'))).toBe('Thursday, January 7');
    expect(deadlineText(Temporal.Instant.from('2026-12-25T12:00:00Z'))).toBe('Friday, January 8');
  });

  it('a warning for one game, and for several of each kind', () => {
    const one = warningMail([game({ id: 1, title: 'Moon' })], 'Friday, January 8');
    expect(one.subject).toBe('Your game "Moon" will be canceled on Friday, January 8');
    expect(one.body).toBe(
      "Cassandra's sign-up list now hides this game of yours as stale:\n\n" +
        '- "Moon" (was to start November 5, 2026)\n  https://cassandrawerewolf.com/game/9001\n\n' +
        'Players can still find it and join.\n\n' +
        'A start date that has passed: if the game is still going ahead, set a new start date on its game page.\n\n' +
        "If it isn't going ahead, you can cancel it now on its game page: Moderator Controls, \"Cancel this game\".\n\n" +
        'Otherwise Cassandra will cancel it on Friday, January 8.\n',
    );
    const many = warningMail(
      [game({ id: 2, reason: 'full', full_since: '2026-10-01 12:00:00' }), game({ id: 3, reason: 'open', start_date: '2025-11-01 12:00:00' })],
      'Friday, January 8',
    );
    expect(many.subject).toBe('2 of your games will be canceled on Friday, January 8');
    expect(many.body).toContain('- "Game 2" (full since October 1, 2026, not started)\n');
    expect(many.body).toContain('- "Game 3" (open since November 1, 2025, still not full)\n');
    expect(many.body).toContain('- A full game: start it.\n- A game that hasn');
    expect(many.body).not.toContain('A start date that has passed');
    expect(many.body).toContain('Otherwise Cassandra will cancel them on');
  });

  it('a cancel notice for one game and for several', () => {
    const one = canceledMail([game({ id: 1, title: 'Moon' })]);
    expect(one).toEqual({
      subject: 'Your game "Moon" has been canceled',
      body:
        'Cassandra has canceled this game of yours:\n\n- "Moon" (was to start November 5, 2026)\n  https://cassandrawerewolf.com/game/9001\n\n' +
        'It was stale, and nothing changed in the 14 days after her notice. Her sign-up post in the game thread now says the game is canceled, and nobody can join.\n',
    });
    expect(canceledMail([game({ id: 1 }), game({ id: 2 })]).subject).toBe('2 of your games have been canceled');
  });

  it("groups games by moderator, by name (ignoring case, numbers in order)", () => {
    const a = { id: 1, name: 'mod 10' };
    const b = { id: 2, name: 'Mod 9' };
    const c = { id: 3, name: 'Alpha' };
    const groups = byModerator([game({ id: 1, moderators: [a, b] }), game({ id: 2, moderators: [b] }), game({ id: 3, moderators: [c, a] })]);
    expect(groups.map(([m, gs]) => [m.id, gs.map((g) => g.id)])).toEqual([[3, [3]], [2, [1, 2]], [1, [1, 3]]]);
  });

  const row = (over: Record<string, unknown>) => ({
    id: 1, title: 'G', thread_id: 9001, start_date: '2026-11-05 18:00:00', full_since: null, stale_notice_at: null, reason: 'date',
    step: 'warn', moderators: '[{"id": 7, "name": "Mod A"}]', ...over,
  });

  it('a run: tidy, cancel what is still stale, warn the rest, one GeekMail per moderator and kind through the outbox', async () => {
    const log: string[] = [];
    answers = {
      stale_games_tidy: () => [{ filled: 1, forgotten: '2' }],
      stale_games_list: () => [
        row({ id: 11, step: 'cancel', stale_notice_at: '2026-12-01 10:00:00' }),
        row({ id: 12, step: 'cancel', stale_notice_at: '2026-12-01 10:00:00' }),
        row({ id: 21, step: 'warn', moderators: '[{"id": 7, "name": "Mod A"}, {"id": 8, "name": "Mod B"}]' }),
        row({ id: 22, step: 'warn' }),
        row({ id: 31, step: 'fill', reason: null }),
      ],
      game_cancel_stale: ([id]) => [{ canceled: id === 11 ? 1 : 0, reason: 'date', player_list_id: null }],
      stale_games_warn: ([ids]) => (JSON.parse(String(ids)) as number[]).filter((id) => id !== 22).map((id) => ({ id })),
      bgg_mail_user_add: () => [{ id: 1 }],
    };
    const r = await staleGamesRun((l) => log.push(l), { apply: true, now: Temporal.Instant.from('2026-12-25T12:00:00Z') });
    expect(r).toMatchObject({ apply: true, filled: 1, forgotten: 2, canceled: [11], warned: [21] });
    expect(calls.map((c) => c.name)).toEqual([
      'stale_games_tidy', 'stale_games_list', 'game_cancel_stale', 'game_cancel_stale', 'stale_games_warn',
      'bgg_mail_user_add', 'bgg_mail_user_add', 'bgg_mail_user_add',
    ]);
    expect(calls.find((c) => c.name === 'stale_games_warn')!.params).toEqual(['[21,22]']);
    const mails = calls.filter((c) => c.name === 'bgg_mail_user_add').map((c) => [c.params[0], c.params[1]]);
    expect(mails).toEqual([
      [7, 'Your game "G" has been canceled'],
      [7, 'Your game "G" will be canceled on Friday, January 8'],
      [8, 'Your game "G" will be canceled on Friday, January 8'],
    ]);
    expect(log).toContain('[stale] filled in full_since for 1, cleared 2 warnings');
    expect(log).toContain('[stale] game 11: canceled (date)');
    expect(log).not.toContain('[stale] game 12: canceled (date)');
    expect(log.join('\n')).not.toMatch(/Mod A|"G"/); // ids only in the log
  });

  it('a dry run changes nothing and says what it would do', async () => {
    const log: string[] = [];
    answers = {
      stale_games_list: () => [row({ id: 11, step: 'cancel' }), row({ id: 21, step: 'warn' }), row({ id: 31, step: 'forget', reason: null })],
    };
    const r = await staleGamesRun((l) => log.push(l), { apply: false });
    expect(calls.map((c) => c.name)).toEqual(['stale_games_list']);
    expect(r).toMatchObject({ apply: false, filled: 0, forgotten: 1, canceled: [11], warned: [21] });
    expect(r.mails.map((m) => [m.to.id, m.kind, m.games])).toEqual([[7, 'canceled', [11]], [7, 'warning', [21]]]);
    expect(log).toContain('[stale] game 11: would cancel (date)');
    expect(log).toContain('[stale] user 7: would GeekMail: warning, 1 game(s)');
  });

  it('the daily line, on a quiet day', async () => {
    answers = { stale_games_tidy: () => [{ filled: 0, forgotten: 0 }], stale_games_list: () => [] };
    expect(await staleGamesDaily(() => {})).toBe('0 canceled, 0 warned, 0 GeekMails queued, 0 filled in, 0 warnings cleared');
  });
});

describe('the avatar job', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cassy-avatars-'));
    const old = Date.now() / 1000 - 7200;
    for (const f of ['1-100.webp', '2-200.webp', '3-300.webp', 'notes.txt']) {
      await writeFile(join(dir, f), 'x');
      await utimes(join(dir, f), old, old);
    }
    answers = {
      avatar_refresh_list: () => [{ id: 1, name: 'A', avatar: '1-100.webp' }, { id: '2', name: 'B', avatar: null }, { id: 3, name: 'C', avatar: null }],
      avatar_names: () => [{ avatar: '1-100.webp' }, { avatar: '2-200.webp' }],
    };
  });
  afterEach(async () => rm(dir, { recursive: true, force: true }));

  it('refreshes one player at a time with a pause between, counts each result, then deletes the unused files', async () => {
    const log: string[] = [];
    const sleeps: number[] = [];
    const seen: unknown[] = [];
    const refresh = (async (id: number, name: string, current: string | null, opts: { bggToken: string }) => {
      seen.push([id, name, current, opts.bggToken]);
      if (id === 3) throw new Error('BGG broke');
      return id === 1 ? 'unchanged' : id === 4 ? 'deleted' : 'updated';
    }) as never;
    const list = answers.avatar_refresh_list!;
    answers.avatar_refresh_list = (params) => [...list(params), { id: 4, name: 'D', avatar: null }];
    const r = await avatarsRun({ dir, bggToken: 't', log: (l) => log.push(l), apply: true, sleep: async (ms) => void sleeps.push(ms), refresh });
    expect(seen).toEqual([[1, 'A', '1-100.webp', 't'], [2, 'B', null, 't'], [3, 'C', null, 't'], [4, 'D', null, 't']]);
    expect(sleeps).toEqual([2000, 2000, 2000]);
    expect(r).toEqual({ players: 4, counts: { updated: 1, unchanged: 1, none: 0, deleted: 1, error: 1 }, swept: 1 });
    expect(log).toEqual([
      '[avatars] user 2: updated',
      '[avatars] user 3: BGG broke',
      '[avatars] user 3: error',
      '[avatars] user 4: BGG account deleted; skipped from now on',
    ]);
    expect((await readdir(dir)).sort()).toEqual(['1-100.webp', '2-200.webp', 'notes.txt']);
  });

  it('without a BGG token: no refresh, the sweep still runs', async () => {
    const log: string[] = [];
    let refreshed = 0;
    const refresh = (async () => {
      refreshed++;
      return 'updated';
    }) as never;
    expect(await avatarsDaily({ dir, bggToken: null, log: (l) => log.push(l), refresh })).toBe(
      '0 active players: 0 updated, 0 unchanged, 0 with no avatar, 0 BGG accounts deleted, 0 errors; 1 unused files deleted',
    );
    expect(refreshed).toBe(0);
    expect(log[0]).toMatch(/BGG_API_TOKEN is not set/);
  });

  it('a dry run asks BGG nothing and deletes nothing', async () => {
    let refreshed = 0;
    const refresh = (async () => {
      refreshed++;
      return 'updated';
    }) as never;
    const r = await avatarsRun({ dir, bggToken: 't', log: () => {}, apply: false, refresh });
    expect(refreshed).toBe(0);
    expect(r.swept).toBe(1);
    expect(await readdir(dir)).toHaveLength(4);
  });
});
