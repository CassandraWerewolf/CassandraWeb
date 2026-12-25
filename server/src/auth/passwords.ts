// Passwords: checking a typed password against Users.password, making new
// hashes, and the rules for a new password. Ported from werewolf/php/auth.php;
// the rules and Argon2id are step 7.3's (plan: "Password rules", following
// NIST SP 800-63B rev. 4).
//
// Stored formats, all still accepted at login:
//   $argon2id$…    Argon2id (new hashes from step 7.3 on)
//   $2y$12$…       bcrypt, PHP's password_hash(), and the rebuild before 7.3
//   md5bcrypt$…    an old MD5 wrapped in bcrypt (bin/wrap_md5_passwords.php)
//   32 hex digits  plain MD5, the oldest format
// A right password in any format but today's Argon2id is replaced with an
// Argon2id hash at that login (rehash). Anything else never matches: 'none'
// (no password set yet) and the random values written over every password
// after the 2026 breach, whose owners set a new one through the sign-up page.
//
// Argon2id hashes the password after Unicode NFKC normalization, so the same
// password typed on two keyboards (a composed é, or a decomposed one) is the
// same password. The older formats were made from the password as typed, so
// they're checked that way.
//
// Every check does one Argon2id operation's work (or more), whatever the
// stored format, so the time a check takes says nothing about the account.

import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { type Algorithm, hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import { parseOptions, verify as bcryptVerify } from '@node-rs/bcrypt';
import { PASSWORD_MAX_CHARS, PASSWORD_MIN_CHARS } from 'cassy-shared/api';

export { PASSWORD_MAX_CHARS, PASSWORD_MIN_CHARS };

/**
 * The Argon2id settings of new hashes: 64 MiB, 3 passes, one lane (RFC 9106's
 * choice for servers short of memory). About 50 ms on a 2025 Mac.
 */
export const ARGON2_OPTIONS = {
  // Algorithm.Argon2id; the package's enum is a const enum, which this build can't read by name.
  algorithm: 2 as Algorithm,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
} as const;
/** How every hash with today's settings starts; any other hash is replaced at the next login. */
const ARGON2_CURRENT = `$argon2id$v=19$m=${ARGON2_OPTIONS.memoryCost},t=${ARGON2_OPTIONS.timeCost},p=${ARGON2_OPTIONS.parallelism}$`;
/** The prefix of an old MD5 hash wrapped in bcrypt. */
export const WRAPPED_PREFIX = 'md5bcrypt$';

/** The result of checking a typed password against the stored one. */
export interface PasswordCheck {
  /** The password is right. */
  ok: boolean;
  /** Right, and stored in an old format or with old settings: store hashPassword(password) instead. */
  rehash: boolean;
}

const MD5_HEX = /^[0-9a-f]{32}$/;
const NO_MATCH: PasswordCheck = { ok: false, rehash: false };

/**
 * The form a password is hashed in: Unicode NFKC, so look-alike encodings of the same characters match.
 * @param password - The password as typed.
 * @returns The normalized password.
 */
export const normalizePassword = (password: string): string => password.normalize('NFKC');

/**
 * A new hash for `password`: Argon2id with ARGON2_OPTIONS, of the NFKC-normalized password.
 * @param password - The password as typed.
 * @returns The encoded hash ($argon2id$v=19$m=…).
 */
export function hashPassword(password: string): Promise<string> {
  return argonHash(normalizePassword(password), ARGON2_OPTIONS);
}

/**
 * The same work as checking a real password, for when there is nothing to
 * check (an unknown user name), so the answer takes as long.
 * @param password - The password as typed (hashed and thrown away).
 */
export async function spendCheckTime(password: string): Promise<void> {
  await hashPassword(password);
}

/**
 * Checks `password` against a stored Users.password value.
 * @param password - The password as typed.
 * @param stored - The stored hash, in any of the formats above.
 * @returns Whether it matches, and whether the hash should be replaced.
 */
export async function verifyPassword(password: string, stored: string): Promise<PasswordCheck> {
  // PHP's bcrypt stopped reading at a NUL byte, so "abc\0xyz" matched "abc".
  // No browser can type one; refuse it rather than copy that.
  if (password.includes('\0')) {
    await spendCheckTime(password);
    return NO_MATCH;
  }

  if (stored.startsWith('$argon2id$')) {
    let ok: boolean;
    try {
      ok = await argonVerify(stored, normalizePassword(password));
    } catch {
      await spendCheckTime(password);
      return NO_MATCH;
    }
    return { ok, rehash: ok && !stored.startsWith(ARGON2_CURRENT) };
  }

  // The older formats: the time of an Argon2id check is spent as well, so an
  // old account answers no faster than a current one.
  await spendCheckTime(password);

  if (stored.startsWith(WRAPPED_PREFIX)) {
    const ok = await verifyBcrypt(md5Hex(password), stored.slice(WRAPPED_PREFIX.length));
    return { ok, rehash: ok };
  }
  if (MD5_HEX.test(stored)) {
    const ok = timingSafeEqual(Buffer.from(stored), Buffer.from(md5Hex(password)));
    return { ok, rehash: ok };
  }
  if (stored.startsWith('$2')) {
    const ok = await verifyBcrypt(password, stored);
    return { ok, rehash: ok };
  }
  // 'none', the post-breach placeholders, and anything unrecognized.
  return NO_MATCH;
}

/** Checks a password against a bcrypt hash; a hash that can't be read never matches. */
async function verifyBcrypt(password: string, stored: string): Promise<boolean> {
  try {
    parseOptions(stored);
  } catch {
    return false;
  }
  return bcryptVerify(password, stored);
}

/** The MD5 of `text` as 32 lower-case hex digits (the old formats). */
function md5Hex(text: string): string {
  return createHash('md5').update(text, 'utf8').digest('hex');
}

// --- Rules for a new password -----------------------------------------------
// NIST SP 800-63B rev. 4: a minimum length (12, Todd's choice), any
// characters, no required mix of letters, digits or symbols, nothing trimmed,
// no expiry; and a check against passwords known to be bad: common passwords
// (common-passwords.txt.gz, used alone when Pwned Passwords can't be reached),
// passwords made only of the site's name or the user's, and one character
// repeated. Pwned Passwords is asked separately (breached.ts), since it's a
// network call. Passwords made before these rules keep working; at login the
// site checks them and asks the player to change one that's breached.

/** The words a password may not be made of: the site's own names. */
const SITE_WORDS = ['cassandra', 'werewolf', 'cassandrawerewolf', 'werewolfcassandra', 'boardgamegeek', 'bgg', 'cassy', 'wolf'];

let common: Set<string> | null = null;
/** The common passwords of 12 or more characters, lower-cased (read once, on first use). */
function commonPasswords(): Set<string> {
  common ??= new Set(
    gunzipSync(readFileSync(new URL('./common-passwords.txt.gz', import.meta.url)))
      .toString('utf8')
      .split('\n')
      .filter((line) => line !== ''),
  );
  return common;
}

/** The letters of `text`, lower-cased (digits, spaces and symbols dropped). */
const lettersOf = (text: string): string => text.toLowerCase().replace(/[^\p{L}]/gu, '');

/**
 * Whether `password` is on the common-password list (case ignored).
 * @param password - The password as typed.
 * @returns True when it's a common password.
 */
export function isCommonPassword(password: string): boolean {
  return commonPasswords().has(normalizePassword(password).toLowerCase());
}

/**
 * Why `password` can't be `name`'s new password, or null when it can, by the
 * rules that need no network (the length, the site's and the user's names,
 * one character repeated, the common-password list). Pwned Passwords is asked
 * separately (breached.ts).
 * @param password - The new password as typed.
 * @param name - The user name of the account.
 * @returns The player-facing reason, or null.
 */
export function passwordProblem(password: string, name: string): string | null {
  const p = normalizePassword(password);
  const chars = [...p];
  if (chars.length < PASSWORD_MIN_CHARS) {
    return `Your new password must be at least ${PASSWORD_MIN_CHARS} characters long. A few ordinary words strung together make a good one.`;
  }
  if (chars.length > PASSWORD_MAX_CHARS) {
    return `Your new password can be at most ${PASSWORD_MAX_CHARS.toLocaleString('en-US')} characters long.`;
  }
  if (p.includes('\0')) return "Your new password can't contain that character.";
  if (new Set(chars).size === 1) return "Your new password can't be one character repeated.";
  // Made only of a site word or the user name, with digits and symbols around
  // it: "Cassandra2026!" or "MyName12345!".
  const letters = lettersOf(p);
  const own = lettersOf(name);
  if ((own !== '' && letters === own) || SITE_WORDS.includes(letters)) {
    return "Your new password can't be just your user name or the site's name with numbers or symbols added.";
  }
  if (isCommonPassword(p)) return 'That password is on a list of common passwords that attackers try first. Please choose another.';
  return null;
}
