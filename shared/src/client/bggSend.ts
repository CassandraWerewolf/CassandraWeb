// Writing to BGG as yourself, with your own BGG password (src/api/bggSend.ts
// has the list and the rules).
import { z } from 'zod';
import { BggPasswordSaved, GeekMailRecipients, type GeekMailSend, GeekMailSent, type SignupPost } from '../api/bggSend.ts';
import { apiCall } from './http.ts';

/** Whether a BGG password is saved in this browser for you (GET /api/me/bgg-password). */
export const bggPasswordSaved = () => apiCall('GET', 'me/bgg-password', undefined, BggPasswordSaved);

/** Posts your "I signed up" reply in the game's sign-up thread, on BGG as you (POST /api/games/:id/signup/post). */
export const postSignup = (game: number, post: SignupPost) => apiCall('POST', `games/${game}/signup/post`, post, z.object({ ok: z.literal(true) }));

/** Who a moderator's GeekMail to the players goes to (GET /api/games/:id/geekmail/recipients). */
export const geekMailRecipients = (game: number, aliveOnly: boolean) =>
  apiCall('GET', `games/${game}/geekmail/recipients?alive=${aliveOnly ? 1 : 0}`, undefined, GeekMailRecipients);

/** Sends one GeekMail from you to the game's players and its other moderators (POST /api/games/:id/geekmail). */
export const sendGeekMail = (game: number, mail: GeekMailSend) => apiCall('POST', `games/${game}/geekmail`, mail, GeekMailSent);
