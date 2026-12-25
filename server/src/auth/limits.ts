// Limits on how often something may happen, for one name or from one IP,
// counted in Auth_attempts by the auth_attempt* procedures. Ported from
// werewolf/php/throttle.php. Logins use it (login.ts); the sign-up page's
// limits will too (phase 5). Attempts older than a day are deleted as new
// ones are recorded.

import { isIP } from 'node:net';
import { z } from 'zod';
import { callProc, type DbAccount } from '../db/callProc.ts';

/** What an Auth_attempts row counts: a password request (signup), a password GeekMail sent, or a failed login. */
export type AttemptKind = 'signup' | 'password_sent' | 'login_fail';

/** A limit to check: attempts for a name, from an IP, or both, within a window of minutes. */
export interface WaitRule {
  /** Count attempts for this name (as stored), with this limit; omit to skip. */
  name?: { value: string; limit: number } | undefined;
  /** Count attempts from this IP, with this limit; omit to skip. */
  ip?: { value: string; limit: number } | undefined;
  /** The window, in minutes. */
  minutes: number;
}

const WaitRow = z.object({ wait_minutes: z.coerce.number().int().min(0) });

/**
 * Whole minutes until another `kind` attempt is allowed (0 = go ahead): at
 * least 1 once the limit is reached, until the oldest attempt in the window
 * ages out. With a name and an IP, the longer wait.
 */
export async function attemptsWait(account: DbAccount, kind: AttemptKind, rule: WaitRule): Promise<number> {
  const rows = await callProc(account, 'auth_attempts_wait', [
    kind,
    rule.name?.value ?? null,
    rule.name?.limit ?? 0,
    rule.ip?.value ?? null,
    rule.ip?.limit ?? 0,
    rule.minutes,
  ]);
  return WaitRow.parse(rows[0]).wait_minutes;
}

/** Records one `kind` attempt, for a name and/or from an IP (null when it doesn't apply). */
export async function recordAttempt(account: DbAccount, kind: AttemptKind, name: string | null, ip: string | null): Promise<void> {
  await callProc(account, 'auth_attempt_record', [kind, name, ip]);
}

/** Forgets the `kind` attempts for a name from an IP, once the owner proved who they are. */
export async function clearAttempts(account: DbAccount, kind: AttemptKind, name: string, ip: string | null): Promise<void> {
  if (ip === null) return;
  await callProc(account, 'auth_attempts_clear', [kind, name, ip]);
}

/** "1 minute" or "N minutes". */
export function minutesText(minutes: number): string {
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

/**
 * The visitor's IP as the limits store it, or null when there isn't a valid
 * one. An IPv4 address seen through an IPv6 socket (::ffff:192.0.2.1) counts
 * as the IPv4 address, as it did under Apache.
 */
export function normalizeIp(raw: string | undefined): string | null {
  if (!raw) return null;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(raw);
  const ip = mapped ? mapped[1]! : raw;
  return isIP(ip) === 0 ? null : ip;
}
