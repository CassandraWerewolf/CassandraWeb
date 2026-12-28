// Logging in and out, and who is logged in:
//   POST /api/login   LoginRequest → Me (and the login cookie)
//   POST /api/logout  → 204 (works when already logged out)
//   GET  /api/me      → Me, or 401 logged_out / blocked
//   POST /api/password-request  PasswordRequest → PasswordRequested (a new
//        password goes to the name's BGG GeekMail; 400 no_bgg_user,
//        429 throttled, 502 bgg_error)
// Errors: 400 bad_request; 401 bad_credentials (unknown name or wrong
// password: the same answer), logged_out, blocked (blocked after logging in);
// 403 blocked (at login), forbidden; 429 throttled, with Retry-After (seconds).
import { z } from 'zod';

/** The body of POST /api/login: the BGG user name, the site password and whether to stay logged in. */
export const LoginRequest = z.object({
  /** The BGG user name. */
  name: z.string().max(200),
  password: z.string().max(4096),
  /** "Permanent Login": a cookie for a year instead of the browser session. */
  remember: z.boolean(),
});
/** A login attempt. */
export type LoginRequest = z.infer<typeof LoginRequest>;

/** The logged-in user. */
export const Me = z.object({
  id: z.number().int().positive(),
  /** The user name, as stored on the account. */
  name: z.string(),
  /** 1 Admin, 2 Staff, 3 Player (a blocked user is never logged in). */
  level: z.literal([1, 2, 3]),
  /** Your BGG avatar as a link on our site (/avatars/...), or null for none. */
  avatar: z.string().nullable(),
  /**
   * Your password was found in a data breach or on a common-password list when you last logged in
   * with it: the site asks you to change it. Cleared when you change it.
   */
  passwordBreached: z.boolean(),
});
/** The logged-in user, as GET /api/me and POST /api/login answer. */
export type Me = z.infer<typeof Me>;

/** Ask for a password by BGG GeekMail (new or forgotten): your BGG user name. */
export const PasswordRequest = z.object({
  /** The BGG user name. */
  name: z.string().max(200),
});
/** A request for a new password by BGG GeekMail. */
export type PasswordRequest = z.infer<typeof PasswordRequest>;

/** The GeekMail is on its way, to this name (as the account has it, or as BGG spells it). */
export const PasswordRequested = z.object({
  name: z.string(),
});
/** The name a new password was sent to by GeekMail. */
export type PasswordRequested = z.infer<typeof PasswordRequested>;
