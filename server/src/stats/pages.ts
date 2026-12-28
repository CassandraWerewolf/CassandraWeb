// Fun Statistics, as the API uses them (step 5.4b). Every stat is worked out
// ahead of time by stats_refresh (sql/procedures/stats/; once a day in the jobs
// service, or by hand with npm run stats:refresh); this module only reads the
// stored answer as the logged-in user and turns it into the shapes of
// cassy-shared/api stats.ts.

import { StatColumn, StatRow, type StatResult, type Stats, type StatTop } from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { PermissionDenied } from '../permissions.ts';

/** A JSON column (text, or already parsed by the driver) checked against `shape`. */
const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);

const CountsRow = z.object({
  all_games: z.coerce.number(),
  evil_wins: z.coerce.number(),
  good_wins: z.coerce.number(),
  other_wins: z.coerce.number(),
  in_progress: z.coerce.number(),
});

const ListRow = z.object({ id: z.number(), title: z.string(), row_count: z.coerce.number(), refreshed_at: z.string() });

const InfoRow = z.object({
  id: z.number(),
  title: z.string(),
  columns: json(z.array(StatColumn)),
  row_count: z.coerce.number(),
  refreshed_at: z.string(),
});

const DataRow = z.object({ pos: z.coerce.number(), data: json(StatRow) });

/**
 * Checks that someone is logged in.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): void {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
}

/** How many rows a top asks for; null for all. */
export function topRows(top: StatTop): number | null {
  return top === 'all' ? null : Number(top);
}

/** The game counts and the list of stats (the Fun Stats page). */
export async function statsPage(auth: RequestAuth): Promise<Stats> {
  requireUser(auth);
  const [countRows, listRows] = await Promise.all([
    callProc(auth.account, 'front_counts'),
    callProc(auth.account, 'stats_list'),
  ]);
  const c = CountsRow.parse(countRows[0]);
  return {
    counts: { all: c.all_games, evil: c.evil_wins, good: c.good_wins, other: c.other_wins, inProgress: c.in_progress },
    stats: listRows.map((raw) => {
      const r = ListRow.parse(raw);
      return { id: r.id, title: r.title, rowCount: r.row_count, refreshedAt: r.refreshed_at };
    }),
  };
}

/** One stat's first rows; an unknown stat is a 404 (stat_not_found, from stat_info). */
export async function statResult(auth: RequestAuth, statId: number, top: StatTop): Promise<StatResult> {
  requireUser(auth);
  const info = InfoRow.parse((await callProc(auth.account, 'stat_info', [statId]))[0]);
  const rows = (await callProc(auth.account, 'stat_rows', [statId, topRows(top)])).map((raw) => DataRow.parse(raw).data);
  return {
    id: info.id,
    title: info.title,
    columns: info.columns,
    rowCount: info.row_count,
    refreshedAt: info.refreshed_at,
    rows,
  };
}
