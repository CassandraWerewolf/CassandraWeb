// Fun Statistics (step 5.4b).
//
//   GET /api/stats               → Stats       login: the game counts and the list of stats
//   GET /api/stats/:id?top=      StatQuery → StatResult   login: one stat's first rows
//
// Every stat is worked out ahead of time (hourly, by the jobs service) and
// these only read the stored answer; refreshedAt says when it was worked
// out (UTC). A row is an object keyed by the stat's column keys: a player
// column holds {id, name}, a game column {id, number, title, threadId}, a
// date column "YYYY-MM-DD", numbers are numbers (a percent is 0-100).
import { z } from 'zod';
import { FrontCounts } from './games.ts';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();

export const StatColumnKind = z.enum(['player', 'game', 'int', 'decimal', 'percent', 'date', 'text']);
export type StatColumnKind = z.infer<typeof StatColumnKind>;

export const StatColumn = z.object({ key: z.string(), label: z.string(), kind: StatColumnKind });
export type StatColumn = z.infer<typeof StatColumn>;

export const StatPlayer = z.object({ id, name: z.string() });
export type StatPlayer = z.infer<typeof StatPlayer>;

export const StatGame = z.object({ id, number: z.number().int().nullable(), title: z.string(), threadId: id.nullable() });
export type StatGame = z.infer<typeof StatGame>;

/** One cell: a player, a game, a number, a date or text. */
export const StatValue = z.union([StatPlayer, StatGame, z.number(), z.string(), z.null()]);
export type StatValue = z.infer<typeof StatValue>;

export const StatRow = z.record(z.string(), StatValue);
export type StatRow = z.infer<typeof StatRow>;

/** A stat in the list to choose from. */
export const StatSummary = z.object({
  id,
  title: z.string(),
  rowCount: count,
  refreshedAt: z.string(),
});
export type StatSummary = z.infer<typeof StatSummary>;

export const Stats = z.object({
  /** The game counts shown under the page's title (on the old site: the front page). */
  counts: FrontCounts,
  /** By title. Empty until the stats are first worked out. */
  stats: z.array(StatSummary),
});
export type Stats = z.infer<typeof Stats>;

/** How many rows: the old page's Top 10 (the default), 25, 50 or All. */
export const StatTop = z.enum(['10', '25', '50', 'all']);
export type StatTop = z.infer<typeof StatTop>;

export const StatQuery = z.object({ top: StatTop.default('10') }).strict();
export type StatQuery = z.infer<typeof StatQuery>;

export const StatResult = z.object({
  id,
  title: z.string(),
  columns: z.array(StatColumn),
  /** All the stat's rows, whatever top asked for. */
  rowCount: count,
  refreshedAt: z.string(),
  rows: z.array(StatRow),
});
export type StatResult = z.infer<typeof StatResult>;
