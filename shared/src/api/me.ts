// Your own things (step 5.1; more in 5.4):
//   POST /api/me/avatar/refresh   → AvatarRefreshAnswer  at most once a minute
// Errors: 429 wait (a refresh in the last minute), 502 bgg_error (BGG
// couldn't be asked, or the picture couldn't be read; nothing changed).
import { z } from 'zod';

export const AvatarRefreshAnswer = z.object({
  /** updated: a new picture; unchanged: it already matched BGG; none: no avatar on BGG. */
  status: z.enum(['updated', 'unchanged', 'none']),
  /** Your avatar now (/avatars/…), or null. */
  avatar: z.string().nullable(),
  message: z.string(),
});
export type AvatarRefreshAnswer = z.infer<typeof AvatarRefreshAnswer>;
