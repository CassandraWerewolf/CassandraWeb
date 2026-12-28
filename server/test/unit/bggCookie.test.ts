// "Remember BGG password" (v2, AES-256-GCM); the old site's v1 cookie is refused
// (fixtures/php-auth-reference.json holds one PHP made).
import { describe, expect, it } from 'vitest';
import {
  BGG_COOKIE,
  BGG_LEGACY_COOKIE,
  bggForgetPassword,
  bggHasSavedPassword,
  bggSavedPassword,
  bggSavePassword,
  decryptBggPassword,
  encryptBggPassword,
  parseCookieKey,
} from '../../src/auth/bggCookie.ts';
import { php } from '../support/php-reference.ts';

const key = parseCookieKey(Buffer.alloc(32, 9).toString('base64'))!;
const { uid, cookie } = php.bgg;

describe('the BGG cookie key', () => {
  it('reads 32 bytes of base64, around spaces and a newline', () => {
    expect(key).toHaveLength(32);
    expect(parseCookieKey(` ${php.bgg.key_b64}\n`)).toEqual(Buffer.alloc(32, 7));
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['31 bytes', Buffer.alloc(31, 7).toString('base64')],
    ['33 bytes', Buffer.alloc(33, 7).toString('base64')],
    ['not base64', `${php.bgg.key_b64.slice(0, -2)}!=`],
    ['base64url', Buffer.alloc(32, 0xfb).toString('base64url')],
  ])('is off when %s', (_label, raw) => {
    expect(parseCookieKey(raw)).toBeNull();
  });
});

describe('decrypting', () => {
  const value = encryptBggPassword(key, 42, 'bgg-pässword');

  it('reads a cookie back for the user who saved it, accents and all', () => {
    expect(value).toMatch(/^v2\.[A-Za-z0-9_-]+$/);
    expect(decryptBggPassword(key, 42, value)).toBe('bgg-pässword');
    expect(encryptBggPassword(key, 42, 'bgg-pässword')).not.toBe(value);
  });

  it.each([
    ['another user', key, 43, value],
    ['user 0', key, 0, value],
    ['another key', Buffer.alloc(32, 8), 42, value],
    ['one character changed', key, 42, value.slice(0, 10) + (value[10] === 'A' ? 'B' : 'A') + value.slice(11)],
    ['its tag cut short', key, 42, value.slice(0, -2)],
    ['no version', key, 42, value.slice(3)],
    ['padding added', key, 42, `${value}=`],
    ['the version changed to v1', key, 42, `v1.${value.slice(3)}`],
    ["the old site's v1 cookie (made by PHP)", parseCookieKey(php.bgg.key_b64)!, uid, cookie],
  ])('refuses %s', (_label, k, u, v) => {
    expect(decryptBggPassword(k, u, v)).toBeNull();
  });
});

describe('saving and reading', () => {
  it('saves nothing without a key, a password or a real user', () => {
    expect(bggSavePassword(null, 7, 'x')).toEqual([]);
    expect(bggSavePassword(key, 7, '')).toEqual([]);
    expect(bggSavePassword(key, 0, 'x')).toEqual([]);
    expect(bggSavePassword(key, 7, 'x')[0]?.options).toMatchObject({ maxAge: 365 * 86_400, secure: true, httpOnly: true });
  });

  it("deletes a cookie that can't be read, but keeps it while the key is missing", () => {
    const saved = bggSavePassword(key, 7, 'secret')[0]!.value;
    expect(bggSavedPassword(key, 7, { [BGG_COOKIE]: saved })).toEqual({ password: 'secret', cookies: [] });
    const other = bggSavedPassword(key, 8, { [BGG_COOKIE]: saved });
    expect(other.password).toBeNull();
    expect(other.cookies).toMatchObject([{ name: BGG_COOKIE, value: '', options: { maxAge: 0 } }]);
    expect(bggSavedPassword(null, 7, { [BGG_COOKIE]: saved })).toEqual({ password: null, cookies: [] });
    expect(bggHasSavedPassword(key, 7, { [BGG_COOKIE]: saved })).toBe(true);
    expect(bggHasSavedPassword(key, 8, { [BGG_COOKIE]: saved })).toBe(false);
  });

  it("deletes the old site's cookies when seen: the v1 one and the plain-text one", () => {
    const r = bggSavedPassword(key, uid, { [BGG_COOKIE]: cookie, [BGG_LEGACY_COOKIE]: 'plain' });
    expect(r.password).toBeNull();
    expect(r.cookies.map((c) => [c.name, c.options.maxAge])).toEqual([
      [BGG_COOKIE, 0],
      [BGG_LEGACY_COOKIE, 0],
    ]);
  });

  it('forgets both cookies, the new and the old', () => {
    expect(bggForgetPassword({}).length).toBe(0);
    expect(bggForgetPassword({ [BGG_COOKIE]: cookie, [BGG_LEGACY_COOKIE]: 'x' }).map((c) => [c.name, c.options.maxAge])).toEqual([
      [BGG_COOKIE, 0],
      [BGG_LEGACY_COOKIE, 0],
    ]);
  });
});
