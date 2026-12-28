// Posting a changed vote tally in the game's thread, as Cassandra (inventory:
// bin/collect_posts_fast.sh with get_tally.pl, get_tally_inverted.pl and
// post_thread_pipe.pl). The collector calls it after a game's vote scan left
// updated_tally set (src/jobs/collector.ts).
//
// The text is tallyPost() (src/votes/tallyData.ts: the tally, a dashed line,
// the tally by voter); the reply answers the newest post the collector has
// seen. Then votes_tally_posted clears the flag. Tally posts don't go through
// the BGG outbox: the flag is their queue.
//   sent      flag cleared
//   failed    flag kept: the game's next collection tries again (BGG refused
//             or couldn't be reached; nothing was posted)
//   unknown   flag cleared, as the old collector always did: the post may be
//             there already, and posting again could make two (the next
//             change posts a fresh tally)
//   off       writing to BGG is off (or this thread isn't allowed here): flag
//             kept, nothing done

import type { BggWriter } from '../bgg/write.ts';
import { callProc } from '../db/callProc.ts';
import { tallyPost } from '../votes/tallyData.ts';

/** A tally post's outcome: sent, failed, unknown, off (writing to BGG is off here), or none (no tally to show). */
export type TallyPostResult = 'sent' | 'failed' | 'unknown' | 'off' | 'none';

/** A game whose tally changed and should be posted in its thread. */
export interface TallyToPost {
  gameId: number;
  threadId: number;
  /** The post the reply answers (the newest seen), or null. */
  replyTo: number | null;
}

/**
 * Makes the collector's tally poster: it writes the tally text and replies in the thread as Cassandra, then clears the game's flag as the outcome says.
 *
 * @param writer - The BGG writer, or null while writing is off.
 * @param log - Where to log each outcome.
 * @param text - The tally post's text for a game, or null (tests pass their own).
 */
export function tallyPoster(
  writer: BggWriter | null,
  log: (line: string) => void,
  text: (gameId: number) => Promise<string | null> = (gameId) => tallyPost(gameId),
): (t: TallyToPost) => Promise<TallyPostResult> {
  return async ({ gameId, threadId, replyTo }) => {
    if (!writer || !writer.allowsThread(threadId)) return 'off';
    const body = await text(gameId);
    if (body === null) {
      // No tally to show (the vote counter is off): nothing waits.
      await callProc('jobs', 'votes_tally_posted', [gameId]);
      return 'none';
    }
    const r = await writer.reply(threadId, replyTo, body);
    const tag = `[collect] game ${gameId}`;
    if (r.kind === 'sent') {
      await callProc('jobs', 'votes_tally_posted', [gameId]);
      log(`${tag}: tally posted${r.postId ? ` (post ${r.postId})` : ''}`);
      return 'sent';
    }
    if (r.kind === 'unknown') {
      await callProc('jobs', 'votes_tally_posted', [gameId]);
      log(`${tag}: tally post's result unknown (${r.reason}); not posted again`);
      return 'unknown';
    }
    log(`${tag}: tally post failed (${r.reason}); tried again at the next collection`);
    return r.notAllowed ? 'off' : 'failed';
  };
}
