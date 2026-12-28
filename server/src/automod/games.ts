// Automod games (docs/rebuild/automod-plan.md, section 3, step 9): starting
// a game from a template, and the admin automod page. Each change is one
// procedure, which checks who may (am_game_create: a template you may start;
// the admin ones: a level 1 admin). Node writes the rules post the thread
// gets (texts.ts rulesPost) and shapes times: UTC from the API, BGG time in
// the database.

import type { AmAdminGames, AmGameCreate, AmStartable } from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { GAME_TZ } from '../games/deadlines.ts';
import { dbClock, dbDateTime, dbLength } from '../games/moderation.ts';
import { PermissionDenied } from '../permissions.ts';
import { getTemplate } from './templates.ts';
import { rulesPost } from './texts.ts';

/**
 * The logged-in user's id.
 *
 * @param auth - the request's login
 * @returns the user's id
 * @throws PermissionDenied when no one is logged in
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

/**
 * The logged-in level 1 admin's id.
 *
 * @param auth - the request's login
 * @returns the admin's id
 * @throws PermissionDenied for anyone else
 */
function requireAdmin(auth: RequestAuth): number {
  if (!auth.user || auth.user.level !== 1) throw new PermissionDenied('Only admins may do this.');
  return auth.user.id;
}

const num = z.coerce.number();
/** A comparison comes as 1 or 0. */
const bool = z.union([z.boolean(), z.number(), z.string()]).transform((v) => v === true || Number(v) === 1);
const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);

/** am_templates_startable's row. */
const StartableRow = z.object({ id: num, name: z.string(), owner_name: z.string(), players: num, mode: z.enum(['Edit', 'Test', 'Active']), description: z.string().nullable() });

/**
 * The templates you may start a game from, for the new-game form.
 *
 * @param auth - the request's login (anyone logged in)
 * @returns each template's id, name, owner, players, mode and description, by name
 * @throws PermissionDenied when no one is logged in
 */
export async function startableTemplates(auth: RequestAuth): Promise<AmStartable> {
  const rows = await callProc(auth.account, 'am_templates_startable', [requireUser(auth)]);
  return rows.map((raw) => {
    const r = StartableRow.parse(raw);
    return { id: r.id, name: r.name, ownerName: r.owner_name, players: r.players, mode: r.mode, description: r.description ?? '' };
  });
}

/** The request as the route hands it over (checked, the title trimmed). */
type GameInput = z.output<typeof AmGameCreate>;

/**
 * Starts an automod game: writes the thread's rules post from the template's
 * rule set and the game's settings, then makes the game in Sign-up with
 * Cassandra as its moderator (am_game_create). The thread id, when given,
 * has been found on BGG by the route.
 *
 * @param auth - the request's login
 * @param g - the new game's settings
 * @returns the new game's id
 * @throws ProcRefusal not_allowed, am_template_not_found, am_cannot_start, am_template_not_ready, bad_title,
 *   bad_automod_game, thread_in_use, am_limit_signup, am_limit_started, am_limit_site
 * @throws PermissionDenied when no one is logged in
 */
export async function createAutomodGame(auth: RequestAuth, g: GameInput): Promise<{ gameId: number }> {
  const user = requireUser(auth);
  const template = await getTemplate(auth, g.templateId);
  const start = g.startsWhenFull || g.start === null ? null : Temporal.Instant.from(g.start).toZonedDateTimeISO(GAME_TZ);
  const post = rulesPost(template.ruleset, { tieBreak: g.tieBreak, deadlines: g.deadlines, start, weekends: g.weekends });
  const d = g.deadlines;
  const rows = await callProc(auth.account, 'am_game_create', [
    user,
    g.templateId,
    g.title,
    g.threadId,
    g.startsWhenFull ? 1 : 0,
    g.startsWhenFull ? null : dbDateTime(g.start),
    g.tieBreak,
    d.speed,
    d.speed === 'Standard' ? dbClock(d.dusk) : null,
    d.speed === 'Standard' ? dbClock(d.dawn) : null,
    d.speed === 'Fast' ? dbLength(d.dayMinutes) : null,
    d.speed === 'Fast' ? dbLength(d.nightMinutes) : null,
    g.weekends ? 1 : 0,
    post,
  ]);
  return { gameId: z.object({ id: num }).parse(rows[0]).id };
}

/** am_admin_games' row (times already UTC: callProc turns DATETIME columns into ISO). */
const AdminGameRow = z.object({
  id: num,
  title: z.string(),
  thread_id: num.nullable(),
  status: z.string(),
  phase: z.enum(['day', 'night']),
  day: num,
  state: z.string(),
  deadline: z.string().nullable(),
  template_id: num,
  template_name: z.string(),
  wait_id: num.nullable(),
  wait_kind: z.string().nullable(),
  wait_created_at: z.string().nullable(),
  wait_sent_at: z.string().nullable(),
  wait_gave_up_at: z.string().nullable(),
  wait_unknown: bool,
  wait_error: z.string().nullable(),
  stuck: bool,
  log: json(z.array(z.object({ at: z.string(), step: z.string(), message: z.string() }))),
});

/**
 * A BGG time from inside a JSON column as UTC.
 *
 * @param central - "YYYY-MM-DD HH:MM:SS", US Central
 * @returns ISO 8601 UTC ("…Z")
 */
function utc(central: string): string {
  return Temporal.PlainDateTime.from(central.replace(' ', 'T')).toZonedDateTime(GAME_TZ, { disambiguation: 'compatible' }).toInstant().toString();
}

/**
 * The automod games still going, for the admin automod page.
 *
 * @param auth - the request's login (a level 1 admin)
 * @returns each game's place, the post it waits for, whether it is stopped, and its recent log
 * @throws PermissionDenied for anyone but a level 1 admin
 */
export async function adminAutomodGames(auth: RequestAuth): Promise<AmAdminGames> {
  const rows = await callProc(auth.account, 'am_admin_games', [requireAdmin(auth)]);
  return rows.map((raw) => {
    const r = AdminGameRow.parse(raw);
    return {
      id: r.id,
      title: r.title,
      threadId: r.thread_id,
      status: r.status,
      phase: r.phase,
      day: r.day,
      state: r.state,
      deadline: r.deadline,
      template: { id: r.template_id, name: r.template_name },
      wait:
        r.wait_id === null
          ? null
          : {
              id: r.wait_id,
              kind: r.wait_kind ?? '',
              createdAt: r.wait_created_at ?? '',
              sentAt: r.wait_sent_at,
              gaveUpAt: r.wait_gave_up_at,
              unknown: r.wait_unknown,
              error: r.wait_error,
            },
      stuck: r.stuck,
      log: r.log.map((l) => ({ at: utc(l.at), step: l.step, message: l.message })),
    };
  });
}

/**
 * Starts a game again that stopped on a failed post: the post counts as sent
 * (the admin found it in the thread), or Cassandra posts it again.
 *
 * @param auth - the request's login (a level 1 admin)
 * @param gameId - the game (Games.id)
 * @param postId - the BGG article the post is, or null: post it again
 * @returns ok
 * @throws ProcRefusal game_not_found, am_not_stuck
 * @throws PermissionDenied for anyone but a level 1 admin
 */
export async function resumeAutomodGame(auth: RequestAuth, gameId: number, postId: number | null): Promise<{ ok: true }> {
  await callProc(auth.account, 'am_admin_resume', [requireAdmin(auth), gameId, postId]);
  return { ok: true };
}

/**
 * An admin's message, posted by Cassandra in every automod game still going.
 *
 * @param auth - the request's login (a level 1 admin)
 * @param message - the post (BBCode)
 * @returns how many threads it goes to
 * @throws ProcRefusal bad_automod_post
 * @throws PermissionDenied for anyone but a level 1 admin
 */
export async function postToAutomodGames(auth: RequestAuth, message: string): Promise<{ games: number }> {
  const rows = await callProc(auth.account, 'am_admin_notice', [requireAdmin(auth), message]);
  return { games: z.object({ games: num }).parse(rows[0]).games };
}
