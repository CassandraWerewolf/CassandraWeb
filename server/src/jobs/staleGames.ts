// The stale-game job (phase 6, daily; inventory: bin/stale_games.php, issue
// #91). What counts as stale is the SQL function game_stale_reason (the
// front page hides the same games): a dated game 3 days past its start; a
// starts-when-full game full for 30 days, or open for a year.
//
// Each run, in this order:
//   1. Tidy (stale_games_tidy): a full starts-when-full game with no
//      full_since gets now; a warning is cleared when the game left
//      Sign-up, or its 14 days ran out and it isn't stale then (warnings
//      stick: Todd, 2026-12-23; a new start date clears one too).
//   2. Cancel: a game still stale 14 days after its warning
//      (game_cancel_stale, which re-checks it on the locked row and queues
//      the edit of Cassandra's sign-up post).
//   3. Warn: a stale game with no warning gets one now (stale_games_warn).
// Then each moderator gets one GeekMail listing their games from step 2, and
// one listing those from step 3, through the BGG outbox (kind
// mail_user_text), which sends one write at a time. The words are the old
// job's.
//
// A dry run (`npm run jobs -- stale-games`) only lists what it would do.

import { z } from 'zod';
import { callProc } from '../db/callProc.ts';
import { GAME_TZ } from '../games/deadlines.ts';
import { SITE } from './bggTexts.ts';

export const GRACE_DAYS = 14;

const Moderator = z.object({ id: z.coerce.number(), name: z.string() });
const StaleRow = z.object({
  id: z.coerce.number(),
  title: z.string(),
  thread_id: z.coerce.number().nullable(),
  start_date: z.string().nullable(),
  full_since: z.string().nullable(),
  stale_notice_at: z.string().nullable(),
  reason: z.enum(['date', 'full', 'open']).nullable(),
  step: z.enum(['fill', 'forget', 'cancel', 'warn']),
  moderators: z.union([z.string().transform((t) => JSON.parse(t) as unknown), z.unknown()]).pipe(z.array(Moderator)),
});
export type StaleGame = z.output<typeof StaleRow>;
export type Mod = z.output<typeof Moderator>;

export interface StaleMail {
  to: Mod;
  kind: 'canceled' | 'warning';
  games: number[];
  subject: string;
  body: string;
}

export interface StaleResult {
  apply: boolean;
  filled: number;
  forgotten: number;
  canceled: number[];
  warned: number[];
  mails: StaleMail[];
}

/** 'YYYY-MM-DD …' as "December 5, 2026" (the old job's date('F j, Y')). */
export function dayText(value: string | null): string {
  const m = value ? /^(\d{4})-(\d\d)-(\d\d)/.exec(value) : null;
  if (!m) return 'an unknown day';
  const d = new Temporal.PlainDate(Number(m[1]), Number(m[2]), Number(m[3]));
  return d.toLocaleString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

/** The day a warning runs out, on the game clock: "Friday, January 8" (date('l, F j', +14 days)). */
export function deadlineText(now: Temporal.Instant): string {
  const d = now.toZonedDateTimeISO(GAME_TZ).toPlainDate().add({ days: GRACE_DAYS });
  return d.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

/** Why the game is stale, in a few words, for a list in a GeekMail. */
function why(g: StaleGame): string {
  if (g.reason === 'full') return `full since ${dayText(g.full_since)}, not started`;
  if (g.reason === 'open') return `open since ${dayText(g.start_date)}, still not full`;
  return `was to start ${dayText(g.start_date)}`;
}

function gameLines(games: readonly StaleGame[]): string {
  return games.map((g) => `- "${g.title}" (${why(g)})\n  ${SITE}/game/${g.thread_id ?? ''}\n`).join('');
}

const TIPS: [NonNullable<StaleGame['reason']>, string][] = [
  ['date', 'A start date that has passed: if the game is still going ahead, set a new start date on its game page.'],
  ['full', 'A full game: start it.'],
  [
    'open',
    "A game that hasn't filled up in a year: if you still want to run it, set a new start date on its game page. " +
      'It can stay "starts when full"; the new date gives it another year.',
  ],
];

/** What a moderator can do about each kind of stale game among `games`. */
function advice(games: readonly StaleGame[]): string {
  const reasons = new Set(games.map((g) => g.reason));
  return TIPS.filter(([kind]) => reasons.has(kind))
    .map(([, tip]) => `${reasons.size > 1 ? '- ' : ''}${tip}\n`)
    .join('');
}

export function warningMail(games: readonly StaleGame[], deadline: string): { subject: string; body: string } {
  const one = games.length === 1;
  return {
    subject: one ? `Your game "${games[0]!.title}" will be canceled on ${deadline}` : `${games.length} of your games will be canceled on ${deadline}`,
    body:
      (one ? "Cassandra's sign-up list now hides this game of yours as stale:" : "Cassandra's sign-up list now hides these games of yours as stale:") +
      '\n\n' +
      gameLines(games) +
      '\n' +
      `Players can still find ${one ? 'it' : 'them'} and join.\n\n` +
      advice(games) +
      '\n' +
      (one ? "If it isn't going ahead, you can cancel it now on its game page" : "If a game isn't going ahead, you can cancel it now on its game page") +
      ': Moderator Controls, "Cancel this game".\n\n' +
      `Otherwise Cassandra will cancel ${one ? 'it' : 'them'} on ${deadline}.\n`,
  };
}

export function canceledMail(games: readonly StaleGame[]): { subject: string; body: string } {
  const one = games.length === 1;
  return {
    subject: one ? `Your game "${games[0]!.title}" has been canceled` : `${games.length} of your games have been canceled`,
    body:
      `Cassandra has canceled ${one ? 'this game' : 'these games'} of yours:\n\n` +
      gameLines(games) +
      '\n' +
      (one ? 'It was stale' : 'They were stale') +
      `, and nothing changed in the ${GRACE_DAYS} days after her notice. ` +
      (one ? 'Her sign-up post in the game thread now says the game is canceled' : 'Her sign-up post in each game thread now says the game is canceled') +
      ', and nobody can join.\n',
  };
}

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Each moderator's games, by name (natural order, ignoring case). */
export function byModerator(games: readonly StaleGame[]): [Mod, StaleGame[]][] {
  const out = new Map<number, [Mod, StaleGame[]]>();
  for (const g of games) {
    for (const m of g.moderators) {
      const entry = out.get(m.id) ?? [m, []];
      entry[1].push(g);
      out.set(m.id, entry);
    }
  }
  return [...out.values()].sort((a, b) => byName.compare(a[0].name, b[0].name));
}

/** What the job would do now, game by game (stale_games_list). */
export async function staleGamesList(): Promise<StaleGame[]> {
  return z.array(StaleRow).parse(await callProc('jobs', 'stale_games_list'));
}

/** One run. With `apply` false nothing changes: it reports what it would do. */
export async function staleGamesRun(
  log: (line: string) => void,
  options: { apply: boolean; now?: Temporal.Instant },
): Promise<StaleResult> {
  const now = options.now ?? Temporal.Now.instant();
  const result: StaleResult = { apply: options.apply, filled: 0, forgotten: 0, canceled: [], warned: [], mails: [] };
  const verb = (done: string, would: string) => (options.apply ? done : would);

  if (options.apply) {
    const [t] = await callProc<{ filled: number; forgotten: number }>('jobs', 'stale_games_tidy');
    result.filled = Number(t?.filled ?? 0);
    result.forgotten = Number(t?.forgotten ?? 0);
  }
  const list = await staleGamesList();
  if (!options.apply) {
    result.filled = list.filter((g) => g.step === 'fill').length;
    result.forgotten = list.filter((g) => g.step === 'forget').length;
  }
  if (result.filled + result.forgotten > 0) {
    log(`[stale] ${verb('filled in', 'would fill in')} full_since for ${result.filled}, ${verb('cleared', 'would clear')} ${result.forgotten} warnings`);
  }

  const canceled: StaleGame[] = [];
  for (const g of list.filter((x) => x.step === 'cancel')) {
    if (options.apply) {
      const [row] = await callProc<{ canceled: number; reason: string | null }>('jobs', 'game_cancel_stale', [g.id]);
      if (Number(row?.canceled) !== 1) continue; // it started, was canceled or changed meanwhile
    }
    canceled.push(g);
    log(`[stale] game ${g.id}: ${verb('canceled', 'would cancel')} (${g.reason})`);
  }

  let warned = list.filter((x) => x.step === 'warn');
  if (options.apply && warned.length > 0) {
    const rows = await callProc<{ id: number }>('jobs', 'stale_games_warn', [JSON.stringify(warned.map((g) => g.id))]);
    const ids = new Set(rows.map((r) => Number(r.id)));
    warned = warned.filter((g) => ids.has(g.id));
  }
  for (const g of warned) log(`[stale] game ${g.id}: ${verb('warned', 'would warn')} (${g.reason})`);

  const deadline = deadlineText(now);
  for (const [kind, games] of [['canceled', canceled], ['warning', warned]] as const) {
    for (const [to, theirs] of byModerator(games)) {
      const mail = kind === 'canceled' ? canceledMail(theirs) : warningMail(theirs, deadline);
      result.mails.push({ to, kind, games: theirs.map((g) => g.id), ...mail });
      if (options.apply) await callProc('jobs', 'bgg_mail_user_add', [to.id, mail.subject, mail.body]);
      log(`[stale] user ${to.id}: ${verb('GeekMail queued', 'would GeekMail')}: ${kind}, ${theirs.length} game(s)`);
    }
  }
  result.canceled = canceled.map((g) => g.id);
  result.warned = warned.map((g) => g.id);
  return result;
}

/** The daily task's line. */
export async function staleGamesDaily(log: (line: string) => void): Promise<string> {
  const r = await staleGamesRun(log, { apply: true });
  return `${r.canceled.length} canceled, ${r.warned.length} warned, ${r.mails.length} GeekMails queued, ${r.filled} filled in, ${r.forgotten} warnings cleared`;
}
