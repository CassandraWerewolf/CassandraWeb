// Writing to BGG as yourself, with your own BGG password (Todd, 2026-12-27):
//
//   GET    /api/me/bgg-password                       → BggPasswordSaved  is a BGG password saved in this browser?
//   POST   /api/games/:id/signup/post     SignupPost  → {ok}  a player in Sign-up: reply in the sign-up thread
//   GET    /api/games/:id/geekmail/recipients?alive=  → GeekMailRecipients  the game's moderators: who a mail goes to
//   POST   /api/games/:id/geekmail        GeekMailSend → GeekMailSent  the game's moderators: one GeekMail to the players
//
// The password is used for that one request and never stored; with
// remember: true it is saved encrypted in your browser (a cookie only your
// account can read). Leave bggPassword out to use the saved one. The mail's
// first line is "Cc: <everyone it went to>" (BGG has no cc field).
//
// Besides the procedures' refusals: 400 bgg_password_needed (none typed or
// saved), 400 bgg_login (BGG didn't accept the password), 409 bgg_off
// (Cassandra isn't writing to BGG), 409 bgg_not_allowed (this copy may only
// write to some threads or people), 409 no_recipients, 429 too_many (5 tries
// in 10 minutes), 502 bgg_error (BGG refused or couldn't be reached; nothing
// was sent), 502 bgg_unknown (no clear answer: it may have gone through).
import { z } from 'zod';

/** Text trimmed at both ends, 1 to `max` characters. */
const text = (max: number) =>
  z
    .string()
    .transform((t) => t.trim())
    .pipe(z.string().min(1).max(max));

/** The BGG password fields every write as yourself takes. */
const passwordFields = {
  /** Your BGG password, used for this request only; leave it out to use the one saved in this browser. */
  bggPassword: z.string().min(1).max(1000).optional(),
  /** Save the typed password, encrypted, in this browser (only your account can read it). */
  remember: z.boolean().optional(),
};

/** The answer of GET /api/me/bgg-password: whether a BGG password is saved in this browser for you. */
export const BggPasswordSaved = z.object({ saved: z.boolean() });
/** Whether a BGG password is saved in this browser. */
export type BggPasswordSaved = z.infer<typeof BggPasswordSaved>;

/** The body of POST /api/games/:id/signup/post: your reply in the game's sign-up thread, posted on BGG as you. */
export const SignupPost = z.strictObject({
  /** The reply's text, in BGG markup (1 to 5,000 characters). */
  message: text(5000),
  ...passwordFields,
});
/** A sign-up reply, as sent. */
export type SignupPost = z.input<typeof SignupPost>;

/** The query of GET /api/games/:id/geekmail/recipients: alive=1 for the living players only. */
export const GeekMailRecipientsQuery = z.object({ alive: z.enum(['0', '1']).optional() });

/** The answer of GET /api/games/:id/geekmail/recipients: the BGG names a mail would go to, A to Z. */
export const GeekMailRecipients = z.object({ names: z.array(z.string()) });
/** Who a moderator's mail goes to. */
export type GeekMailRecipients = z.infer<typeof GeekMailRecipients>;

/** The body of POST /api/games/:id/geekmail: one GeekMail from you to the game's players and its other moderators. */
export const GeekMailSend = z.strictObject({
  /** The subject (1 to 100 characters). */
  subject: text(100),
  /** The message, in BGG markup (1 to 10,000 characters); "Cc: …" is put in front of it. */
  message: text(10000),
  /** Only the players whose seats are still alive. */
  aliveOnly: z.boolean(),
  ...passwordFields,
});
/** A moderator's mail to the players, as sent. */
export type GeekMailSend = z.input<typeof GeekMailSend>;

/** The answer of POST /api/games/:id/geekmail: how many people it went to. */
export const GeekMailSent = z.object({ sentTo: z.number().int().nonnegative() });
/** A sent mail's count of recipients. */
export type GeekMailSent = z.infer<typeof GeekMailSent>;
