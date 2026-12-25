// The activity check at dawn, from Day 2 (old check_player_activity): a
// living seat whose player hasn't posted in the thread since the last dawn
// is marked as needing a replacement, and the thread is asked for one.
//
// Fixed old bug 18: a player who took the seat after the last dawn isn't
// flagged (the old code flagged a replacement who had just stepped in). A
// seat already waiting for a replacement isn't asked for again (the old
// code posted the request again every dawn).

export interface ActivitySeat {
  id: number;
  alive: boolean;
  /** Already waiting for a replacement (need_replace). */
  needReplace: boolean;
  /** When its player took the seat. */
  heldSince: Temporal.Instant;
  /** Its player's latest post in the game, if any. */
  lastPost: Temporal.Instant | null;
}

/** The seats to mark at the dawn ending night `day` (none before Day 2). */
export function inactiveSeats(seats: readonly ActivitySeat[], lastDawn: Temporal.Instant, day: number): number[] {
  if (day < 1) return [];
  const before = (t: Temporal.Instant): boolean => Temporal.Instant.compare(t, lastDawn) < 0;
  return seats
    .filter((s) => s.alive && !s.needReplace && before(s.heldSince) && (s.lastPost === null || before(s.lastPost)))
    .map((s) => s.id);
}
