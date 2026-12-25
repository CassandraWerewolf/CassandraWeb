// The login library (src/auth/login.ts) against the auth procedures, on the
// test data only (users 900-906, fixtures.sql). Hashes were made by PHP
// (fixtures/php-auth-reference.json); every test starts from them again. A
// right password in any of them is replaced with Argon2id at login (step 7.3).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BreachAnswer } from '../../src/auth/breached.ts';
import {
  attemptLogin,
  BREACHED_PROBLEM,
  changeOwnPassword,
  checkOwnPassword,
  logout,
  resolveSession,
  setPwnedCheck,
  type LoginResult,
} from '../../src/auth/login.ts';
import { BGG_COOKIE, BGG_LEGACY_COOKIE } from '../../src/auth/bggCookie.ts';
import { hashPassword, verifyPassword } from '../../src/auth/passwords.ts';
import { AUTH_COOKIE, newToken, parseAuthCookie, selectorBytes, type Token, validatorHash } from '../../src/auth/tokens.ts';
import { callProc } from '../../src/db/callProc.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { attempts, failures, IP1, IP2, IP3, PW, resetLoginUsers, storedHash, tokensOf, U, YEAR } from './login-users.ts';

useCallProc();

/** A valid Argon2id hash (of a test-only password), for the database's own checks. */
const ARGON2 = '$argon2id$v=19$m=65536,t=3,p=1$doqX+xYryZoDrLLdJ3N6ww$N3t5hHAS+NZKvSeYRxnRHd/mywfJrtY89hQY47yYeow';
/** Stored hashes made from step 7.3 on. */
const ARGON2_NOW = /^\$argon2id\$v=19\$m=65536,t=3,p=1\$/;
/** Pwned Passwords answers "unknown" unless a test says otherwise (CASSY_PWNED_PASSWORDS=off). */
const pwnedSays = (answer: BreachAnswer | ((password: string) => Promise<BreachAnswer>)) =>
  setPwnedCheck(typeof answer === 'function' ? answer : async () => answer);
afterEach(() => pwnedSays('unknown'));

/** When a login last found the user's password breached, or null. */
async function breachedAt(id: number): Promise<Date | null> {
  return (await rootQuery<{ at: Date | null }>('SELECT password_breached_at AS at FROM Users WHERE id = ?', [id]))[0]!.at;
}

function cookieOf(result: LoginResult): string {
  if (result.status !== 'ok') throw new Error(`expected a login, got ${result.status}`);
  return `${result.token.selector}.${result.token.validator}`;
}

async function login(name: string, password: string, remember = true, ip: string | null = IP1): Promise<LoginResult> {
  return attemptLogin({ name, password, remember, ip });
}

describe.runIf(withFixtures)('logging in (auth procedures)', () => {
  beforeEach(resetLoginUsers);

  describe('the login form', () => {
    it('logs a bcrypt user in; "Permanent Login" keeps the token a year', async () => {
      const r = await login('LoginY', PW, true);
      expect(r).toMatchObject({ status: 'ok', user: { id: U.y, name: 'LoginY', level: 3, avatar: null } });
      const value = cookieOf(r);
      expect(r.status === 'ok' && r.cookies).toEqual([
        { name: AUTH_COOKIE, value, options: { path: '/', secure: true, httpOnly: true, sameSite: 'lax', maxAge: YEAR } },
      ]);
      expect(await tokensOf(U.y)).toEqual([{ persistent: 1, days: 365, selector: value.slice(0, 16) }]);
      expect(await storedHash(U.y)).toMatch(ARGON2_NOW);
      expect((await resolveSession({ [AUTH_COOKIE]: value }, IP1)).user).toEqual({
        id: U.y,
        name: 'LoginY',
        level: 3,
        avatar: null,
        password_breached: false,
      });
    });

    it('without it, the cookie ends with the browser and the token in 30 days', async () => {
      const r = await login('LoginY', PW, false);
      expect(r.status === 'ok' && r.cookies[0]!.options.maxAge).toBeUndefined();
      expect(await tokensOf(U.y)).toMatchObject([{ persistent: 0, days: 30 }]);
    });

    it('takes the name in any case, and answers with the name as stored', async () => {
      expect(await login('loginy', PW)).toMatchObject({ status: 'ok', user: { name: 'LoginY' } });
    });

    it.each([
      ['bcrypt $2y$ cost 12', U.y, 'LoginY', PW],
      ['md5bcrypt$ wrapper', U.wrapped, 'LoginWrapped', php.wrapped.password],
      ['plain MD5', U.md5, 'LoginMd5', php.md5.password],
      ['bcrypt cost 10', U.cost10, 'LoginCost10', php.cost10.password],
    ])('replaces a %s hash with Argon2id', async (_label, id, name, password) => {
      expect((await login(name, password)).status).toBe('ok');
      const now = await storedHash(id);
      expect(now).toMatch(ARGON2_NOW);
      expect(await verifyPassword(password, now)).toEqual({ ok: true, rehash: false });
      expect((await login(name, password)).status).toBe('ok');
      expect(await storedHash(id)).toBe(now);
    });

    it('gives an unknown name and a wrong password the same answer, and counts both', async () => {
      expect(await login('NoSuchUser', PW)).toEqual({ status: 'bad_credentials' });
      expect(await login('loginy', 'wrong')).toEqual({ status: 'bad_credentials' });
      expect(await attempts()).toEqual([
        { kind: 'login_fail', name: null, ip: IP1 },
        { kind: 'login_fail', name: 'LoginY', ip: IP1 },
      ]);
      expect(await tokensOf(U.y)).toEqual([]);
    });

    it.each([
      ['none', 'LoginNone', 'none'],
      ['a post-breach placeholder', 'LoginPlaceholder', php.placeholders.long],
    ])('never lets in a user whose password is %s', async (_label, name, stored) => {
      expect(await login(name, stored)).toEqual({ status: 'bad_credentials' });
      expect(await login(name, PW)).toEqual({ status: 'bad_credentials' });
    });

    it('tells a blocked user so only after the right password, and gives no token', async () => {
      expect(await login('LoginBlocked', 'wrong')).toEqual({ status: 'bad_credentials' });
      expect(await login('LoginBlocked', PW)).toEqual({ status: 'blocked' });
      expect(await tokensOf(U.blocked)).toEqual([]);
    });

    it('treats a name longer than the column as unknown', async () => {
      expect(await login('x'.repeat(51), PW)).toEqual({ status: 'bad_credentials' });
      expect(await attempts()).toEqual([{ kind: 'login_fail', name: null, ip: IP1 }]);
    });

    it('clears tokens that expired more than a day ago', async () => {
      await login('LoginWrapped', php.wrapped.password);
      await rootQuery('UPDATE Remember_tokens SET expires = NOW() - INTERVAL 2 DAY WHERE user_id = ?', [U.wrapped]);
      await login('LoginY', PW);
      expect(await tokensOf(U.wrapped)).toEqual([]);
    });
  });

  describe('the login limit', () => {
    it('stops an IP after 10 failures, even with the right password, for 15 minutes', async () => {
      await failures(9, null, IP1);
      expect((await login('LoginY', PW)).status).toBe('ok');
      await failures(1, null, IP1);
      expect(await login('LoginY', PW)).toEqual({ status: 'throttled', wait: 15 });
      expect((await login('LoginY', PW, true, IP2)).status).toBe('ok');
    });

    it('stops a user after 20 failures from any IPs, from every IP', async () => {
      await failures(20, 'LoginY', (i) => `198.51.100.${i + 1}`);
      expect(await login('LoginY', PW, true, IP3)).toEqual({ status: 'throttled', wait: 15 });
      expect((await login('LoginWrapped', php.wrapped.password, true, IP3)).status).toBe('ok');
    });

    it('lets them in again once the oldest failure is 15 minutes old', async () => {
      await failures(10, null, IP1, 14);
      expect(await login('LoginY', PW)).toEqual({ status: 'throttled', wait: 1 });
      await rootQuery('UPDATE Auth_attempts SET created = NOW() - INTERVAL 16 MINUTE');
      expect((await login('LoginY', PW)).status).toBe('ok');
    });

    it("forgets a user's failures from that IP only after a good login", async () => {
      await failures(3, 'LoginY', IP1);
      await failures(2, 'LoginY', IP2);
      await failures(1, null, IP1);
      expect((await login('LoginY', PW, true, IP1)).status).toBe('ok');
      expect(await attempts()).toEqual([
        { kind: 'login_fail', name: 'LoginY', ip: IP2 },
        { kind: 'login_fail', name: 'LoginY', ip: IP2 },
        { kind: 'login_fail', name: null, ip: IP1 },
      ]);
    });

    it('deletes attempts older than a day as new ones are counted', async () => {
      await failures(1, 'LoginY', IP2, 2 * 24 * 60);
      await login('LoginY', 'wrong');
      expect(await attempts()).toEqual([{ kind: 'login_fail', name: 'LoginY', ip: IP1 }]);
    });

    it('counts by name alone when there is no IP', async () => {
      await login('LoginY', 'wrong', true, null);
      expect(await attempts()).toEqual([{ kind: 'login_fail', name: 'LoginY', ip: null }]);
    });
  });

  describe('who is asking', () => {
    it('deletes a cookie that no longer logs anyone in', async () => {
      const value = cookieOf(await login('LoginY', PW));
      const deleted = { name: AUTH_COOKIE, value: '', options: { maxAge: 0 } };
      const wrong = `${value.slice(0, 17)}${'0'.repeat(64)}`;
      expect(await resolveSession({ [AUTH_COOKIE]: wrong }, IP1)).toMatchObject({ user: null, token: null, cookies: [deleted] });
      expect(await resolveSession({ [AUTH_COOKIE]: 'garbage' }, IP1)).toMatchObject({ user: null, cookies: [deleted] });
      await rootQuery('UPDATE Remember_tokens SET expires = NOW() - INTERVAL 1 MINUTE WHERE user_id = ?', [U.y]);
      expect(await resolveSession({ [AUTH_COOKIE]: value }, IP1)).toMatchObject({ user: null, cookies: [deleted] });
      expect(await resolveSession({}, IP1)).toEqual({ user: null, token: null, cookies: [] });
    });

    it('keeps a user blocked after logging in identified, as level 0', async () => {
      const value = cookieOf(await login('LoginY', PW));
      await rootQuery('UPDATE Users SET level = 0 WHERE id = ?', [U.y]);
      expect((await resolveSession({ [AUTH_COOKIE]: value }, IP1)).user).toEqual({
        id: U.y,
        name: 'LoginY',
        level: 0,
        avatar: null,
        password_breached: false,
      });
    });
  });

  describe('the old cassy_uid/cassy_pwd cookies', () => {
    const encodedPw = PW.replaceAll(' ', '+'); // as PHP's setcookie() wrote it

    it('are moved to a "Permanent Login" token once, the password decoded as PHP did', async () => {
      const s = await resolveSession({ cassy_uid: String(U.y), cassy_pwd: encodedPw, PHPSESSID: 'x' }, IP1);
      expect(s.user).toEqual({ id: U.y, name: 'LoginY', level: 3, avatar: null, password_breached: false });
      expect(s.cookies.map((c) => [c.name, c.options.domain ?? '', c.options.maxAge])).toEqual([
        ['cassy_uid', '', 0],
        ['cassy_uid', 'cassandrawerewolf.com', 0],
        ['cassy_pwd', '', 0],
        ['cassy_pwd', 'cassandrawerewolf.com', 0],
        ['PHPSESSID', '', 0],
        [AUTH_COOKIE, '', YEAR],
      ]);
      expect(parseAuthCookie(s.cookies.at(-1)!.value)).toEqual(s.token);
      expect(await tokensOf(U.y)).toMatchObject([{ persistent: 1, days: 365 }]);
    });

    it('replace an old-format hash on the way', async () => {
      const s = await resolveSession({ cassy_uid: String(U.md5), cassy_pwd: php.md5.password.replaceAll(' ', '+') }, IP1);
      expect(s.user?.id).toBe(U.md5);
      expect(await storedHash(U.md5)).toMatch(ARGON2_NOW);
    });

    it('with a wrong password are refused, counted and deleted', async () => {
      const s = await resolveSession({ cassy_uid: String(U.y), cassy_pwd: 'wrong' }, IP1);
      expect(s).toMatchObject({ user: null, token: null });
      expect(s.cookies.map((c) => c.name)).toEqual(['cassy_uid', 'cassy_uid', 'cassy_pwd', 'cassy_pwd']);
      expect(await attempts()).toEqual([{ kind: 'login_fail', name: 'LoginY', ip: IP1 }]);
    });

    it("don't move a blocked user to a token", async () => {
      const s = await resolveSession({ cassy_uid: String(U.blocked), cassy_pwd: encodedPw }, IP1);
      expect(s.user).toBeNull();
      expect(await tokensOf(U.blocked)).toEqual([]);
    });

    it('with an id that is not a user id are ignored; a huge one counts as unknown', async () => {
      expect((await resolveSession({ cassy_uid: 'abc', cassy_pwd: encodedPw }, IP1)).user).toBeNull();
      expect(await attempts()).toEqual([]);
      expect((await resolveSession({ cassy_uid: '99999999999', cassy_pwd: encodedPw }, IP1)).user).toBeNull();
      expect(await attempts()).toEqual([{ kind: 'login_fail', name: null, ip: IP1 }]);
    });

    it('are not checked while the auth cookie logs in', async () => {
      const value = cookieOf(await login('LoginY', PW));
      const s = await resolveSession({ [AUTH_COOKIE]: value, cassy_uid: String(U.y), cassy_pwd: 'wrong' }, IP1);
      expect(s).toMatchObject({ user: { id: U.y }, cookies: [] });
      expect(await attempts()).toEqual([]);
    });

    it('count towards the login limit', async () => {
      await failures(10, null, IP1);
      expect((await resolveSession({ cassy_uid: String(U.y), cassy_pwd: encodedPw }, IP1)).user).toBeNull();
    });
  });

  describe('logging out', () => {
    it("deletes this browser's token only, and every login cookie", async () => {
      const first = cookieOf(await login('LoginY', PW));
      const second = cookieOf(await login('LoginY', PW));
      const changes = await logout({ [AUTH_COOKIE]: first, cassy_uid: '1', [BGG_COOKIE]: 'v1.x', [BGG_LEGACY_COOKIE]: 'x' });
      expect(changes.map((c) => [c.name, c.options.maxAge])).toEqual([
        [AUTH_COOKIE, 0],
        ['cassy_uid', 0],
        ['cassy_uid', 0],
        [BGG_COOKIE, 0],
        [BGG_LEGACY_COOKIE, 0],
      ]);
      expect((await resolveSession({ [AUTH_COOKIE]: first }, IP1)).user).toBeNull();
      expect((await resolveSession({ [AUTH_COOKIE]: second }, IP1)).user?.id).toBe(U.y);
    });

    it('needs the whole cookie: the selector alone logs nobody out', async () => {
      const value = cookieOf(await login('LoginY', PW));
      await logout({ [AUTH_COOKIE]: `${value.slice(0, 17)}${'0'.repeat(64)}` });
      expect(await tokensOf(U.y)).toHaveLength(1);
    });
  });

  describe("a logged-in user's own password", () => {
    it('is checked, and a good one forgets their failures from that IP', async () => {
      await failures(2, 'LoginY', IP1);
      expect(await checkOwnPassword('player', U.y, 'wrong', IP1)).toEqual({ status: 'wrong' });
      expect(await attempts()).toHaveLength(3);
      expect(await checkOwnPassword('player', U.y, PW, IP1)).toEqual({ status: 'ok' });
      expect(await attempts()).toEqual([]);
      expect(await checkOwnPassword('player', 999_999, PW, IP1)).toEqual({ status: 'wrong' });
    });

    it('counts towards the login limit', async () => {
      await failures(20, 'LoginY', IP2);
      expect(await checkOwnPassword('player', U.y, PW, IP1)).toEqual({ status: 'throttled', wait: 15 });
    });
  });

  describe('changing your own password', () => {
    const NEW = 'a brand new password';
    async function token(remember: boolean): Promise<Token> {
      const r = await login('LoginY', PW, remember);
      if (r.status !== 'ok') throw new Error(r.status);
      return r.token;
    }
    const cookie = (t: Token) => ({ [AUTH_COOKIE]: `${t.selector}.${t.validator}` });
    async function change(current: Token): Promise<{ token: Token; maxAge: number | undefined }> {
      const r = await changeOwnPassword('player', U.y, PW, NEW, current, IP1);
      if (r.status !== 'ok') throw new Error(r.status);
      const token = parseAuthCookie(r.cookies[0]!.value);
      if (!token) throw new Error('no auth cookie');
      return { token, maxAge: r.cookies[0]!.options.maxAge };
    }

    it('logs every other browser out and keeps this one, still "Permanent Login"', async () => {
      const kept = await token(true);
      const other = await token(false);
      const r = await change(kept);
      expect(r.maxAge).toBe(YEAR);
      expect(await tokensOf(U.y)).toMatchObject([{ persistent: 1, days: 365, selector: r.token.selector }]);
      expect((await resolveSession(cookie(kept), IP1)).user).toBeNull();
      expect((await resolveSession(cookie(other), IP1)).user).toBeNull();
      expect((await resolveSession(cookie(r.token), IP1)).user?.id).toBe(U.y);
      expect((await verifyPassword(NEW, await storedHash(U.y))).ok).toBe(true);
    });

    it('keeps a browser-session login a browser-session login', async () => {
      const r = await change(await token(false));
      expect(r.maxAge).toBeUndefined();
      expect(await tokensOf(U.y)).toMatchObject([{ persistent: 0, days: 30 }]);
    });

    it('refuses a new password Pwned Passwords knows, after checking the current one, and changes nothing', async () => {
      const t = await token(true);
      const before = await storedHash(U.y);
      pwnedSays('breached');
      expect(await changeOwnPassword('player', U.y, 'wrong', NEW, t, IP1)).toEqual({ status: 'wrong' });
      expect(await changeOwnPassword('player', U.y, PW, NEW, t, IP1)).toEqual({ status: 'rejected', problem: BREACHED_PROBLEM });
      expect(await storedHash(U.y)).toBe(before);
      pwnedSays('unknown');
      expect((await changeOwnPassword('player', U.y, PW, NEW, t, IP1)).status).toBe('ok');
    });

    it('refuses a common or short new password before checking anything else', async () => {
      const t = await token(true);
      expect(await changeOwnPassword('player', U.y, 'wrong', 'iloveyou1234', t, IP1)).toMatchObject({ status: 'rejected' });
      expect(await changeOwnPassword('player', U.y, 'wrong', 'short one', t, IP1)).toMatchObject({ status: 'rejected' });
      expect(await attempts()).toEqual([]);
    });

    it('a new password clears the breach notice', async () => {
      pwnedSays('breached');
      await login('LoginY', PW);
      expect(await breachedAt(U.y)).not.toBeNull();
      pwnedSays('unknown');
      await change(await token(true));
      expect(await breachedAt(U.y)).toBeNull();
    });
  });

  describe('ask at login: the password is checked for breaches (step 7.3)', () => {
    it('a breached password is recorded and the login answer says so; the cookie login says so too', async () => {
      pwnedSays('breached');
      const r = await login('LoginY', PW);
      expect(r).toMatchObject({ status: 'ok', user: { password_breached: true } });
      expect(await breachedAt(U.y)).not.toBeNull();
      expect((await resolveSession({ [AUTH_COOKIE]: cookieOf(r) }, IP1)).user?.password_breached).toBe(true);
    });

    it('a clean answer clears it; no answer leaves it as it was', async () => {
      pwnedSays('breached');
      await login('LoginY', PW);
      pwnedSays('unknown');
      expect(await login('LoginY', PW)).toMatchObject({ user: { password_breached: true } });
      pwnedSays('clean');
      expect(await login('LoginY', PW)).toMatchObject({ user: { password_breached: false } });
      expect(await breachedAt(U.y)).toBeNull();
    });

    it('the common-password list counts as breached without asking Pwned Passwords', async () => {
      let asked = 0;
      pwnedSays(async () => {
        asked++;
        return 'clean';
      });
      await rootQuery('UPDATE Users SET password = ? WHERE id = ?', [await hashPassword('iloveyou1234'), U.y]);
      expect(await login('LoginY', 'iloveyou1234')).toMatchObject({ user: { password_breached: true } });
      expect(asked).toBe(0);
    });

    it('a slow answer is recorded in the background; the login answers without waiting for it', async () => {
      let answer: (a: BreachAnswer) => void = () => undefined;
      pwnedSays(() => new Promise((resolve) => (answer = resolve)));
      const t0 = Date.now();
      expect(await login('LoginY', PW)).toMatchObject({ status: 'ok', user: { password_breached: false } });
      expect(Date.now() - t0).toBeLessThan(5000);
      answer('breached');
      await expect.poll(() => breachedAt(U.y)).not.toBeNull();
    }, 15_000);

    it('the old cookies are checked too', async () => {
      pwnedSays('breached');
      const s = await resolveSession({ cassy_uid: String(U.y), cassy_pwd: PW.replaceAll(' ', '+') }, IP1);
      expect(s.user?.password_breached).toBe(true);
    });

    it('auth_password_breach_set changes nothing once the password has changed', async () => {
      await callProc('player', 'auth_password_breach_set', [U.y, ARGON2, true]);
      expect(await breachedAt(U.y)).toBeNull();
      await callProc('player', 'auth_password_breach_set', [U.y, php.bcrypt_y.hash, true]);
      expect(await breachedAt(U.y)).not.toBeNull();
    });
  });

  describe("the database's own checks", () => {
    const tokenArgs = () => {
      const t = newToken();
      return [selectorBytes(t), validatorHash(t)];
    };

    it.each([
      ['plain text', 'test-only plain'],
      ['bcrypt $2y$ cost 12 (no longer made)', php.bcrypt_y.hash],
      ['bcrypt cost 10', php.cost10.hash],
      ['Argon2i, not Argon2id', ARGON2.replace('$argon2id$', '$argon2i$')],
    ])('auth_login refuses a replacement hash in %s', async (_label, newHash) => {
      await expect(callProc('guest', 'auth_login', [U.y, php.bcrypt_y.hash, newHash, true, ...tokenArgs(), IP1])).rejects.toMatchObject({
        name: 'ProcRefusal',
        code: 'bad_hash',
      });
      expect(await storedHash(U.y)).toBe(php.bcrypt_y.hash);
      expect(await tokensOf(U.y)).toEqual([]);
    });

    it.each([
      ['the hash changed since it was checked (compared byte for byte)', U.y, php.bcrypt_y.hash.toUpperCase(), 'password_changed'],
      ['no hash was checked', U.y, null, 'password_changed'],
      ['the user is blocked', U.blocked, php.bcrypt_y.hash, 'blocked'],
      ['the user is unknown', 999_999, php.bcrypt_y.hash, 'user_not_found'],
    ])('auth_login refuses when %s', async (_label, id, checked, code) => {
      await expect(callProc('guest', 'auth_login', [id, checked, null, true, ...tokenArgs(), IP1])).rejects.toMatchObject({ code });
    });

    it.each([
      ['the new hash is not an Argon2id hash', U.y, php.bcrypt_y.hash, php.bcrypt_y.hash, 'bad_hash'],
      ['the hash changed since it was checked (compared byte for byte)', U.y, php.bcrypt_y.hash.toUpperCase(), ARGON2, 'password_changed'],
      ['the user is blocked', U.blocked, php.bcrypt_y.hash, ARGON2, 'blocked'],
      ['the user is unknown', 999_999, php.bcrypt_y.hash, ARGON2, 'user_not_found'],
    ])('auth_password_change refuses when %s, and changes nothing', async (_label, id, checked, newHash, code) => {
      const before = id === 999_999 ? null : await storedHash(id);
      await expect(callProc('player', 'auth_password_change', [id, checked, newHash, null, null, ...tokenArgs()])).rejects.toMatchObject({
        code,
      });
      if (before !== null) expect(await storedHash(id)).toBe(before);
    });
  });
});
