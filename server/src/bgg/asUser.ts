// Writing to BGG as the person asking, with their own BGG password (Todd,
// 2026-12-27; inventory: werewolf/sign_me_up.php's post form,
// werewolf/send_geekmail.php, werewolf/pm_players.php). Two writes use it:
//   - a player's "I signed up" reply in the sign-up thread;
//   - a moderator's GeekMail to their game's players.
//
// The password is typed (or read from the player's own encrypted cookie,
// src/auth/bggCookie.ts) and used for this one request: a fresh BggWriter
// logs in, sends, and is dropped. It is never stored, queued or logged, which
// is why these writes don't go through Cassandra's outbox (Bgg_actions).
//
// The same switches as Cassandra's writes: nothing is sent unless
// CASSY_BGG_WRITE=on, and CASSY_BGG_WRITE_THREADS / CASSY_BGG_MAIL_TO limit
// where it may go (a development copy with real games in it).

import type { FirstPostFinder } from './thread.ts';
import { BggWriter, type BggCredentials, type BggWriteLimits, bggWriteLimitsFromEnv, type WriteResult } from './write.ts';

/** The API's BGG write settings: on or off, and where writes may go. */
export interface BggWriteSettings extends BggWriteLimits {
  /** CASSY_BGG_WRITE=on. */
  on: boolean;
}

/**
 * CASSY_BGG_WRITE, CASSY_BGG_WRITE_THREADS and CASSY_BGG_MAIL_TO for the API.
 * @param env - The settings.
 * @returns The settings, or the problem with them (never a value).
 */
export function bggWriteSettingsFromEnv(env: NodeJS.ProcessEnv): BggWriteSettings | { problem: string } {
  const limits = bggWriteLimitsFromEnv(env);
  if ('problem' in limits) return limits;
  return { on: env.CASSY_BGG_WRITE === 'on', ...limits };
}

/** A write's outcome: BggWriter's, or off (CASSY_BGG_WRITE isn't on, so nothing was tried). */
export type UserWriteResult = WriteResult | { kind: 'off' };

/** The two writes a person makes on BGG as themselves. */
export interface BggAsUser {
  /** Replies in a thread as `who`, to its first post (BGG refuses a reply to no post). */
  reply(who: BggCredentials, threadId: number, body: string): Promise<UserWriteResult>;
  /** One GeekMail from `who` to every name in `to`, with a copy in their sent mail. */
  geekmail(who: BggCredentials, to: readonly string[], subject: string, body: string): Promise<UserWriteResult>;
}

/**
 * The real writes: a fresh BggWriter per request, logged in as the person.
 * @param settings - Whether writing is on, and where it may go.
 * @param firstPost - Finds the post a reply answers (the thread's first), as the old reply_thread did.
 * @param fetchImpl - For tests: BGG's stand-in.
 */
export function realBggAsUser(settings: BggWriteSettings, firstPost: FirstPostFinder, fetchImpl?: typeof fetch): BggAsUser {
  const writer = (who: BggCredentials) =>
    new BggWriter(who, { threads: settings.threads, mailTo: settings.mailTo, gapMs: 0, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  return {
    reply: async (who, threadId, body) => {
      if (!settings.on) return { kind: 'off' };
      const w = writer(who);
      if (!w.allowsThread(threadId)) return w.reply(threadId, null, body); // refused by the test limits, before anything is asked
      const first = await firstPost(threadId);
      if (first === null) return { kind: 'failed', reason: `BGG didn't say which post starts thread ${threadId}` };
      return w.reply(threadId, first, body);
    },
    geekmail: (who, to, subject, body) => (settings.on ? writer(who).geekmail(to, subject, body, true) : Promise.resolve({ kind: 'off' })),
  };
}

/**
 * A GeekMail's text with the customary first line naming everyone it went to
 * (BGG has no cc field).
 * @param to - Every recipient, as in the mail's "to".
 * @param body - What the sender wrote.
 */
export function withCcLine(to: readonly string[], body: string): string {
  return `Cc: ${to.join(', ')}\n\n${body}`;
}
