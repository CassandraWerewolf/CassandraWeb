// The post collector: fetches the threads of the games that are due from BGG,
// saves their new posts, and scans them for votes (inventory:
// bin/collect_posts_fast.sh, bin/get_thread.py, bin/run_collect_posts.sh).
//
// One round, as the old one: the games due now (procedure collector_due_games:
// never collected, Fast, 5+ minutes since the last collection, or near the
// day-kill time; and once more after a game stops running), one at a time.
// For each: the thread's posts after the newest stored one
// (/xmlapi2/thread?minarticleid=), saved with the collection time in one
// transaction (collector_save_posts; a long thread in a few parts), then the
// vote scan for a game with
// the vote counter (src/jobs/votes.ts).
//
// What changed (Todd, 2026-12-24):
//   - A game's failure is logged and the round goes on (the old round
//     stopped at the first failure).
//   - A post by a BGG name no account has is still skipped, but logged with
//     its article id and counted.
//   - A changed tally is posted by postTally (src/jobs/tallyPost.ts, step 6)
//     when writing to BGG is on; while it's off, updated_tally stays set and
//     the round counts the tallies waiting.
// As before, a game whose thread BGG didn't send is marked collected anyway,
// so it is tried again on its usual schedule, not every round.

import { bggGet } from '../bgg/client.ts';
import { callProc } from '../db/callProc.ts';
import type { TallyPostResult, TallyToPost } from './tallyPost.ts';
import { parseThread, type ThreadArticle } from './thread.ts';

/** A long thread fetched from its first post can be large. */
export const THREAD_MAX_BYTES = 64_000_000;
/** How long fetching a thread may take, in ms. */
export const THREAD_TIMEOUT_MS = 60_000;

/** A game due for collection, as collector_due_games returns it. */
export interface DueGame {
  game_id: number;
  thread_id: number;
  last_article: number | null;
  auto_vt: string;
  /** 1: the game has stopped running; this is its last collection. */
  final: number | string;
}

/** What a collection needs: fetching from BGG, the vote scan, the tally post and a log. */
export interface CollectDeps {
  /** The thread's XML from BGG (articles from minArticleId on), or null when BGG didn't answer. */
  fetchThread: (threadId: number, minArticleId: number) => Promise<string | null>;
  /** Scans the game's new posts for votes; returns its updated_tally after the scan. */
  scanVotes: (gameId: number) => Promise<{ updatedTally: number | null }>;
  /** Posts a changed tally (src/jobs/tallyPost.ts); none: tallies are left waiting. */
  postTally?: (t: TallyToPost) => Promise<TallyPostResult>;
  log: (line: string) => void;
}

/** What one game's collection did. */
export interface GameCollected {
  gameId: number;
  final: boolean;
  /** False when BGG didn't answer, or the answer wasn't a thread. */
  fetched: boolean;
  /** New posts in the answer (after the newest stored one). */
  found: number;
  /** New posts saved. */
  inserted: number;
  /** New posts already in the database (another copy got there first). */
  alreadyStored: number;
  /** Article ids of posts by a BGG name no account has (skipped). */
  unknown: number[];
  /** Articles BGG sent that couldn't be read (no id or postdate). */
  unreadable: number;
  /** The vote scan left a changed tally to post. */
  tallyWaiting: boolean;
  /** What became of it (no postTally, or no change: undefined). */
  tallyPost?: TallyPostResult;
  /** What went wrong, if anything did. */
  error?: string;
}

/** One collector round: each game's result and how long it took, in ms. */
export interface RoundResult {
  games: GameCollected[];
  ms: number;
}

/** Fetches threads from BGG's XML API with the token (src/bgg/client.ts sends the one User-Agent). */
export function bggThreadFetcher(token: string, fetchImpl?: typeof fetch): CollectDeps['fetchThread'] {
  return async (threadId, minArticleId) => {
    const url = `https://boardgamegeek.com/xmlapi2/thread?id=${threadId}&minarticleid=${minArticleId}`;
    const options: Parameters<typeof bggGet>[1] = { bearer: token, maxBytes: THREAD_MAX_BYTES, timeoutMs: THREAD_TIMEOUT_MS };
    if (fetchImpl) options.fetch = fetchImpl;
    const body = await bggGet(url, options);
    return body === null ? null : new TextDecoder().decode(body);
  };
}

/** An error's message, for the log. */
const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The posts to save: after the newest stored one, each article once. */
export function newPosts(articles: readonly ThreadArticle[], lastArticle: number | null): ThreadArticle[] {
  const seen = new Set<number>();
  const out: ThreadArticle[] = [];
  for (const a of articles) {
    if (a.articleId <= (lastArticle ?? 0) || seen.has(a.articleId)) continue;
    seen.add(a.articleId);
    out.push(a);
  }
  return out;
}

/** The most JSON sent in one collector_save_posts call (MariaDB's packet limit is 16 MB by default). */
export const SAVE_PART_CHARS = 2_000_000;

/** The posts as collector_save_posts' JSON, in parts of at most SAVE_PART_CHARS (a longer post goes alone); at least one part. */
export function savingParts(posts: readonly ThreadArticle[], limit = SAVE_PART_CHARS): string[] {
  const parts: string[] = [];
  let part: ThreadArticle[] = [];
  let size = 2;
  for (const p of posts) {
    const n = postsJson([p]).length;
    if (part.length > 0 && size + n > limit) {
      parts.push(postsJson(part));
      part = [];
      size = 2;
    }
    part.push(p);
    size += n;
  }
  if (part.length > 0 || parts.length === 0) parts.push(postsJson(part));
  return parts;
}

/** The JSON collector_save_posts reads. */
export function postsJson(posts: readonly ThreadArticle[]): string {
  return JSON.stringify(
    posts.map((p) => ({ article_id: p.articleId, user_name: p.userName, time_stamp: p.timeStamp, text: p.text, num_edits: p.numEdits })),
  );
}

/**
 * Collects one game: fetches its thread's new posts, saves them, scans them for votes and posts a changed tally.
 *
 * @param game - The game, as collector_due_games gave it.
 * @param deps - The fetch, the vote scan, the tally poster and the log.
 * @returns What was done. A failure is logged and returned, never thrown, so the round goes on.
 */
export async function collectGame(game: DueGame, deps: CollectDeps): Promise<GameCollected> {
  const final = Number(game.final) === 1;
  const result: GameCollected = {
    gameId: game.game_id, final, fetched: false, found: 0, inserted: 0, alreadyStored: 0, unknown: [], unreadable: 0, tallyWaiting: false,
  };
  const tag = `[collect] game ${game.game_id}`;
  let posts: ThreadArticle[] = [];
  const xml = await deps.fetchThread(game.thread_id, game.last_article ?? 0);
  if (xml === null) {
    deps.log(`${tag}: BGG didn't answer for thread ${game.thread_id}`);
  } else {
    const parsed = parseThread(xml);
    if (parsed === null) {
      deps.log(`${tag}: BGG's answer for thread ${game.thread_id} isn't a thread`);
    } else {
      result.fetched = true;
      result.unreadable = parsed.unreadable;
      if (parsed.unreadable > 0) deps.log(`${tag}: ${parsed.unreadable} articles without an id or date, skipped`);
      posts = newPosts(parsed.articles, game.last_article);
    }
  }
  result.found = posts.length;
  // A long thread (a first or last collection) goes in parts, each well under
  // the database's packet limit; only the last part ends a last collection.
  const parts = savingParts(posts);
  for (let i = 0; i < parts.length; i++) {
    const last = i === parts.length - 1;
    const [saved] = await callProc<{ inserted: number | string; already_stored: number | string; unknown: number[] | string | null }>(
      'jobs',
      'collector_save_posts',
      [game.game_id, final && last ? 1 : 0, parts[i]!],
    );
    result.inserted += Number(saved?.inserted ?? 0);
    result.alreadyStored += Number(saved?.already_stored ?? 0);
    const unknown: unknown = saved?.unknown ?? [];
    result.unknown.push(...((typeof unknown === 'string' ? JSON.parse(unknown) : unknown) as number[]));
  }
  for (const id of result.unknown) deps.log(`${tag}: post ${id} skipped: its BGG name has no account`);

  if (game.auto_vt !== 'No') {
    try {
      const scan = await deps.scanVotes(game.game_id);
      result.tallyWaiting = scan.updatedTally === 1;
    } catch (err) {
      result.error = `vote scan: ${message(err)}`;
      deps.log(`${tag}: vote scan failed: ${message(err)}`);
    }
  }
  if (result.tallyWaiting && deps.postTally) {
    // The reply answers the newest post seen (the old collector: the newest stored before the fetch).
    const newest = posts.reduce((n, p) => Math.max(n, p.articleId), game.last_article ?? 0);
    try {
      result.tallyPost = await deps.postTally({ gameId: game.game_id, threadId: game.thread_id, replyTo: newest > 0 ? newest : null });
    } catch (err) {
      result.tallyPost = 'failed';
      deps.log(`${tag}: tally post failed: ${message(err)}`);
    }
  }
  return result;
}

/** One collector round: every game due now, or only `gameId` (due or not). */
export async function collectRound(deps: CollectDeps, gameId: number | null = null): Promise<RoundResult> {
  const started = Date.now();
  const due = await callProc<DueGame>('jobs', 'collector_due_games', [gameId]);
  const games: GameCollected[] = [];
  for (const g of due) {
    try {
      games.push(await collectGame(g, deps));
    } catch (err) {
      deps.log(`[collect] game ${g.game_id}: failed: ${message(err)}`);
      games.push({
        gameId: g.game_id, final: Number(g.final) === 1, fetched: false, found: 0, inserted: 0, alreadyStored: 0, unknown: [],
        unreadable: 0, tallyWaiting: false, error: message(err),
      });
    }
  }
  const ms = Date.now() - started;
  const sum = (f: (g: GameCollected) => number) => games.reduce((n, g) => n + f(g), 0);
  deps.log(
    `[collect] round: ${games.length} games (${sum((g) => (g.final ? 1 : 0))} last collections), ` +
      `${sum((g) => g.inserted)} new posts, ${sum((g) => g.unknown.length)} skipped (BGG name has no account), ` +
      `${sum((g) => (g.fetched ? 0 : 1))} not fetched, ${sum((g) => (g.error ? 1 : 0))} failed, ` +
      `${sum((g) => (g.tallyWaiting ? 1 : 0))} tallies changed (${sum((g) => (g.tallyPost === 'sent' ? 1 : 0))} posted, ` +
      `${sum((g) => (g.tallyWaiting && (g.tallyPost === undefined || g.tallyPost === 'off' || g.tallyPost === 'failed') ? 1 : 0))} waiting), ` +
      `${(ms / 1000).toFixed(1)} s`,
  );
  return { games, ms };
}
