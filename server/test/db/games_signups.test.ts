// games_signups: the front page's sign-up lists (sql/procedures/games/games_signups.sql).
import { describe, expect, it } from 'vitest';
import { callProc } from '../../src/db/callProc.ts';
import { useCallProc, withFixtures } from './helpers.ts';

useCallProc();

interface SignupRow {
  panel: string;
  id: number;
  thread_id: number;
  title: string;
  complex: string;
  swf: string;
  start_date: string | null;
  lynch_time: string | null;
  na_deadline: string | null;
  day_length: string | null;
  night_length: string | null;
  automod: number;
  num_players: number;
  max_players: number | null;
  moderators: { id: number; name: string }[] | null;
}

const COLUMNS = [
  'panel', 'id', 'thread_id', 'title', 'complex', 'swf', 'start_date', 'lynch_time', 'na_deadline',
  'day_length', 'night_length', 'automod', 'num_players', 'max_players', 'moderators',
];
const PANELS = ['fast', 'standard', 'swf'];

describe('games_signups', () => {
  it('returns the documented columns, typed, panels in order', async () => {
    const rows = await callProc<SignupRow>('guest', 'games_signups');
    for (const r of rows) {
      expect(Object.keys(r)).toEqual(COLUMNS);
      expect(PANELS).toContain(r.panel);
      expect(typeof r.id).toBe('number');
      expect(typeof r.num_players).toBe('number');
      if (r.start_date !== null) expect(r.start_date).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
      if (r.moderators !== null) expect(Array.isArray(r.moderators)).toBe(true);
    }
    const panelOrder = rows.map((r) => PANELS.indexOf(r.panel));
    expect(panelOrder).toEqual([...panelOrder].sort((a, b) => a - b));
  });

  // Games 101-131 in the test data: one per rule (see fixtures.sql).
  it.runIf(withFixtures)('shows the right games, in the right order', async () => {
    const rows = await callProc<SignupRow>('player', 'games_signups');
    const ours = rows.filter((r) => r.id >= 100 && r.id < 200).map((r) => `${r.panel} ${r.id}`);
    expect(ours).toEqual([
      // fast: starts-when-full first (105), then by start date (101 in 2 days, automod 104 in 600)
      'fast 105', 'fast 101', 'fast 104',
      // left out: 102 started 5 days ago, 103 starts in 600 days, 106 stale (open 400 days), 107 no moderator, 108 no date
      // standard: by start date, no date first (automod 114), ties by id (112, 116)
      'standard 114', 'standard 112', 'standard 116', 'standard 111',
      // left out: 113 started 4 days ago, 115 no moderator
      // swf: no player limit first (125), then not full by fewest needed, fullest first, then full (122)
      'swf 125', 'swf 121', 'swf 128', 'swf 130', 'swf 126', 'swf 129', 'swf 127', 'swf 122',
      // left out: 123 full for 40 days, 124 open 400 days, 131 in progress
    ]);
  });

  it.runIf(withFixtures)('lists moderators by name and converts dates to UTC', async () => {
    const rows = await callProc<SignupRow>('guest', 'games_signups');
    const game = (id: number) => rows.find((r) => r.id === id);
    expect(game(111)?.moderators).toEqual([{ id: 8, name: 'Amy' }, { id: 7, name: 'Zed' }]);
    expect(game(126)?.moderators).toBeNull();
    expect(game(114)?.start_date).toBeNull();
    expect(game(121)?.num_players).toBe(2);
    expect(game(129)?.automod).toBe(1);
    // 101 starts NOW() + 2 days, stored in US Central like NOW() itself. Converted
    // right, that's 48 hours from now; read as if it were UTC, 5 or 6 hours off.
    const start = Date.parse(game(101)?.start_date ?? '');
    const hoursAhead = (start - Date.now()) / 3_600_000;
    expect(hoursAhead).toBeGreaterThan(47.5);
    expect(hoursAhead).toBeLessThan(48.5);
  });
});
