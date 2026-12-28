// The auth cookie, in the format PHP made (fixtures/php-auth-reference.json).
import { describe, expect, it } from 'vitest';
import {
  AUTH_COOKIE,
  authCookie,
  deleteAuthCookie,
  newToken,
  parseAuthCookie,
  selectorBytes,
  validatorHash,
} from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';

describe('tokens', () => {
  it("stores the same validator hash as PHP's hash('sha256', $validator)", () => {
    const token = { selector: php.token.selector, validator: php.token.validator };
    expect(validatorHash(token).toString('hex')).toBe(php.token.validator_sha256);
    expect(selectorBytes(token).toString('hex')).toBe(php.token.selector);
    expect(selectorBytes(token)).toHaveLength(8);
  });

  it('reads a cookie PHP set', () => {
    expect(parseAuthCookie(`${php.token.selector}.${php.token.validator}`)).toEqual({
      selector: php.token.selector,
      validator: php.token.validator,
    });
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['uppercase hex', `${php.token.selector.toUpperCase()}.${php.token.validator}`],
    ['a short selector', `${php.token.selector.slice(1)}.${php.token.validator}`],
    ['a long validator', `${php.token.selector}.${php.token.validator}0`],
    ['a third part', `${php.token.selector}.${php.token.validator}.x`],
    ['URL-encoded', `${php.token.selector}%2E${php.token.validator}`],
  ])('refuses a cookie that is %s', (_label, raw) => {
    expect(parseAuthCookie(raw)).toBeNull();
  });

  it('makes new tokens in the same format, never the same twice', () => {
    const a = newToken();
    const b = newToken();
    expect(parseAuthCookie(`${a.selector}.${a.validator}`)).toEqual(a);
    expect(a.selector).not.toBe(b.selector);
    expect(a.validator).not.toBe(b.validator);
  });

  it('sets the cookie for a year with "Permanent Login", else for the browser session', () => {
    const t = newToken();
    const base = { path: '/', secure: true, httpOnly: true, sameSite: 'lax' };
    expect(authCookie(t, true)).toEqual({
      name: AUTH_COOKIE,
      value: `${t.selector}.${t.validator}`,
      options: { ...base, maxAge: 365 * 86_400 },
    });
    expect(authCookie(t, false).options).toEqual(base);
    expect(deleteAuthCookie()).toEqual({ name: AUTH_COOKIE, value: '', options: { ...base, maxAge: 0 } });
  });
});
