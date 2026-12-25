// The login library (src/auth/login.ts) against the auth procedures, on the
// test data only (users 900-906, fixtures.sql). Hashes were made by PHP
// (fixtures/php-auth-reference.json); every test starts from them again.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  attemptLogin,
  changeOwnPassword,
  checkOwnPassword,
  logout,
  resolveSession,
  type LoginResult,
} from '../../src/auth/login.ts';
import { BGG_COOKIE, BGG_LEGACY_COOKIE } from '../../src/auth/bggCookie.ts';
import { verifyPassword } from '../../src/auth/passwords.ts';
import { AUTH_COOKIE, newToken, parseAuthCookie, selectorBytes, type Token, validatorHash } from '../../src/auth/tokens.ts';
import { callProc } from '../../src/db/callProc.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { attempts, failures, IP1, IP2, IP3, PW, resetLoginUsers, storedHash, tokensOf, U, YEAR } from './login-users.ts';

useCallProc();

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
      expect(await storedHash(U.y)).toBe(php.bcrypt_y.hash);
      expect((await resolveSession({ [AUTH_COOKIE]: value }, IP1)).user).toEqual({ id: U.y, name: 'LoginY', level: 3, avatar: null });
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
      ['md5bcrypt$ wrapper', U.wrapped, 'LoginWrapped', php.wrapped.password],
      ['plain MD5', U.md5, 'LoginMd5', php.md5.password],
      ['bcrypt cost 10', U.cost10, 'LoginCost10', php.cost10.password],
    ])('replaces a %s hash with $2y$ cost 12', async (_label, id, name, password) => {
      expect((await login(name, password)).status).toBe('ok');
      const now = await storedHash(id);
      expect(now).toMatch(/^\$2y\$12\$/);
      expect(await verifyPassword(password, now)).toEqual({ ok: true, rehash: false });
      expect((await login(name, password)).status).toBe('ok');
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
      expect((await resolveSession({ [AUTH_COOKIE]: value }, IP1)).user).toEqual({ id: U.y, name: 'LoginY', level: 0, avatar: null });
    });
  });

  describe('the old cassy_uid/cassy_pwd cookies', () => {
    const encodedPw = PW.replaceAll(' ', '+'); // as PHP's setcookie() wrote it

    it('are moved to a "Permanent Login" token once, the password decoded as PHP did', async () => {
      const s = await resolveSession({ cassy_uid: String(U.y), cassy_pwd: encodedPw, PHPSESSID: 'x' }, IP1);
      expect(s.user).toEqual({ id: U.y, name: 'LoginY', level: 3, avatar: null });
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
      expect(await storedHash(U.md5)).toMatch(/^\$2y\$12\$/);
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
  });

  describe("the database's own checks", () => {
    const tokenArgs = () => {
      const t = newToken();
      return [selectorBytes(t), validatorHash(t)];
    };

    it.each([
      ['plain text', 'test-only plain'],
      ['bcrypt cost 10', php.cost10.hash],
      ['bcrypt $2b$', php.bcrypt_y.hash.replace('$2y$', '$2b$')],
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
      ['the new hash is not a bcrypt hash of cost 12 or more', U.y, php.bcrypt_y.hash, php.cost10.hash, 'bad_hash'],
      ['the hash changed since it was checked (compared byte for byte)', U.y, php.bcrypt_y.hash.toUpperCase(), php.bcrypt_y.hash, 'password_changed'],
      ['the user is blocked', U.blocked, php.bcrypt_y.hash, php.bcrypt_y.hash, 'blocked'],
      ['the user is unknown', 999_999, php.bcrypt_y.hash, php.bcrypt_y.hash, 'user_not_found'],
    ])('auth_password_change refuses when %s, and changes nothing', async (_label, id, checked, newHash, code) => {
      const before = id === 999_999 ? null : await storedHash(id);
      await expect(callProc('player', 'auth_password_change', [id, checked, newHash, null, null, ...tokenArgs()])).rejects.toMatchObject({
        code,
      });
      if (before !== null) expect(await storedHash(id)).toBe(before);
    });
  });
});
