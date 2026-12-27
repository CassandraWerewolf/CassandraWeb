// Is there a BGG thread with this number? Asked before a game, a sub-thread or
// a new thread id is saved (step 5.5a). The old pages found out by posting in
// the thread as Cassandra; this only reads, through the XML API.

import { XMLParser } from 'fast-xml-parser';
import { parseThread } from '../jobs/thread.ts';
import { bggFetch, bggGet, type BggGetOptions } from './client.ts';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', processEntities: true });

/** found: the thread is there; missing: BGG says there's no such thread; unknown: BGG couldn't be asked. */
export type ThreadCheck = 'found' | 'missing' | 'unknown';
/** Looks a thread id up on BGG. */
export type ThreadChecker = (threadId: number) => Promise<ThreadCheck>;

/** What a /xmlapi2/thread answer says about thread `threadId`. */
export function threadFromXml(xml: string, threadId: number): ThreadCheck {
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch {
    return 'unknown';
  }
  const thread = (doc as { thread?: Record<string, unknown> } | null)?.thread;
  if (thread && typeof thread === 'object') {
    return String(thread['@_id'] ?? '').trim() === String(threadId) ? 'found' : 'missing';
  }
  // An unknown thread answers with an error element instead.
  return doc && typeof doc === 'object' && 'error' in doc ? 'missing' : 'unknown';
}

/** Asks BGG's XML API (one article only); without the API token nothing can be asked. */
export async function bggThreadExists(threadId: number, token: string | null, options: Omit<BggGetOptions, 'bearer'> = {}): Promise<ThreadCheck> {
  if (!token) return 'unknown';
  const answer = await bggFetch(`https://boardgamegeek.com/xmlapi2/thread?id=${threadId}&count=1`, { ...options, bearer: token });
  if (answer === null) return 'unknown';
  if (answer.status === 404) return 'missing';
  if (answer.status !== 200 || answer.body === null) return 'unknown';
  return threadFromXml(new TextDecoder().decode(answer.body), threadId);
}

/**
 * The real thread check, through BGG's XML API.
 * @param token - BGG's XML API token, or null (then BGG can't be asked: unknown).
 */
export const realThreadChecker = (token: string | null): ThreadChecker => (threadId) => bggThreadExists(threadId, token);

/** Finds the post a reply in a thread answers: its first post, or null when BGG didn't say. */
export type FirstPostFinder = (threadId: number) => Promise<number | null>;

/**
 * A thread's first post through the XML API (one article, with the token), as
 * the old reply_thread did through the article API: the post a reply answers.
 * Null when BGG didn't say. Used by the jobs' replies and a person's own
 * "I signed up" reply.
 * @param token - BGG's XML API token, or null (then BGG can't be asked: null).
 * @param fetchImpl - For tests: BGG's stand-in.
 */
export function bggFirstArticleFinder(token: string | null, fetchImpl?: typeof fetch): FirstPostFinder {
  return async (threadId) => {
    if (!token) return null;
    const options: Parameters<typeof bggGet>[1] = { bearer: token };
    if (fetchImpl) options.fetch = fetchImpl;
    const body = await bggGet(`https://boardgamegeek.com/xmlapi2/thread?id=${threadId}&count=1`, options);
    const thread = body === null ? null : parseThread(new TextDecoder().decode(body));
    return thread?.articles[0]?.articleId ?? null;
  };
}
