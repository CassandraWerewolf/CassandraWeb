// A stand-in for the login library (src/auth/login.ts), for the HTTP tests
// that run without a database. The cookie "who" names a user to resolve.
import type { AuthLib } from '../../src/api/session.ts';
import type { AuthUser, LoginResult } from '../../src/auth/login.ts';
import type { RequestCookies } from '../../src/auth/cookies.ts';
import { authCookie, deleteAuthCookie, type Token } from '../../src/auth/tokens.ts';

/** The users the fake knows, by the value of the "who" cookie. */
export const USERS: Record<string, AuthUser> = {
  admin: { id: 1, name: 'Admin', level: 1 },
  staff: { id: 5, name: 'Staff', level: 2 },
  player: { id: 3, name: 'P1', level: 3 },
  blocked: { id: 9, name: 'Blocked', level: 0 },
  pictured: { id: 7, name: 'Pictured', level: 3, avatar: '7-135556.webp' },
  oldAvatar: { id: 8, name: 'OldAvatar', level: 3, avatar: 'Denise.jpg' },
  breached: { id: 9, name: 'Breached', level: 3, password_breached: true },
};

/** The login token every resolved session reports. */
export const TOKEN: Token = { selector: '0123456789abcdef', validator: 'a'.repeat(64) };
/** The token a successful login hands out. */
export const NEW_TOKEN: Token = { selector: 'fedcba9876543210', validator: 'b'.repeat(64) };

/** The fake login library, plus what it was asked and what a login answers. */
export interface FakeAuth extends AuthLib {
  /** Every call the fake saw, by kind, for the tests to check. */
  calls: { seenCookies: RequestCookies[]; loggedOut: (Token | null)[]; deleted: Token[]; logins: unknown[] };
  /** What attemptLogin answers. */
  loginResult: LoginResult;
}

/**
 * Makes a fresh fake login library: the "who" cookie picks a user from USERS, and attemptLogin answers `loginResult`.
 */
export function fakeAuth(): FakeAuth {
  const calls: FakeAuth['calls'] = { seenCookies: [], loggedOut: [], deleted: [], logins: [] };
  const fake: FakeAuth = {
    calls,
    loginResult: { status: 'ok', user: USERS.player!, token: NEW_TOKEN, cookies: [authCookie(NEW_TOKEN, true)] },
    resolveSession: async (cookies) => {
      calls.seenCookies.push(cookies);
      const user = cookies.who ? USERS[cookies.who] ?? null : null;
      return { user, token: user ? TOKEN : null, cookies: [] };
    },
    attemptLogin: async (input) => {
      calls.logins.push(input);
      return fake.loginResult;
    },
    logout: async (_cookies, current) => {
      calls.loggedOut.push(current ?? null);
      return [deleteAuthCookie()];
    },
    deleteToken: async (token) => {
      calls.deleted.push(token);
    },
  };
  return fake;
}
