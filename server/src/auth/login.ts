// The login rules: logging in and out, who a request belongs to, checking a
// logged-in user's own password, and keeping a browser logged in after a
// password change. Ported from werewolf/php/auth.php; the HTTP layer (the
// auth hook, /api/login, /api/logout) applies the cookie changes these
// functions return.
//
// Password guessing is limited (limits.ts, Auth_attempts): after 10 failed
// logins from one IP, or 20 to one user from any IPs, within 15 minutes,
// logins from that IP or to that user are refused, even with the right
// password, until the oldest failure is 15 minutes old. Both ways of giving
// a password count: the login form and the old cassy_pwd cookie.
//
// Finding out who is asking comes before any level is known, so logging in,
// looking up a cookie and logging out run as the guest account. Checking a
// logged-in user's own password and the password-change token run as the
// user's level's account.
//
// Step 7.3, "Ask at login": each login with a password also checks that
// password against the common-password list and Pwned Passwords (breached.ts)
// and records the answer (Users.password_breached_at), so /api/me can ask the
// player to change a breached one. The login waits for that check at most
// BREACH_WAIT_MS; a slower answer is recorded in the background.

import { z } from 'zod';
import { callProc, ProcRefusal } from '../db/callProc.ts';
import { type CookieChange, phpUrlDecode, type RequestCookies } from './cookies.ts';
import { bggForgetPassword } from './bggCookie.ts';
import { type BreachAnswer, pwnedPassword } from './breached.ts';
import { attemptsWait, clearAttempts, recordAttempt } from './limits.ts';
import { hashPassword, isCommonPassword, passwordProblem, spendCheckTime, verifyPassword } from './passwords.ts';
import {
  AUTH_COOKIE,
  authCookie,
  deleteAuthCookie,
  newToken,
  parseAuthCookie,
  selectorBytes,
  type Token,
  validatorHash,
} from './tokens.ts';

/** The failed-login limit: 10 from one IP or 20 to one user, within 15 minutes. */
export const LOGIN_LIMITS = { minutes: 15, ipLimit: 10, nameLimit: 20 } as const;
/** Users.name is varchar(50). */
const NAME_MAX_CHARS = 50;
/** Users.id is int unsigned. */
const MAX_USER_ID = 4_294_967_295;

/** The accounts a logged-in, not blocked, user's requests run as. */
export type UserAccount = 'player' | 'staff' | 'admin';

const AuthUserRow = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  /** 0 Blocked, 1 Admin, 2 Staff, 3 Player (User_levels). */
  level: z.literal([0, 1, 2, 3]),
  /** The BGG avatar file Bio names (raw: show it through avatarUrl), or null. */
  avatar: z.string().nullable().optional(),
  /** The last login found the password breached or common (step 7.3); the database sends 0 or 1. */
  password_breached: z.coerce
    .number()
    .transform((v) => v === 1)
    .optional(),
});
const PasswordRow = AuthUserRow.extend({ password_hash: z.string() });
const PersistentRow = z.object({ persistent: z.coerce.number() });

/** A user as the login code knows them: id, name, level, avatar and the breach flag. */
export type AuthUser = z.infer<typeof AuthUserRow>;
type PasswordRow = z.infer<typeof PasswordRow>;

// --- Logging in ---------------------------------------------------------------

/** A login attempt, as the HTTP layer passes it on. */
export interface LoginInput {
  /** The user name as typed. */
  name: string;
  password: string;
  /** "Permanent Login". */
  remember: boolean;
  /** The visitor's IP (normalizeIp), or null. */
  ip: string | null;
}

/** The outcome of a login attempt; on success, the user, the new token and the cookies to set. */
export type LoginResult =
  | { status: 'ok'; user: AuthUser; token: Token; cookies: CookieChange[] }
  /** Unknown name or wrong password: the same answer, in about the same time. */
  | { status: 'bad_credentials' }
  /** Level 0; said only after the right password. */
  | { status: 'blocked' }
  /** Too many failed logins; the password wasn't checked. `wait` is in minutes. */
  | { status: 'throttled'; wait: number };

const BAD_CREDENTIALS = { status: 'bad_credentials' } as const;

/** Logs in with a user name and password, as the login form does. */
export async function attemptLogin(input: LoginInput): Promise<LoginResult> {
  const row = await userByName(input.name);
  const wait = await loginWait('guest', row?.name ?? null, input.ip);
  if (wait > 0) return { status: 'throttled', wait };

  if (!row) {
    await spendCheckTime(input.password);
    await loginFailed('guest', null, input.ip);
    return BAD_CREDENTIALS;
  }
  const check = await verifyPassword(input.password, row.password_hash);
  if (!check.ok) {
    await loginFailed('guest', row.name, input.ip);
    return BAD_CREDENTIALS;
  }
  if (row.level === 0) return { status: 'blocked' };

  const breach = breachCheck(input.password);
  const newHash = check.rehash ? await hashPassword(input.password) : null;
  const done = await finishLogin(row, newHash, input.remember, input.ip);
  if (done === 'blocked') return { status: 'blocked' };
  if (done === 'refused') return BAD_CREDENTIALS;
  const user = await recordBreach(done.user, newHash ?? row.password_hash, breach);
  return { status: 'ok', user, token: done.token, cookies: [authCookie(done.token, input.remember)] };
}

// --- Ask at login (step 7.3) ---------------------------------------------------

/** How long a login waits for the breach check before answering without it. */
export const BREACH_WAIT_MS = 1500;

/** The Pwned Passwords check; CASSY_PWNED_PASSWORDS=off (tests) turns it off. */
let pwned: (password: string) => Promise<BreachAnswer> = (password) =>
  process.env.CASSY_PWNED_PASSWORDS === 'off' ? Promise.resolve('unknown') : pwnedPassword(password);

/**
 * Replaces the Pwned Passwords check (tests).
 * @param check - What to answer for a password.
 */
export function setPwnedCheck(check: (password: string) => Promise<BreachAnswer>): void {
  pwned = check;
}

/**
 * Whether a password is known to be bad: on the common-password list, or in Pwned Passwords.
 * @param password - The password as typed.
 * @returns breached, clean, or unknown (Pwned Passwords didn't answer and the list doesn't have it).
 */
export async function breachCheck(password: string): Promise<BreachAnswer> {
  if (isCommonPassword(password)) return 'breached';
  return pwned(password);
}

/** The account a level's requests run as (1 Admin, 2 Staff, 3 Player). */
const ACCOUNT_OF_LEVEL: Record<1 | 2 | 3, UserAccount> = { 1: 'admin', 2: 'staff', 3: 'player' };

/**
 * Records what a login's breach check found, waiting for it at most BREACH_WAIT_MS (a slower answer
 * is recorded in the background), and returns the user with the flag as it now stands.
 */
async function recordBreach(user: AuthUser, hash: string, breach: Promise<BreachAnswer>): Promise<AuthUser> {
  if (user.level === 0) return user;
  const account = ACCOUNT_OF_LEVEL[user.level];
  const record = async (answer: BreachAnswer): Promise<AuthUser> => {
    if (answer === 'unknown') return user;
    await callProc(account, 'auth_password_breach_set', [user.id, hash, answer === 'breached']);
    return { ...user, password_breached: answer === 'breached' };
  };
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>((resolve) => (timer = setTimeout(() => resolve('late'), BREACH_WAIT_MS)));
  const first = await Promise.race([breach, late]);
  clearTimeout(timer);
  if (first !== 'late') return record(first).catch(() => user);
  // Too slow for this answer: the next /api/me carries it.
  void breach.then(record).catch(() => undefined);
  return user;
}

/** Minutes until a password may be checked again for this user (as stored) and from this IP. 0 = go ahead. */
async function loginWait(account: 'guest' | UserAccount, storedName: string | null, ip: string | null): Promise<number> {
  return attemptsWait(account, 'login_fail', {
    name: storedName === null ? undefined : { value: storedName, limit: LOGIN_LIMITS.nameLimit },
    ip: ip === null ? undefined : { value: ip, limit: LOGIN_LIMITS.ipLimit },
    minutes: LOGIN_LIMITS.minutes,
  });
}

/**
 * Counts a failed login from this IP, and against the user (as stored) when
 * the name exists. Unknown names count only against the IP, so the table
 * never holds whatever was typed.
 */
async function loginFailed(account: 'guest' | UserAccount, storedName: string | null, ip: string | null): Promise<void> {
  if (storedName === null && ip === null) return;
  await recordAttempt(account, 'login_fail', storedName, ip);
}

/**
 * Stores the token (and a replacement hash) once the password is right. The
 * database refuses if the user was blocked or their password changed since
 * it was checked, or the user is gone.
 */
async function finishLogin(
  row: PasswordRow,
  newHash: string | null,
  persistent: boolean,
  ip: string | null,
): Promise<{ user: AuthUser; token: Token } | 'blocked' | 'refused'> {
  const token = newToken();
  try {
    const rows = await callProc('guest', 'auth_login', [
      row.id,
      row.password_hash,
      newHash,
      persistent,
      selectorBytes(token),
      validatorHash(token),
      ip,
    ]);
    return { user: AuthUserRow.parse(rows[0]), token };
  } catch (err) {
    if (err instanceof ProcRefusal) {
      if (err.code === 'blocked') return 'blocked';
      if (err.code === 'password_changed' || err.code === 'user_not_found') return 'refused';
    }
    throw err;
  }
}

/** The account with this name and its stored password, or null (an over-long name is never looked up). */
async function userByName(name: string): Promise<PasswordRow | null> {
  if ([...name].length > NAME_MAX_CHARS) return null;
  const rows = await callProc('guest', 'auth_user_by_name', [name]);
  return rows.length > 0 ? PasswordRow.parse(rows[0]) : null;
}

/**
 * The account with this id and its stored password, or null.
 * @param account - The database account to ask as.
 */
async function userById(account: 'guest' | UserAccount, id: number): Promise<PasswordRow | null> {
  const rows = await callProc(account, 'auth_user_by_id', [id]);
  return rows.length > 0 ? PasswordRow.parse(rows[0]) : null;
}

// --- Who is asking --------------------------------------------------------------

/** Who a request belongs to, and the cookie changes to send back. */
export interface Session {
  /** The logged-in user (level 0 included: blocked users stay identified), or null. */
  user: AuthUser | null;
  /** This browser's token, when logged in. */
  token: Token | null;
  /** Cookie changes to send with the response. */
  cookies: CookieChange[];
}

/**
 * Who a request belongs to, from its cookies: the auth cookie, or else the
 * old cassy_uid/cassy_pwd cookies, upgraded once to a token so nobody is
 * logged out by the move. A cookie that no longer logs anyone in (logged out
 * elsewhere, password changed, expired, or not a token) is deleted.
 */
export async function resolveSession(cookies: RequestCookies, ip: string | null): Promise<Session> {
  const raw = cookies[AUTH_COOKIE];
  if (raw !== undefined) {
    const token = parseAuthCookie(raw);
    const user = token ? await tokenUser(token) : null;
    if (user && token) return { user, token, cookies: [] };
  }
  const legacy = await upgradeLegacyLogin(cookies, ip);
  if (legacy.token) return legacy;
  return raw === undefined ? legacy : { ...legacy, cookies: [deleteAuthCookie(), ...legacy.cookies] };
}

/** The user a login token belongs to, or null for an unknown, wrong or expired token. */
async function tokenUser(token: Token): Promise<AuthUser | null> {
  const rows = await callProc('guest', 'auth_token_user', [selectorBytes(token), validatorHash(token)]);
  return rows.length > 0 ? AuthUserRow.parse(rows[0]) : null;
}

// --- The old login (TODO remove after 2027-12-01) ------------------------------
// The old code kept the password itself in the cassy_pwd cookie (with
// cassy_uid). Anyone still holding those is checked one last time and moved
// to a token. A blocked user isn't moved (the database refuses the token);
// the old cookies are deleted either way.

const LEGACY_LOGIN_COOKIES = ['cassy_uid', 'cassy_pwd'] as const;

/**
 * Logs in with the old site's cassy_uid and cassy_pwd cookies, once: on success a new login token replaces them; either way they are deleted.
 *
 * @remarks These cookies can be sent by hand, so they count towards the login limit as a typed password does.
 */
async function upgradeLegacyLogin(cookies: RequestCookies, ip: string | null): Promise<Session> {
  const uidRaw = cookies.cassy_uid;
  const passwordRaw = cookies.cassy_pwd;
  if (uidRaw === undefined || passwordRaw === undefined) return { user: null, token: null, cookies: [] };
  const cleared = clearLegacyCookies(cookies);
  const none: Session = { user: null, token: null, cookies: cleared };

  const uidText = phpUrlDecode(uidRaw);
  if (!/^\d+$/.test(uidText)) return none;
  const uid = Number(uidText);
  const password = phpUrlDecode(passwordRaw);

  // These cookies can be sent by hand, so they count towards the login limit too.
  const row = uid >= 1 && uid <= MAX_USER_ID ? await userById('guest', uid) : null;
  if ((await loginWait('guest', row?.name ?? null, ip)) > 0) return none;
  if (!row) {
    await loginFailed('guest', null, ip);
    return none;
  }
  const check = await verifyPassword(password, row.password_hash);
  if (!check.ok) {
    await loginFailed('guest', row.name, ip);
    return none;
  }
  // The old cookies were set with "Permanent Login" or for the browser
  // session; there's no telling which, so keep them logged in, as they were.
  const breach = breachCheck(password);
  const newHash = check.rehash ? await hashPassword(password) : null;
  const done = await finishLogin(row, newHash, true, ip);
  if (done === 'blocked' || done === 'refused') return none;
  const user = await recordBreach(done.user, newHash ?? row.password_hash, breach);
  return { user, token: done.token, cookies: [...cleared, authCookie(done.token, true)] };
}

/**
 * Deletes the old login cookies (with and without the domain the old code
 * set) and the PHP session cookie the site no longer uses.
 */
export function clearLegacyCookies(cookies: RequestCookies): CookieChange[] {
  const changes: CookieChange[] = [];
  for (const name of LEGACY_LOGIN_COOKIES) {
    if (cookies[name] === undefined) continue;
    changes.push(
      { name, value: '', options: { path: '/', secure: true, httpOnly: true, maxAge: 0 } },
      { name, value: '', options: { path: '/', domain: 'cassandrawerewolf.com', secure: false, httpOnly: true, maxAge: 0 } },
    );
  }
  if (cookies.PHPSESSID !== undefined) {
    changes.push({ name: 'PHPSESSID', value: '', options: { path: '/', secure: false, httpOnly: false, maxAge: 0 } });
  }
  return changes;
}

// --- Logging out ------------------------------------------------------------------

/**
 * Logs this browser out: its token, its cookies (new and old) and its saved
 * BGG password. `current` is the token the request was resolved with (it may
 * have been issued just now, from the old cookies); else the cookie's.
 */
export async function logout(cookies: RequestCookies, current: Token | null = null): Promise<CookieChange[]> {
  const token = current ?? parseAuthCookie(cookies[AUTH_COOKIE]);
  if (token) await deleteToken(token);
  return [deleteAuthCookie(), ...clearLegacyCookies(cookies), ...bggForgetPassword(cookies)];
}

/** Deletes one login token (logging in again replaces the browser's old one). */
export async function deleteToken(token: Token): Promise<void> {
  await callProc('guest', 'auth_token_delete', [selectorBytes(token), validatorHash(token)]);
}

// --- A logged-in user's own password -----------------------------------------------

/** The outcome of checking a logged-in user's own password: right, wrong, or throttled (`wait` in minutes). */
export type OwnPasswordResult = { status: 'ok' } | { status: 'wrong' } | { status: 'throttled'; wait: number };

/**
 * Checks the password of the logged-in user `userId`, for example before they
 * change it. Counts towards the login limit like a login, since anyone using
 * a logged-in browser could otherwise guess the password here.
 */
export async function checkOwnPassword(
  account: UserAccount,
  userId: number,
  password: string,
  ip: string | null,
): Promise<OwnPasswordResult> {
  const row = await userById(account, userId);
  if (!row) return { status: 'wrong' };
  const wait = await loginWait(account, row.name, ip);
  if (wait > 0) return { status: 'throttled', wait };
  const check = await verifyPassword(password, row.password_hash);
  if (!check.ok) {
    await loginFailed(account, row.name, ip);
    return { status: 'wrong' };
  }
  await clearAttempts(account, 'login_fail', row.name, ip);
  return { status: 'ok' };
}

/**
 * The outcome of a password change: on success the cookies that keep this browser logged in; else wrong, throttled (`wait` in minutes) or rejected (the new password breaks a rule: `problem` says which).
 */
export type ChangePasswordResult =
  | { status: 'ok'; cookies: CookieChange[] }
  | { status: 'wrong' }
  | { status: 'throttled'; wait: number }
  | { status: 'rejected'; problem: string };

/** The refusal when Pwned Passwords knows the new password. */
export const BREACHED_PROBLEM = 'That password has appeared in a data breach elsewhere, so attackers try it first. Please choose another.';

/**
 * Change the logged-in user's own password (PUT /api/me/password; the old
 * password.php): the new one must pass the password rules, the current one
 * is checked like a login (a wrong one counts towards the login limit), the
 * new one must not be in Pwned Passwords (when it answers), then
 * one transaction stores the new hash, logs out every other browser and
 * device, and gives this one a new token, kept the way it was ("Permanent
 * Login" or not). If the password changed between the check and the save,
 * the answer is "wrong" and nothing changes.
 */
export async function changeOwnPassword(
  account: UserAccount,
  userId: number,
  current: string,
  next: string,
  token: Token | null,
  ip: string | null,
): Promise<ChangePasswordResult> {
  const row = await userById(account, userId);
  if (!row) return { status: 'wrong' };
  const problem = passwordProblem(next, row.name);
  if (problem !== null) return { status: 'rejected', problem };
  const wait = await loginWait(account, row.name, ip);
  if (wait > 0) return { status: 'throttled', wait };
  const check = await verifyPassword(current, row.password_hash);
  if (!check.ok) {
    await loginFailed(account, row.name, ip);
    return { status: 'wrong' };
  }
  await clearAttempts(account, 'login_fail', row.name, ip);
  if ((await pwned(next)) === 'breached') return { status: 'rejected', problem: BREACHED_PROBLEM };
  const fresh = newToken();
  try {
    const rows = await callProc(account, 'auth_password_change', [
      userId,
      row.password_hash,
      await hashPassword(next),
      token ? selectorBytes(token) : null,
      token ? validatorHash(token) : null,
      selectorBytes(fresh),
      validatorHash(fresh),
    ]);
    const persistent = PersistentRow.parse(rows[0]).persistent === 1;
    return { status: 'ok', cookies: [authCookie(fresh, persistent)] };
  } catch (err) {
    if (err instanceof ProcRefusal && (err.code === 'password_changed' || err.code === 'user_not_found')) return { status: 'wrong' };
    throw err;
  }
}
