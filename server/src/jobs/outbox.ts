// Sending the BGG outbox (Bgg_actions, rebuild migrations 30-31): the posts,
// edits and GeekMail the site's changes asked for (the player-list post, a
// canceled game, the vote counter's rules, replacement requests and
// hand-overs, the moderators' GeekMail, password GeekMail). Most rows hold
// ids only; each post's text is written as it goes, from the game as it is
// then (src/jobs/bggTexts.ts). The *_text kinds and thread_create carry the
// text they were given (Bgg_action_texts, rebuild migration 40). A new
// thread (thread_create) is made only with CASSY_BGG_CREATE_THREADS=on, and
// then recorded with bgg_action_thread_made (the game's thread id, and its
// player-list post queued).
//
// Every 15 s (src/jobs/service.ts), oldest first, one at a time:
//   take the row (bgg_action_claim; for a password, bgg_password_claim, which
//   sets the new password in the same transaction), send it, then record:
//     sent     bgg_action_sent (a new player-list post's id becomes the game's)
//     skipped  bgg_action_skipped: nothing to send after all
//     failed   bgg_action_failed: again in 1, 5, 15, 60, then 240 minutes;
//              given up at the 6th failure
//     unknown  bgg_action_unknown: never sent again by itself
// Nothing is sent while writing is off (no writer): the rows wait.

import { randomBytes } from 'node:crypto';
import { hashPassword } from '../auth/passwords.ts';
import { bggGet } from '../bgg/client.ts';
import type { BggWriter, WriteResult } from '../bgg/write.ts';
import { callProc } from '../db/callProc.ts';
import { bggWriteFor, type ClaimedAction, passwordMail } from './bggTexts.ts';
import { parseThread } from './thread.ts';

/** How often the jobs service sends the BGG outbox, in ms. */
export const OUTBOX_MS = 15_000;
/** The most rows one round sends. */
export const OUTBOX_BATCH = 20;
/** Minutes to wait after the 1st, 2nd, ... failure; the failure after the last gives up. */
export const RETRY_MINUTES = [1, 5, 15, 60, 240] as const;
/** A row held back (not allowed here, waiting on an unknown result) is looked at again after this. */
export const HOLD_MINUTES = 60;
/** How often a quiet outbox (writing off, or the login failing) says so in the log. */
export const IDLE_LOG_MS = 3_600_000;

/** What sending the outbox needs: the BGG writer (or why writing is off), the first-post lookup and a log. */
export interface OutboxDeps {
  /** Null while writing to BGG is off. */
  writer: BggWriter | null;
  /** Why writing is off, for the log. */
  why?: string;
  /** A thread's first post, when no post of the game is stored (one XML API read), or null. */
  firstArticle: (threadId: number) => Promise<number | null>;
  log: (line: string) => void;
  /** For tests. */
  newPassword?: () => string;
  now?: () => number;
}

/** How many outbox rows one round sent, skipped, failed, gave up on, left unknown or held (writing off). */
export interface OutboxRound {
  sent: number;
  skipped: number;
  failed: number;
  gaveUp: number;
  unknown: number;
  held: number;
}

interface DueRow {
  id: number;
  kind: string;
  user_name: string | null;
}

/** An error's message, for the log. */
const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** A JSON list of names (text, or already parsed) as strings; anything else is an empty list. */
function names(value: unknown): string[] {
  const v = typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
  return Array.isArray(v) ? v.map(String) : [];
}

/** A database value as a number, or null. */
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
/** A database value as text, or null. */
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** bgg_action_claim's row, typed. */
export function claimedAction(row: Record<string, unknown>): ClaimedAction {
  return {
    id: Number(row.id),
    kind: String(row.kind),
    game_id: num(row.game_id),
    seat_id: num(row.seat_id),
    user_id: num(row.user_id),
    attempts: Number(row.attempts),
    title: str(row.title),
    status: str(row.status),
    thread_id: num(row.thread_id),
    player_list_id: num(row.player_list_id),
    auto_vt: str(row.auto_vt),
    allow_nightfall: str(row.allow_nightfall),
    allow_nolynch: str(row.allow_nolynch),
    user_name: str(row.user_name),
    replaced_name: str(row.replaced_name),
    seat_alias: str(row.seat_alias),
    moderators: names(row.moderators),
    players: names(row.players),
    first_article: num(row.first_article),
    list_post_unknown: Number(row.list_post_unknown) === 1,
    subject: str(row.subject),
    body: str(row.body),
  };
}

/**
 * A thread's first post through the XML API (one article, with the token), as
 * the old reply_thread did through the article API: the post a reply answers.
 * Null when BGG didn't say.
 */
export function bggFirstArticleFinder(token: string | null, fetchImpl?: typeof fetch): OutboxDeps['firstArticle'] {
  return async (threadId) => {
    if (!token) return null;
    const options: Parameters<typeof bggGet>[1] = { bearer: token };
    if (fetchImpl) options.fetch = fetchImpl;
    const body = await bggGet(`https://boardgamegeek.com/xmlapi2/thread?id=${threadId}&count=1`, options);
    const thread = body === null ? null : parseThread(new TextDecoder().decode(body));
    return thread?.articles[0]?.articleId ?? null;
  };
}

/** A new password for the GeekMail: 20 random characters (120 bits; the old page made 12 hex digits). */
export const randomPassword = (): string => randomBytes(15).toString('base64url');

/** Makes the outbox round the service runs every OUTBOX_MS. */
export function outboxSender(deps: OutboxDeps): () => Promise<OutboxRound> {
  const now = deps.now ?? Date.now;
  let idleLoggedAt = -Infinity;
  let idleWhy = '';

  async function idle(why: string): Promise<void> {
    if (why === idleWhy && now() - idleLoggedAt < IDLE_LOG_MS) return;
    const [c] = await callProc<{ waiting: number; unknown: number; gave_up: number }>('jobs', 'bgg_outbox_counts');
    deps.log(`[bgg] not sending: ${why}; outbox: ${Number(c?.waiting ?? 0)} waiting, ${Number(c?.unknown ?? 0)} unknown, ${Number(c?.gave_up ?? 0)} given up`);
    idleWhy = why;
    idleLoggedAt = now();
  }

  return async function round(): Promise<OutboxRound> {
    const r: OutboxRound = { sent: 0, skipped: 0, failed: 0, gaveUp: 0, unknown: 0, held: 0 };
    const writer = deps.writer;
    if (!writer) {
      await idle(deps.why ?? 'writing to BGG is off');
      return r;
    }
    if (!(await writer.ready())) {
      await idle('the BGG login failed (tried again in a while)');
      return r;
    }
    idleWhy = '';
    const due = await callProc<DueRow>('jobs', 'bgg_actions_due', [OUTBOX_BATCH]);
    for (const row of due) {
      const id = Number(row.id);
      const tag = `[bgg] action ${id} (${row.kind})`;
      let attempts = 0;
      let result: WriteResult;
      try {
        if (row.kind === 'password_geekmail') {
          // Not allowed here (CASSY_BGG_MAIL_TO): don't take it, or the password would change for nothing.
          if (row.user_name === null || !writer.allowsMail([row.user_name])) {
            r.held++;
            continue;
          }
          const password = (deps.newPassword ?? randomPassword)();
          const [claimed] = await callProc<{ id: number; attempts: number; user_name: string }>('jobs', 'bgg_password_claim', [id, await hashPassword(password)]);
          if (!claimed) continue;
          attempts = Number(claimed.attempts);
          const mail = passwordMail(String(claimed.user_name), password);
          result = await writer.geekmail([String(claimed.user_name)], mail.subject, mail.body);
        } else {
          const [claimedRow] = await callProc('jobs', 'bgg_action_claim', [id]);
          if (!claimedRow) continue;
          const a = claimedAction(claimedRow);
          attempts = a.attempts;
          const w = bggWriteFor(a);
          if (w.type === 'skip') {
            await callProc('jobs', 'bgg_action_skipped', [id, w.reason]);
            deps.log(`${tag}, game ${a.game_id}: skipped: ${w.reason}`);
            r.skipped++;
            continue;
          }
          if (w.type === 'hold') {
            await callProc('jobs', 'bgg_action_failed', [id, w.reason, w.minutes]);
            deps.log(`${tag}, game ${a.game_id}: held for ${w.minutes} min: ${w.reason}`);
            r.held++;
            continue;
          }
          if (w.type === 'reply') {
            const replyTo = a.first_article ?? (await deps.firstArticle(w.threadId));
            result = await writer.reply(w.threadId, replyTo, w.body);
          } else if (w.type === 'edit') {
            result = await writer.edit(w.articleId, w.threadId, w.body);
          } else if (w.type === 'create') {
            const forum = writer.threadForum ?? null;
            if (forum === null) {
              await callProc('jobs', 'bgg_action_failed', [id, 'creating threads is off (CASSY_BGG_CREATE_THREADS)', HOLD_MINUTES]);
              deps.log(`${tag}, game ${a.game_id}: held for ${HOLD_MINUTES} min: creating threads is off`);
              r.held++;
              continue;
            }
            result = await writer.createThread(forum, w.subject, w.body);
            if (result.kind === 'sent') {
              if (result.threadId) {
                const [made] = await callProc<{ thread_set: number }>('jobs', 'bgg_action_thread_made', [id, result.threadId, result.postId]);
                const set = Number(made?.thread_set) === 1;
                deps.log(`${tag}, game ${a.game_id}: thread ${result.threadId} made${set ? '' : "; the game didn't take it (it has a thread, or another game has that id)"}`);
                r.sent++;
                continue;
              }
              // Made, but where? Never made again by itself: an admin looks.
              result = { kind: 'unknown', reason: "BGG made a thread but its answer didn't say which" };
            }
          } else {
            result = await writer.geekmail(w.to, w.subject, w.body);
          }
        }
      } catch (err) {
        // A database error before sending: the row stays as it was (or taken,
        // when the claim went through; then like an unknown result).
        deps.log(`${tag}: failed before sending: ${message(err)}`);
        r.failed++;
        continue;
      }
      await record(id, tag, attempts, result, r);
      if (result.kind === 'failed' && result.login) break;
    }
    if (r.sent + r.skipped + r.failed + r.gaveUp + r.unknown > 0) {
      deps.log(
        `[bgg] outbox round: ${r.sent} sent, ${r.skipped} skipped, ${r.failed} to try again, ${r.gaveUp} given up, ` +
          `${r.unknown} with an unknown result, ${r.held} held`,
      );
    }
    return r;
  };

  async function record(id: number, tag: string, attempts: number, result: WriteResult, r: OutboxRound): Promise<void> {
    if (result.kind === 'sent') {
      await callProc('jobs', 'bgg_action_sent', [id, result.postId]);
      deps.log(`${tag}: sent${result.postId ? ` (post ${result.postId})` : ''}`);
      r.sent++;
    } else if (result.kind === 'unknown') {
      await callProc('jobs', 'bgg_action_unknown', [id, result.reason]);
      deps.log(`${tag}: result unknown (${result.reason}); not sent again by itself`);
      r.unknown++;
    } else if (result.notAllowed) {
      await callProc('jobs', 'bgg_action_failed', [id, result.reason, HOLD_MINUTES]);
      deps.log(`${tag}: held for ${HOLD_MINUTES} min: ${result.reason}`);
      r.held++;
    } else if (attempts > RETRY_MINUTES.length) {
      await callProc('jobs', 'bgg_action_failed', [id, result.reason, null]);
      deps.log(`${tag}: gave up after ${attempts} tries: ${result.reason}`);
      r.gaveUp++;
    } else {
      const minutes = RETRY_MINUTES[Math.max(0, attempts - 1)]!;
      await callProc('jobs', 'bgg_action_failed', [id, result.reason, minutes]);
      deps.log(`${tag}: failed (${result.reason}); again in ${minutes} min`);
      r.failed++;
    }
  }
}
