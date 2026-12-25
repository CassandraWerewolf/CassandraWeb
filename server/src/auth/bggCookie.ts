// "Remember BGG password", stored encrypted in the player's browser. Replaces
// werewolf/php/bgg_cookie.php with a new cookie version on Node's built-in
// crypto (Todd, 2026-12-22 and 2026-12-23: simplicity over keeping saved
// passwords; players type theirs once more after the move).
//
// The BGG password is never stored in the database. When "remember" is
// ticked it goes in the __Host-cassy_bgg cookie, encrypted with the server's
// CASSY_COOKIE_KEY (AES-256-GCM). The encryption is tied to the user id, so
// the cookie only works for the user who saved it, and a copy of it is
// useless without the key. A new key makes every saved BGG password stop
// working (players type theirs once more); nothing else breaks.
//
// Without a valid key nothing is remembered: a typed password still works,
// and no password is ever stored unencrypted.
//
// Cookie value: "v2." + base64url without padding of (12-byte nonce ‖
// ciphertext ‖ 16-byte tag), associated data "cassy-bgg-v2:<user id>".
// Cookies the old site saved (v1, XChaCha20-Poly1305) and its older
// plain-text bgg_password cookie are deleted when seen.

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { DAY_SECONDS, type CookieChange, deleteSiteCookie, type RequestCookies, siteCookie } from './cookies.ts';

/** The "Remember BGG password" cookie's name. */
export const BGG_COOKIE = '__Host-cassy_bgg';
/** How long the "Remember BGG password" cookie lasts, in days. */
export const BGG_COOKIE_DAYS = 365;
/** The old site's plain-text cookie: deleted when seen. */
export const BGG_LEGACY_COOKIE = 'bgg_password';
const VERSION = 'v2';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** The 32-byte key from CASSY_COOKIE_KEY (base64), or null if it is missing or invalid. */
export function parseCookieKey(raw: string | undefined): Buffer | null {
  const text = raw?.trim() ?? '';
  if (!BASE64.test(text)) return null;
  const key = Buffer.from(text, 'base64');
  return key.length === KEY_BYTES ? key : null;
}

/**
 * The data the encryption is tied to: the cookie version and the user id, so a cookie only works for the user who saved it.
 */
function associatedData(uid: number): Buffer {
  return Buffer.from(`cassy-bgg-${VERSION}:${uid}`, 'utf8');
}

/** The cookie value for `password`, saved by user `uid`. */
export function encryptBggPassword(key: Buffer, uid: number, password: string): string {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(associatedData(uid));
  const body = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return `${VERSION}.${Buffer.concat([nonce, body, cipher.getAuthTag()]).toString('base64url')}`;
}

/** The password in a cookie value, or null if it isn't user `uid`'s, was changed, or needs another key. */
export function decryptBggPassword(key: Buffer, uid: number, value: string): string | null {
  const prefix = `${VERSION}.`;
  if (!Number.isInteger(uid) || uid <= 0 || !value.startsWith(prefix)) return null;
  const encoded = value.slice(prefix.length);
  if (!BASE64URL.test(encoded)) return null;
  const bin = Buffer.from(encoded, 'base64url');
  if (bin.length <= NONCE_BYTES + TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, bin.subarray(0, NONCE_BYTES), { authTagLength: TAG_BYTES });
    decipher.setAAD(associatedData(uid));
    decipher.setAuthTag(bin.subarray(bin.length - TAG_BYTES));
    const plain = Buffer.concat([decipher.update(bin.subarray(NONCE_BYTES, bin.length - TAG_BYTES)), decipher.final()]);
    const password = new TextDecoder('utf-8', { fatal: true }).decode(plain);
    return password === '' ? null : password;
  } catch {
    return null;
  }
}

/** Saves `password` for user `uid`. Nothing without a key. */
export function bggSavePassword(key: Buffer | null, uid: number, password: string): CookieChange[] {
  if (key === null || password === '' || uid <= 0) return [];
  return [siteCookie(BGG_COOKIE, encryptBggPassword(key, uid, password), BGG_COOKIE_DAYS * DAY_SECONDS)];
}

/**
 * The BGG password saved for user `uid`, or null. A cookie that can't be
 * decrypted (another user's, changed, saved by the old site, or under an
 * old key) is deleted, and so is the old plain-text cookie. Without a key
 * the cookie is kept, so it works again once the key is back.
 */
export function bggSavedPassword(
  key: Buffer | null,
  uid: number,
  cookies: RequestCookies,
): { password: string | null; cookies: CookieChange[] } {
  const changes = cookies[BGG_LEGACY_COOKIE] === undefined ? [] : [deleteLegacyBggCookie()];
  const raw = cookies[BGG_COOKIE];
  if (!raw || key === null) return { password: null, cookies: changes };
  const password = decryptBggPassword(key, uid, raw);
  return { password, cookies: password === null ? [deleteSiteCookie(BGG_COOKIE), ...changes] : changes };
}

/** Whether a saved BGG password for `uid` can be used (the "(saved)" hint). Changes no cookie. */
export function bggHasSavedPassword(key: Buffer | null, uid: number, cookies: RequestCookies): boolean {
  const raw = cookies[BGG_COOKIE];
  return raw !== undefined && key !== null && decryptBggPassword(key, uid, raw) !== null;
}

/** Forgets the saved BGG password: the cookie, and the old plain-text one. */
export function bggForgetPassword(cookies: RequestCookies): CookieChange[] {
  const changes: CookieChange[] = [];
  if (cookies[BGG_COOKIE] !== undefined) changes.push(deleteSiteCookie(BGG_COOKIE));
  if (cookies[BGG_LEGACY_COOKIE] !== undefined) changes.push(deleteLegacyBggCookie());
  return changes;
}

/** The old cookie was set without SameSite; delete it as PHP did. */
function deleteLegacyBggCookie(): CookieChange {
  return { name: BGG_LEGACY_COOKIE, value: '', options: { path: '/', secure: true, httpOnly: true, maxAge: 0 } };
}
