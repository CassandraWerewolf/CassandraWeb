// Your own things (step 5.1; more in 5.4):
//   POST /api/me/avatar/refresh   → AvatarRefreshAnswer  at most once a minute
// Errors: 429 wait (a refresh in the last minute), 502 bgg_error (BGG
// couldn't be asked, or the picture couldn't be read; nothing changed).
import { z } from 'zod';

/** The answer of POST /api/me/avatar/refresh: what happened to your avatar after asking BGG again. */
export const AvatarRefreshAnswer = z.object({
  /** updated: a new picture; unchanged: it already matched BGG; none: no avatar on BGG; deleted: BGG has no account with your name any more (your last avatar stays). */
  status: z.enum(['updated', 'unchanged', 'none', 'deleted']),
  /** Your avatar now (/avatars/…), or null. */
  avatar: z.string().nullable(),
  /** A sentence to show the player about the result. */
  message: z.string(),
});
/** The result of refreshing your avatar from BGG. */
export type AvatarRefreshAnswer = z.infer<typeof AvatarRefreshAnswer>;
