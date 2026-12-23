// Passwords against hashes made by the real PHP (fixtures/php-auth-reference.json).
import { describe, expect, it } from 'vitest';
import { hashPassword, passwordProblem, verifyPassword } from '../../src/auth/passwords.ts';
import { php } from '../support/php-reference.ts';

describe('verifyPassword with PHP-made hashes', () => {
  it.each([
    ['bcrypt $2y$12$', php.bcrypt_y, false],
    ['md5bcrypt$ wrapper', php.wrapped, true],
    ['plain MD5', php.md5, true],
    ['bcrypt cost 10', php.cost10, true],
    ['a password of 84 bytes', php.long, false],
    ['accents and a snowman', php.unicode, false],
  ])('%s: right password matches (re-hash: %s)', async (_label, sample, rehash) => {
    expect(await verifyPassword(sample.password, sample.hash)).toEqual({ ok: true, rehash });
  });

  it.each([
    ['bcrypt $2y$12$', php.bcrypt_y],
    ['md5bcrypt$ wrapper', php.wrapped],
    ['plain MD5', php.md5],
    ['bcrypt cost 10', php.cost10],
  ])('%s: a wrong password does not', async (_label, sample) => {
    expect(await verifyPassword(`${sample.password}x`, sample.hash)).toEqual({ ok: false, rehash: false });
    expect(await verifyPassword(sample.password.toUpperCase(), sample.hash)).toEqual({ ok: false, rehash: false });
  });

  it('bcrypt reads only the first 72 bytes, as in PHP', async () => {
    expect((await verifyPassword(php.long.password.slice(0, 72), php.long.hash)).ok).toBe(true);
    expect((await verifyPassword(php.long.password.slice(0, 71), php.long.hash)).ok).toBe(false);
  });

  it('a password with a NUL byte never matches (PHP stopped reading at it)', async () => {
    expect((await verifyPassword(`${php.bcrypt_y.password}\0more`, php.bcrypt_y.hash)).ok).toBe(false);
  });

  it.each([
    ['none (no password set yet)', 'none'],
    ['a 36-character post-breach placeholder', php.placeholders.long],
    ['a 24-character post-breach placeholder', php.placeholders.short],
    ['empty', ''],
    ['an unsupported scheme', '$argon2id$v=19$m=65536,t=4,p=1$c29tZXNhbHQ$abc'],
    ['broken bcrypt', '$2y$12$tooShort'],
    ['a wrapper around something broken', 'md5bcrypt$nonsense'],
    ['uppercase MD5', php.md5.hash.toUpperCase()],
  ])('%s never matches', async (_label, stored) => {
    expect(await verifyPassword(stored, stored)).toEqual({ ok: false, rehash: false });
    expect(await verifyPassword('', stored)).toEqual({ ok: false, rehash: false });
  });

  it('a stored value that never matches still takes a bcrypt check of time', async () => {
    const t0 = performance.now();
    await verifyPassword('anything', 'none');
    expect(performance.now() - t0).toBeGreaterThan(20);
  });
});

describe('hashPassword', () => {
  it('makes $2y$ cost-12 hashes, as PHP does, that need no re-hash', async () => {
    const h = await hashPassword('test-only new one');
    expect(h).toMatch(/^\$2y\$12\$[./A-Za-z0-9]{53}$/);
    expect(await verifyPassword('test-only new one', h)).toEqual({ ok: true, rehash: false });
  });
});

describe('passwordProblem (rules for a new password)', () => {
  it.each([
    ['7 characters, accents counted once', 'säfe123', 'Beowulf', /at least 8 characters/],
    ['73 bytes', 'a'.repeat(73), 'Beowulf', /too long/],
    ['37 two-byte characters (74 bytes)', 'é'.repeat(37), 'Beowulf', /too long/],
    ['the user name in other case', 'BÉOWULF1', 'béowulf1', /user name/],
  ])('refuses %s', (_label, password, name, message) => {
    expect(passwordProblem(password, name)).toMatch(message);
  });

  it.each([
    ['8 characters', 'abcdefgh'],
    ['72 bytes', 'a'.repeat(72)],
    ['8 accented characters', 'éééééééé'],
    ['spaces kept as typed', '  spaced  '],
  ])('accepts %s', (_label, password) => {
    expect(passwordProblem(password, 'Beowulf')).toBeNull();
  });
});
