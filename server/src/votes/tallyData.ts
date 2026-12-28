// Reading the tally from the database (procedures tally_rows, tally_game,
// game_non_voters) for the tally pages, the card tally and Cassandra's post.
// The tally itself is built in src/votes/tally.ts.

import { z } from 'zod';
import { callProc, type DbAccount } from '../db/callProc.ts';
import { dayTally, NEW_TALLY, tallyPostText, type Named, type TallyOptions, type TallyRow, type TieBreak } from './tally.ts';

/** A database flag (0 or 1) as a boolean. */
const flag = z.coerce.number().transform((n) => n === 1);
/** A JSON column (text, or already parsed by the driver) checked against `shape`. */
const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);

const RowShape = z
  .object({
    day: z.number(),
    vote_count: z.number(),
    voter_id: z.number(),
    voter: z.string().nullable(),
    voter_rank: z.coerce.number(),
    votee_id: z.number().nullable(),
    votee: z.string().nullable(),
    misc: z.string().nullable(),
    unvote: flag,
    nightfall: flag,
  })
  .transform(
    (r): TallyRow => ({
      day: r.day,
      voteCount: r.vote_count,
      voterId: r.voter_id,
      voter: r.voter,
      voterRank: r.voter_rank,
      voteeId: r.votee_id,
      votee: r.votee,
      misc: r.misc,
      unvote: r.unvote,
      nightfall: r.nightfall,
    }),
  );

/** A person row; a missing name becomes ''. */
const NamedShape = z.object({ id: z.number(), name: z.string().nullable() }).transform((n): Named => ({ id: n.id, name: n.name ?? '' }));

const GameShape = z.object({
  day: z.number(),
  phase: z.enum(['day', 'night']),
  auto_vt: z.enum(['No', 'lhv', 'lhlv']),
  updated_tally: z.coerce.number(),
  thread_id: z.number().nullable(),
  lynch_time: z.string().nullable(),
  na_deadline: z.string().nullable(),
  living: z.coerce.number(),
  seats: z.coerce.number(),
  not_voting: json(z.array(NamedShape)),
});
/** A game's tally settings and counts, as tally_game returns them. */
export type TallyGame = z.infer<typeof GameShape>;

/** The old tally page's rule: lhv when chosen, else lhlv (also for a game with no vote counter). */
export function tieBreakOf(autoVt: string): TieBreak {
  return autoVt === 'lhv' ? 'lhv' : 'lhlv';
}

/** A game's vote rows for the tally (tally_rows): one day, or every day when `day` is null. */
export async function loadTallyRows(account: DbAccount, gameId: number, day: number | null): Promise<TallyRow[]> {
  return (await callProc(account, 'tally_rows', [gameId, day])).map((r) => RowShape.parse(r));
}

/** The game's tally settings; null for an unknown game. */
export async function loadTallyGame(account: DbAccount, gameId: number): Promise<TallyGame | null> {
  const [row] = await callProc(account, 'tally_game', [gameId]);
  return row ? GameShape.parse(row) : null;
}

/** Everyone not voting, per day (game_non_voters). */
export async function loadNonVoters(account: DbAccount, gameId: number): Promise<(Named & { day: number })[]> {
  return (await callProc(account, 'game_non_voters', [gameId])).map((r) =>
    z.object({ day: z.number(), user_id: z.number(), name: z.string().nullable() }).transform((n) => ({ day: n.day, id: n.user_id, name: n.name ?? '' })).parse(r),
  );
}

/** Cassandra's tally post for the game's current day; null for an unknown game or one with no vote counter. */
export async function tallyPost(gameId: number, options: Readonly<TallyOptions> = NEW_TALLY, account: DbAccount = 'jobs'): Promise<string | null> {
  const game = await loadTallyGame(account, gameId);
  if (!game || game.auto_vt === 'No') return null;
  const rows = await loadTallyRows(account, gameId, game.day);
  const tally = dayTally(game.day, rows, game.not_voting, tieBreakOf(game.auto_vt), options);
  return tallyPostText(
    { tieBreak: game.auto_vt, living: game.living, seats: game.seats, lynchTime: game.lynch_time, naDeadline: game.na_deadline },
    tally,
  );
}
