// Passwords: checking a typed password against Users.password, making new
// hashes, and the rules for a new password. Ported from werewolf/php/auth.php.
//
// Stored formats, all still accepted at login:
//   $2y$12$…       bcrypt, PHP's password_hash() (and new hashes from here)
//   md5bcrypt$…    an old MD5 wrapped in bcrypt (bin/wrap_md5_passwords.php):
//                  checked, then replaced with plain bcrypt
//   32 hex digits  plain MD5, the oldest format: checked, then replaced
// Anything else never matches: 'none' (no password set yet) and the random
// values written over every password after the 2026 breach, whose owners
// set a new one through the sign-up page.
//
// New hashes are $2y$ at cost 12, exactly what PHP 8.5 makes, so the old
// site could still read them after a rollback. Every check does one bcrypt
// operation's work, whatever the stored format, so the time a check takes
// says nothing about the account.

import { createHash, timingSafeEqual } from 'node:crypto';
import { hash, parseOptions, verify } from '@node-rs/bcrypt';

/** The bcrypt cost of new hashes (PHP 8.5's default, so the old site could read them). */
export const BCRYPT_COST = 12;
/** The prefix of an old MD5 hash wrapped in bcrypt. */
export const WRAPPED_PREFIX = 'md5bcrypt$';
/** The shortest new password, in characters. */
export const PASSWORD_MIN_CHARS = 8;
/** The longest new password, in UTF-8 bytes (bcrypt reads no further). */
export const PASSWORD_MAX_BYTES = 72;

/** The result of checking a typed password against the stored one. */
export interface PasswordCheck {
  /** The password is right. */
  ok: boolean;
  /** Right, and stored in an old format or cost: store hashPassword(password) instead. */
  rehash: boolean;
}

const MD5_HEX = /^[0-9a-f]{32}$/;
const NO_MATCH: PasswordCheck = { ok: false, rehash: false };

/** A new hash for `password`: bcrypt $2y$, cost 12. */
export function hashPassword(password: string): Promise<string> {
  return hash(password, { cost: BCRYPT_COST, version: '2y' });
}

/**
 * The same work as checking a real password, for when there is nothing to
 * check (an unknown user name), so the answer takes as long.
 */
export async function spendCheckTime(password: string): Promise<void> {
  await hashPassword(password);
}

/** Checks `password` against a stored Users.password value. */
export async function verifyPassword(password: string, stored: string): Promise<PasswordCheck> {
  // PHP's bcrypt stopped reading at a NUL byte, so "abc\0xyz" matched "abc".
  // No browser can type one; refuse it rather than copy that.
  if (password.includes('\0')) {
    await spendCheckTime(password);
    return NO_MATCH;
  }

  if (stored.startsWith(WRAPPED_PREFIX)) {
    const ok = await verifyBcrypt(md5Hex(password), stored.slice(WRAPPED_PREFIX.length));
    return { ok, rehash: ok };
  }

  if (MD5_HEX.test(stored)) {
    const ok = timingSafeEqual(Buffer.from(stored), Buffer.from(md5Hex(password)));
    await spendCheckTime(password);
    return { ok, rehash: ok };
  }

  if (stored.startsWith('$2')) {
    let current: boolean;
    try {
      const { version, cost } = parseOptions(stored);
      current = version === '2y' && cost === BCRYPT_COST;
    } catch {
      await spendCheckTime(password);
      return NO_MATCH;
    }
    const ok = await verify(password, stored);
    // As PHP's password_needs_rehash: anything but $2y$ at cost 12.
    return { ok, rehash: ok && !current };
  }

  // 'none', the post-breach placeholders, and anything unrecognized.
  await spendCheckTime(password);
  return NO_MATCH;
}

/** Checks a password against a bcrypt hash; a hash that can't be read takes the same time and never matches. */
async function verifyBcrypt(password: string, stored: string): Promise<boolean> {
  try {
    parseOptions(stored);
  } catch {
    await spendCheckTime(password);
    return false;
  }
  return verify(password, stored);
}

/** The MD5 of `text` as 32 lower-case hex digits (the old formats). */
function md5Hex(text: string): string {
  return createHash('md5').update(text, 'utf8').digest('hex');
}

// --- Rules for a new password -----------------------------------------------
// At least 8 characters, no required mix of letters, digits or symbols (as
// current NIST advice says), nothing trimmed. At most 72 bytes, because bcrypt
// ignores the rest without saying so. Not the user name. Passwords made before
// these rules keep working; the rules apply only when a new one is chosen.

/** Why `password` can't be `name`'s new password, or null when it can. */
export function passwordProblem(password: string, name: string): string | null {
  if ([...password].length < PASSWORD_MIN_CHARS) {
    return `Your new password must be at least ${PASSWORD_MIN_CHARS} characters long.`;
  }
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
    return (
      `Your new password is too long. Only the first ${PASSWORD_MAX_BYTES}` +
      ' bytes would count (72 plain letters, fewer with accents or emoji).'
    );
  }
  if (password.toLowerCase() === name.toLowerCase()) {
    return "Your new password can't be your user name.";
  }
  return null;
}
