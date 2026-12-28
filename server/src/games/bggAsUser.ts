// The two writes a person makes on BGG as themselves (Todd, 2026-12-27): a
// player's "I signed up" reply in the sign-up thread, and a moderator's
// GeekMail to their game's players. Who may is decided in SQL
// (signup_post_thread, game_mail_recipients); this module finds the BGG
// password (typed, or saved in the browser), keeps people to a few tries,
// and turns BGG's answer into a message. The BGG side is src/bgg/asUser.ts.

import type { RequestAuth } from '../api/session.ts';
import { bggForgetPassword, bggSavedPassword, bggSavePassword } from '../auth/bggCookie.ts';
import type { CookieChange, RequestCookies } from '../auth/cookies.ts';
import { type BggAsUser, type UserWriteResult, withCcLine } from '../bgg/asUser.ts';
import type { BggCredentials } from '../bgg/write.ts';
import { callProc } from '../db/callProc.ts';
import { PermissionDenied } from '../permissions.ts';
import { z } from 'zod';

/**
 * The logged-in user.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): { id: number; name: string } {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user;
}

/**
 * Who a moderator's GeekMail to the game's players goes to, by BGG name (game_mail_recipients).
 * @param auth - The request's login: one of the game's moderators.
 * @param gameId - The game.
 * @param aliveOnly - Only the seats still alive.
 */
export async function mailRecipients(auth: RequestAuth, gameId: number, aliveOnly: boolean): Promise<string[]> {
  const rows = await callProc(auth.account, 'game_mail_recipients', [requireUser(auth).id, gameId, aliveOnly ? 1 : 0]);
  return rows.map((r) => z.object({ name: z.string() }).parse(r).name);
}

/** At most `max` tries per person in any `windowMs`, kept by each API copy (as the avatar refresh). */
export class TryLimit {
  readonly #tries = new Map<number, number[]>();

  /**
   * @param max - Tries allowed in the window.
   * @param windowMs - The window, in ms.
   * @param now - For tests: the clock.
   */
  constructor(
    readonly max: number,
    readonly windowMs: number,
    readonly now: () => number = Date.now,
  ) {}

  /**
   * Counts a try for `uid` if one is left.
   * @returns 0 when the try may go ahead, else the ms to wait.
   */
  take(uid: number): number {
    const t = this.now();
    const recent = (this.#tries.get(uid) ?? []).filter((at) => at > t - this.windowMs);
    if (recent.length >= this.max) return recent[0]! + this.windowMs - t;
    recent.push(t);
    this.#tries.set(uid, recent);
    if (this.#tries.size > 10_000) {
      for (const [id, ats] of this.#tries) if (ats.every((at) => at <= t - this.windowMs)) this.#tries.delete(id);
    }
    return 0;
  }
}

/** Why a write as yourself didn't go out (each route answers it with its status). */
export type BggSendRefusal = 'bgg_password_needed' | 'bgg_login' | 'bgg_off' | 'bgg_not_allowed' | 'bgg_error' | 'bgg_unknown';

/** The words for each {@link BggSendRefusal}, and for no_recipients and too_many. */
export const BGG_SEND_MESSAGES: Record<BggSendRefusal | 'no_recipients' | 'too_many', string> = {
  bgg_password_needed: 'Type your BGG password.',
  bgg_login: "BGG didn't accept that password, so nothing was sent.",
  bgg_off: "Cassandra isn't sending anything to BGG right now, so nothing was sent.",
  bgg_not_allowed: 'This copy of the site may only write to some BGG threads and people, so nothing was sent.',
  bgg_error: "BGG refused it or couldn't be reached, so nothing was sent. Please try again later.",
  bgg_unknown: "BGG didn't answer clearly, so it may have gone through. Check BGG before trying again.",
  no_recipients: "There's nobody to send it to.",
  too_many: 'Too many tries. Please wait a few minutes.',
};

/** How a write as yourself turned out, and the cookies to set or delete (a password saved or forgotten). */
export interface SendOutcome {
  result: 'sent' | BggSendRefusal;
  cookies: CookieChange[];
}

/** Where the BGG password comes from: typed for this request, or saved in the browser. */
export interface PasswordSource {
  /** The "Remember BGG password" key (CASSY_COOKIE_KEY), or null: nothing is saved or read. */
  key: Buffer | null;
  /** The request's cookies (the saved password). */
  cookies: RequestCookies;
  /** The password typed for this request, if any. */
  bggPassword?: string | undefined;
  /** Save the typed password in the browser once BGG has taken it. */
  remember?: boolean | undefined;
}

/**
 * Sends one write to BGG as the logged-in user, with the password typed or
 * saved in their browser. A typed password with remember is saved only once
 * BGG has taken it; a saved one BGG no longer takes is forgotten.
 * @param user - The logged-in user; their Cassandra name is their BGG name.
 * @param pw - Where the password comes from.
 * @param write - The write itself, as this person.
 */
export async function sendAsUser(
  user: { id: number; name: string },
  pw: PasswordSource,
  write: (who: BggCredentials) => Promise<UserWriteResult>,
): Promise<SendOutcome> {
  const typed = pw.bggPassword;
  const saved = typed ? { password: null, cookies: [] } : bggSavedPassword(pw.key, user.id, pw.cookies);
  const password = typed ?? saved.password;
  const cookies = [...saved.cookies];
  if (!password) return { result: 'bgg_password_needed', cookies };

  const result = await write({ username: user.name, password });
  switch (result.kind) {
    case 'sent':
      if (typed && pw.remember) cookies.push(...bggSavePassword(pw.key, user.id, typed));
      return { result: 'sent', cookies };
    case 'off':
      return { result: 'bgg_off', cookies };
    case 'unknown':
      return { result: 'bgg_unknown', cookies };
    case 'failed':
      if (result.login) {
        if (!typed) cookies.push(...bggForgetPassword(pw.cookies));
        return { result: 'bgg_login', cookies };
      }
      return { result: result.notAllowed ? 'bgg_not_allowed' : 'bgg_error', cookies };
  }
}

/**
 * Posts your "I signed up" reply in the game's sign-up thread, on BGG as
 * you: only while the game is in Sign-up and you hold a seat in it
 * (signup_post_thread), with your own BGG password.
 * @param auth - The request's login.
 * @param gameId - The game.
 * @param message - The reply, in BGG markup.
 * @param pw - Where the BGG password comes from.
 * @param bgg - The BGG writes.
 */
export async function postSignupReply(auth: RequestAuth, gameId: number, message: string, pw: PasswordSource, bgg: BggAsUser): Promise<SendOutcome> {
  const user = requireUser(auth);
  const rows = await callProc(auth.account, 'signup_post_thread', [user.id, gameId]);
  const thread = z.object({ thread_id: z.coerce.number() }).parse(rows[0]).thread_id;
  return sendAsUser(user, pw, (who) => bgg.reply(who, thread, message));
}

/**
 * Sends one GeekMail from a game's moderator, as themselves, to its players
 * (or only the living) and its other moderators (game_mail_recipients),
 * with "Cc: <everyone>" as its first line.
 * @param auth - The request's login: one of the game's moderators.
 * @param gameId - The game.
 * @param mail - The subject, the message, and whether only the living get it.
 * @param pw - Where the BGG password comes from.
 * @param bgg - The BGG writes.
 * @returns How it went, and how many it went to (0: nobody to send it to; nothing was tried).
 */
export async function mailPlayers(
  auth: RequestAuth,
  gameId: number,
  mail: { subject: string; message: string; aliveOnly: boolean },
  pw: PasswordSource,
  bgg: BggAsUser,
): Promise<SendOutcome & { sentTo: number }> {
  const user = requireUser(auth);
  const names = await mailRecipients(auth, gameId, mail.aliveOnly);
  if (names.length === 0) return { result: 'sent', cookies: [], sentTo: 0 };
  const out = await sendAsUser(user, pw, (who) => bgg.geekmail(who, names, mail.subject, withCcLine(names, mail.message)));
  return { ...out, sentTo: names.length };
}
