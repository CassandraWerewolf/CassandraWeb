// Pwned Passwords (https://haveibeenpwned.com/API/v3#PwnedPasswords): whether
// a password has appeared in a known data breach, asked by range
// (k-anonymity), step 7.3. Only the first 5 hex characters of the password's
// SHA-1 leave the server; the service answers with every breached hash that
// starts with them (padded with fake ones, "Add-Padding", so the answer's size
// says nothing either), and the match is made here. The password, its full
// hash and the user's name are never sent.
//
// If the service is slow or down, the answer is "unknown" and the caller goes
// on with the local rules alone (passwords.ts): nobody is kept from changing a
// password or logging in because a third party is unavailable.

import { createHash } from 'node:crypto';
import { normalizePassword } from './passwords.ts';

/** The range endpoint; the 5-character prefix is appended. */
export const PWNED_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
/** How long to wait for an answer before going on without it. */
export const PWNED_TIMEOUT_MS = 3000;
/** The most of an answer read (a padded range is about 40 KB). */
const MAX_ANSWER_BYTES = 1_000_000;
/** The same User-Agent the site sends BGG: names the site, nothing about the user. */
const USER_AGENT = 'CassandraWerewolf/1.0 https://cassandrawerewolf.com';

/** What the check found: in a breach, not in one, or unknown (the service didn't answer). */
export type BreachAnswer = 'breached' | 'clean' | 'unknown';

/** A fetch function, so tests can stand in for the service. */
export type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;

/**
 * Asks Pwned Passwords whether `password` is in a known data breach.
 * @param password - The password as typed (hashed after NFKC normalization, as it's stored).
 * @param fetcher - The fetch to use (the global fetch by default).
 * @returns breached, clean, or unknown when the service can't be reached in time.
 */
export async function pwnedPassword(password: string, fetcher: FetchLike = fetch): Promise<BreachAnswer> {
  const sha1 = createHash('sha1').update(normalizePassword(password), 'utf8').digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const res = await fetcher(PWNED_RANGE_URL + prefix, {
      headers: { 'Add-Padding': 'true', 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(PWNED_TIMEOUT_MS),
    });
    if (!res.ok) return 'unknown';
    const body = await res.text();
    if (body.length > MAX_ANSWER_BYTES) return 'unknown';
    for (const line of body.split('\n')) {
      const [hashSuffix, count] = line.trim().split(':');
      // Padding lines have a count of 0: never a match.
      if (hashSuffix === suffix && Number(count) > 0) return 'breached';
    }
    return 'clean';
  } catch {
    return 'unknown';
  }
}
