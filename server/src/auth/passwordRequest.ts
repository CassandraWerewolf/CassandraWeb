// Asking for a password by BGG GeekMail, new or forgotten (inventory:
// werewolf/signup.php, and werewolf/admin/signup.php merged into it). Anyone
// with a BGG account can get one, even before their first game, so anyone can
// ask for anyone's: at most 5 requests an hour from one connection, and one
// password GeekMail an hour to one name, as the old page. Staff and admins
// skip the limits (the old admin page had none).
//
// The name is trimmed, and an empty one refused. An account's name is used as
// stored; a new name must exist on BGG and the account takes BGG's spelling
// (the database refuses spaces at an end, rebuild migration 25). The
// GeekMail itself goes through the BGG outbox: the jobs service makes the
// password when it sends it (src/jobs/outbox.ts, bgg_password_claim).

import type { UserChecker } from '../bgg/user.ts';
import { callProc, type DbAccount } from '../db/callProc.ts';
import { attemptsWait, recordAttempt } from './limits.ts';

/** The most password requests from one connection within {@link PASSWORD_REQUEST_IP_MINUTES}. */
export const PASSWORD_REQUEST_IP_LIMIT = 5;
/** The window for the per-connection limit, in minutes. */
export const PASSWORD_REQUEST_IP_MINUTES = 60;
/** The least time between two password GeekMails to one name, in minutes. */
export const PASSWORD_SENT_NAME_MINUTES = 60;
/** The longest user name, in characters. */
export const NAME_MAX_CHARS = 50;

/** A password request, as the HTTP layer passes it on. */
export interface PasswordRequestInput {
  /** The BGG name as typed (trimmed here). */
  name: string;
  /** The visitor's IP, or null. */
  ip: string | null;
  /** The database account to ask as. */
  account: DbAccount;
  /** Who asks, when logged in. */
  userId: number | null;
  /** Staff and admins: no limits. */
  skipLimits: boolean;
}

/**
 * The outcome of a password request: queued (to this name, as spelled), a bad or unknown name, BGG not answering, or throttled (`wait` in minutes).
 */
export type PasswordRequestOutcome =
  | { status: 'queued'; name: string }
  | { status: 'bad_name' }
  | { status: 'no_bgg_user' }
  | { status: 'bgg_error' }
  | { status: 'throttled_ip'; wait: number }
  | { status: 'throttled_name'; wait: number; name: string };

interface NameRow {
  id: number;
  name: string;
}

/**
 * Asks for a new password by BGG GeekMail: checks the limits and the name, then records the GeekMail for the jobs service to send.
 *
 * @param input - The name, who asks and from where.
 * @param checkUser - Looks a new name up on BGG (tests pass a stand-in).
 * @returns What happened; nothing is sent here.
 */
export async function requestPassword(input: PasswordRequestInput, checkUser: UserChecker): Promise<PasswordRequestOutcome> {
  const { account, ip } = input;
  const typed = input.name.trim();
  if (typed === '' || typed.length > NAME_MAX_CHARS) return { status: 'bad_name' };

  if (!input.skipLimits && ip) {
    const wait = await attemptsWait(account, 'signup', { ip: { value: ip, limit: PASSWORD_REQUEST_IP_LIMIT }, minutes: PASSWORD_REQUEST_IP_MINUTES });
    if (wait > 0) return { status: 'throttled_ip', wait };
    await recordAttempt(account, 'signup', null, ip);
  }

  const [existing] = await callProc<NameRow>(account, 'password_request_name', [typed]);
  let name: string;
  if (existing) {
    // An account: the name as stored, so the limit counts every spelling.
    name = String(existing.name);
  } else {
    const bgg = await checkUser(typed);
    if (bgg.kind === 'missing') return { status: 'no_bgg_user' };
    if (bgg.kind === 'unknown') return { status: 'bgg_error' };
    name = bgg.name.trim();
    if (name === '' || name.length > NAME_MAX_CHARS) return { status: 'no_bgg_user' };
  }

  if (!input.skipLimits) {
    const wait = await attemptsWait(account, 'password_sent', { name: { value: name, limit: 1 }, minutes: PASSWORD_SENT_NAME_MINUTES });
    if (wait > 0) return { status: 'throttled_name', wait, name };
  }
  const [row] = await callProc<NameRow>(account, 'password_request', [name, input.userId]);
  const stored = String(row?.name ?? name);
  await recordAttempt(account, 'password_sent', stored, ip);
  return { status: 'queued', name: stored };
}
