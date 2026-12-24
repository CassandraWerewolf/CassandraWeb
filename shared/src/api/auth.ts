// Logging in and out, and who is logged in:
//   POST /api/login   LoginRequest → Me (and the login cookie)
//   POST /api/logout  → 204 (works when already logged out)
//   GET  /api/me      → Me, or 401 logged_out / blocked
// Errors: 400 bad_request; 401 bad_credentials (unknown name or wrong
// password: the same answer), logged_out, blocked (blocked after logging in);
// 403 blocked (at login), forbidden; 429 throttled, with Retry-After (seconds).
import { z } from 'zod';

export const LoginRequest = z.object({
  name: z.string().max(200),
  password: z.string().max(4096),
  /** "Permanent Login": a cookie for a year instead of the browser session. */
  remember: z.boolean(),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

/** The logged-in user. */
export const Me = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  /** 1 Admin, 2 Staff, 3 Player (a blocked user is never logged in). */
  level: z.literal([1, 2, 3]),
  /** Your BGG avatar as a link on our site (/avatars/...), or null for none. */
  avatar: z.string().nullable(),
});
export type Me = z.infer<typeof Me>;
