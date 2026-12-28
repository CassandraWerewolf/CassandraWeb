// Login tokens: the __Host-cassy_auth cookie. Ported from werewolf/php/auth.php,
// in the same format, so a browser logged in on the old site stays logged in.
//
// The cookie holds "selector.validator": 8 and 32 random bytes as hex.
// Remember_tokens keeps the selector and the SHA-256 of the validator's hex
// text (as PHP's hash('sha256', $validator)), never the validator itself.
// The __Host- prefix makes browsers accept the cookie only over HTTPS, for
// this exact host, on path /, so no other subdomain can set or replace it.
//
// "Permanent Login": the cookie lasts a year. Without it the cookie ends with
// the browser session. The token row's own expiry (a year or 30 days) is set
// by the database (sql/procedures/auth/auth_token_insert.sql).

import { createHash, randomBytes } from 'node:crypto';
import { DAY_SECONDS, type CookieChange, deleteSiteCookie, siteCookie } from './cookies.ts';

/** The login cookie's name. */
export const AUTH_COOKIE = '__Host-cassy_auth';
/** How long a "Permanent Login" cookie lasts, in days. */
export const PERSISTENT_DAYS = 365;

/** A token as the cookie carries it (lowercase hex). */
export interface Token {
  selector: string;
  validator: string;
}

const COOKIE_VALUE = /^([0-9a-f]{16})\.([0-9a-f]{64})$/;

/** A new random login token: an 8-byte selector and a 32-byte validator, as hex. */
export function newToken(): Token {
  return { selector: randomBytes(8).toString('hex'), validator: randomBytes(32).toString('hex') };
}

/** The token in an auth cookie's value, or null when it isn't one. */
export function parseAuthCookie(raw: string | undefined): Token | null {
  const m = raw === undefined ? null : COOKIE_VALUE.exec(raw);
  return m ? { selector: m[1]!, validator: m[2]! } : null;
}

/** The selector as stored (Remember_tokens.selector, 8 bytes). */
export function selectorBytes(token: Token): Buffer {
  return Buffer.from(token.selector, 'hex');
}

/** The validator's hash as stored (Remember_tokens.validator_hash, 32 bytes). */
export function validatorHash(token: Token): Buffer {
  return createHash('sha256').update(token.validator, 'latin1').digest();
}

/** Sets the auth cookie: a year with "Permanent Login", else for the browser session. */
export function authCookie(token: Token, persistent: boolean): CookieChange {
  return siteCookie(AUTH_COOKIE, `${token.selector}.${token.validator}`, persistent ? PERSISTENT_DAYS * DAY_SECONDS : undefined);
}

/** The cookie change that deletes the login cookie. */
export function deleteAuthCookie(): CookieChange {
  return deleteSiteCookie(AUTH_COOKIE);
}
