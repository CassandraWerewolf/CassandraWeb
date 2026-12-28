// The scanner's invented test cases (votes-golden/scan.cases.json) as scanner input.
import type { ApplyGame } from '../../src/votes/apply.ts';
import type { Nickname, ScanGame, ScanInput, ScanPerson, ScanPlayer } from '../../src/votes/scanner.ts';

/** One invented scanner case, as scan.cases.json holds it: times as database text. */
export interface ScanCase {
  id: string;
  game: ScanGame;
  living: ScanPlayer[];
  moderators: ScanPerson[];
  seats: { holders: (ScanPerson & { startedAt: string | null })[] }[];
  nicknames: Nickname[];
  /** Times as the database holds them: "YYYY-MM-DD HH:MM:SS". */
  posts: { articleId: number; userId: number; time: string; text: string; numEdits: number }[];
  start: ApplyGame;
}

/** "2026-01-02 08:10:00" as ms (the zone doesn't matter: only order is compared). */
export const ms = (t: string): number => Date.parse(`${t.replace(' ', 'T')}Z`);

/** A case as the scanner's input, with its times in milliseconds. */
export function scanInput(c: ScanCase): ScanInput {
  return {
    game: c.game,
    living: c.living,
    moderators: c.moderators,
    seats: c.seats.map((s) => ({
      holders: s.holders.map((h) => ({ userId: h.userId, name: h.name, startedAt: h.startedAt === null ? null : ms(h.startedAt) })),
    })),
    nicknames: c.nicknames,
    posts: c.posts.map((p) => ({ ...p, time: ms(p.time) })),
  };
}
