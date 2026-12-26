// Passwords: hashes made by the real PHP (fixtures/php-auth-reference.json) still
// work and are replaced with Argon2id; new hashes are Argon2id of the NFKC form; the
// rules for a new password (step 7.3); the Pwned Passwords range check.
import { SITE_USER_AGENT } from '../../src/bgg/client.ts';
import { describe, expect, it } from 'vitest';
import { pwnedPassword } from '../../src/auth/breached.ts';
import { hashPassword, isCommonPassword, passwordProblem, verifyPassword } from '../../src/auth/passwords.ts';
import { php } from '../support/php-reference.ts';

describe('verifyPassword with PHP-made hashes', () => {
  it.each([
    ['bcrypt $2y$12$', php.bcrypt_y],
    ['md5bcrypt$ wrapper', php.wrapped],
    ['plain MD5', php.md5],
    ['bcrypt cost 10', php.cost10],
    ['a password of 84 bytes', php.long],
    ['accents and a snowman', php.unicode],
  ])('%s: the right password matches and is replaced with Argon2id', async (_label, sample) => {
    expect(await verifyPassword(sample.password, sample.hash)).toEqual({ ok: true, rehash: true });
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
    ['a broken Argon2id hash', '$argon2id$v=19$m=65536,t=4,p=1$c29tZXNhbHQ$abc'],
    ['broken bcrypt', '$2y$12$tooShort'],
    ['a wrapper around something broken', 'md5bcrypt$nonsense'],
    ['uppercase MD5', php.md5.hash.toUpperCase()],
  ])('%s never matches', async (_label, stored) => {
    expect(await verifyPassword(stored, stored)).toEqual({ ok: false, rehash: false });
    expect(await verifyPassword('', stored)).toEqual({ ok: false, rehash: false });
  });

  it('a stored value that never matches still takes an Argon2id check of time', async () => {
    const t0 = performance.now();
    await verifyPassword('anything', 'none');
    expect(performance.now() - t0).toBeGreaterThan(20);
  });
});

describe('hashPassword', () => {
  it('makes Argon2id hashes with today’s settings, which need no re-hash', async () => {
    const h = await hashPassword('test-only new one');
    expect(h).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(await verifyPassword('test-only new one', h)).toEqual({ ok: true, rehash: false });
    expect(await verifyPassword('test-only new on', h)).toEqual({ ok: false, rehash: false });
  });

  it('hashes the NFKC form: a composed and a decomposed é, and full-width letters, are the same password', async () => {
    const h = await hashPassword('Café de la Lune ７');
    expect((await verifyPassword('Cafe\u0301 de la Lune 7', h)).ok).toBe(true);
    expect((await verifyPassword('Ｃａｆé de la Lune 7', h)).ok).toBe(true);
  });

  it('an Argon2id hash with older settings is replaced at login', async () => {
    const { hash } = await import('@node-rs/argon2');
    const old = await hash('older settings here', { memoryCost: 19456, timeCost: 2, parallelism: 1 });
    expect(await verifyPassword('older settings here', old)).toEqual({ ok: true, rehash: true });
  });
});

describe('passwordProblem (rules for a new password)', () => {
  it.each([
    ['11 characters, accents counted once', 'säfe12345ab', 'Beowulf', /at least 12 characters/],
    ['1,001 characters', 'ab'.repeat(500) + 'c', 'Beowulf', /at most 1,000 characters/],
    ['the user name with digits and symbols', 'BÉOWULF-2026!!', 'béowulf', /user name or the site's name/],
    ['the site name with digits', 'Cassandra2026!', 'Beowulf', /site's name/],
    ['the site words with spaces', 'Cassandra Werewolf 1', 'Beowulf', /site's name/],
    ['one character repeated', 'aaaaaaaaaaaaaaa', 'Beowulf', /one character repeated/],
    ['a common password', 'iloveyou1234', 'Beowulf', /common passwords/],
    ['a common password in other case', 'ILoveYou1987', 'Beowulf', /common passwords/],
  ])('refuses %s', (_label, password, name, message) => {
    expect(passwordProblem(password, name)).toMatch(message);
  });

  it.each([
    ['12 characters', 'tq8-Lmz!wx4r'],
    ['a passphrase', 'correct horse wolf moon'],
    ['digits and spaces only', '8473 2910 5562 83'],
    ['1,000 characters', 'ab'.repeat(500)],
    ['12 accented characters and an emoji', 'éàüöñçøåßæœ🐺'],
    ['spaces kept as typed', '  spaced out moon  '],
    ['the user name inside a longer phrase', 'beowulf hunts at midnight'],
  ])('accepts %s', (_label, password) => {
    expect(passwordProblem(password, 'Beowulf')).toBeNull();
  });

  it('the common-password list has only passwords of 12 or more characters', () => {
    expect(isCommonPassword('qwertyuiopasdfgh')).toBe(true);
    expect(isCommonPassword('password')).toBe(false);
  });
});

describe('pwnedPassword (Pwned Passwords by range)', () => {
  // SHA-1 of "correct horse wolf moon".
  const fakeFetch = (answer: string | Error, status = 200, seen: { url?: string; headers?: Record<string, string> } = {}) =>
    (async (url: string, init: { headers: Record<string, string> }) => {
      seen.url = url;
      seen.headers = init.headers;
      if (answer instanceof Error) throw answer;
      return new Response(answer, { status });
    }) as Parameters<typeof pwnedPassword>[1];

  /** The SHA-1 suffix after the 5-character prefix, as the service lists it. */
  async function suffixOf(password: string): Promise<{ prefix: string; suffix: string }> {
    const { createHash } = await import('node:crypto');
    const h = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
    return { prefix: h.slice(0, 5), suffix: h.slice(5) };
  }

  it('sends only the first 5 characters of the SHA-1, with padding asked for, and finds a listed one', async () => {
    const { prefix, suffix } = await suffixOf('correct horse wolf moon');
    const seen: { url?: string; headers?: Record<string, string> } = {};
    const answer = await pwnedPassword('correct horse wolf moon', fakeFetch(`0000000000000000000000000000000000A:0\r\n${suffix}:42\r\n`, 200, seen));
    expect(answer).toBe('breached');
    expect(seen.url).toBe(`https://api.pwnedpasswords.com/range/${prefix}`);
    expect(seen.headers).toMatchObject({ 'Add-Padding': 'true', 'User-Agent': SITE_USER_AGENT });
    expect(seen.url).not.toContain(suffix);
  });

  it('a padding line (count 0) is never a match', async () => {
    const { suffix } = await suffixOf('correct horse wolf moon');
    expect(await pwnedPassword('correct horse wolf moon', fakeFetch(`${suffix}:0\n`))).toBe('clean');
  });

  it('not listed: clean', async () => {
    expect(await pwnedPassword('correct horse wolf moon', fakeFetch('ABCDEF0123456789ABCDEF0123456789ABC:3\n'))).toBe('clean');
  });

  it.each([
    ['an error status', fakeFetch('busy', 503)],
    ['a network failure or timeout', fakeFetch(new Error('timed out'))],
  ])('%s: unknown', async (_label, fetcher) => {
    expect(await pwnedPassword('correct horse wolf moon', fetcher)).toBe('unknown');
  });
});
