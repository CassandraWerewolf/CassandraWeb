// The daily deleted-accounts job (Todd, 2026-12-30): what happens when a
// player's BGG account is deleted. The avatars job, which runs just before
// this one, marks an account deleted when BGG answers 404 for its name
// (Users.bgg_deleted_at); it checks active players and the moderators of games
// in Sign-up or In Progress.
//
// Each run:
//   1. List (deleted_accounts_list):
//        cancel  a game in Sign-up whose moderators are all deleted accounts
//        unseat  a deleted account's seat in someone else's game in Sign-up
//        notify  a game in progress whose moderators are all deleted
//                accounts, not reported yet
//   2. Re-check: canceling can't be undone, so each account involved is
//      looked up on BGG once more. One BGG finds is unmarked and its games
//      are left alone; one BGG can't be asked about waits for tomorrow.
//   3. Cancel (game_cancel_deleted_mods: Cassandra's sign-up post says so),
//      unseat (seat_remove_deleted: the sign-up post is updated and the
//      moderators get the usual GeekMail), and report: the games are recorded
//      (games_orphan_notice, once each) and every Admin and Staff user
//      (staff_mail_list) gets one GeekMail listing them, through
//      bgg_mail_user_add, which keeps a copy in Cassandra's BGG Sent folder.
//
// A dry run (`npm run jobs -- deleted-accounts`) lists what it would do and
// asks BGG nothing.

import { z } from 'zod';
import { avatarBggDeleted } from '../avatars/refresh.ts';
import { bggAvatarLink } from '../bgg/user.ts';
import { callProc } from '../db/callProc.ts';
import { AVATAR_PAUSE_MS } from './avatars.ts';
import { SITE } from './bggTexts.ts';

/** A deleted account in a deleted_accounts_list row: user id and BGG name. */
const Account = z.object({ id: z.coerce.number(), name: z.string() });
/** A deleted_accounts_list row: the step, the game, the seat (unseat) and the deleted accounts it is about. */
const Row = z.object({
  step: z.enum(['cancel', 'unseat', 'notify']),
  id: z.coerce.number(),
  title: z.string(),
  thread_id: z.coerce.number().nullable(),
  seat_id: z.coerce.number().nullable(),
  accounts: z.union([z.string().transform((t) => JSON.parse(t) as unknown), z.unknown()]).pipe(z.array(Account)),
});
/** One thing the job would do: cancel a game, take a seat off a sign-up list, or report a game in progress. */
export type DeletedAccountsRow = z.output<typeof Row>;
/** A user: id and BGG name. */
export type Account = z.output<typeof Account>;

/** What a re-check found: the account is still deleted, BGG knows it again, or BGG couldn't be asked. */
export type Recheck = 'deleted' | 'found' | 'error';

/** What the job needs: a log, whether to change anything, and how to look an account up on BGG. */
export interface DeletedAccountsDeps {
  /** Where each step's line goes. */
  log: (line: string) => void;
  /** True to act; false for a dry run that only lists (and asks BGG nothing). */
  apply: boolean;
  /** Looks a BGG name up once more. Defaults to BGG's XML API with `bggToken`. */
  recheck?: (name: string) => Promise<Recheck>;
  /** BGG's API token, for the default re-check; without one nothing is done (it can't re-check). */
  bggToken?: string | null;
  /** Pause between two BGG lookups in milliseconds; defaults to {@link AVATAR_PAUSE_MS}. */
  pauseMs?: number;
  /** For tests: replaces the real wait between lookups. */
  sleep?: (ms: number) => Promise<void>;
}

/** What one run did (or would do, in a dry run). */
export interface DeletedAccountsResult {
  /** False for a dry run: nothing was changed. */
  apply: boolean;
  /** The ids of the games canceled. */
  canceled: number[];
  /** The seats taken off sign-up lists. */
  unseated: number[];
  /** The ids of the games in progress reported to Admin and Staff. */
  reported: number[];
  /** The Admin and Staff users GeekMailed. */
  mailed: Account[];
  /** The accounts BGG knows again (unmarked). */
  found: number[];
  /** Things left for tomorrow: BGG couldn't be asked, or a seat already has chat lines or orders. */
  waiting: number;
  /** The GeekMail to Admin and Staff, when there is one. */
  mail: { subject: string; body: string } | null;
}

/**
 * The GeekMail that tells Admin and Staff about games in progress with no moderator left on BGG.
 *
 * @param games - the games reported now (at least one), each with its deleted moderators
 * @returns the GeekMail's subject and body
 */
export function orphanMail(games: readonly DeletedAccountsRow[]): { subject: string; body: string } {
  const one = games.length === 1;
  const lines = games
    .map((g) => `- "${g.title}" (moderated by ${g.accounts.map((a) => a.name).join(', ')})\n  ${SITE}/game/${g.thread_id ?? ''}\n`)
    .join('');
  return {
    subject: one ? `Game "${games[0]!.title}" has no moderator left on BGG` : `${games.length} games in progress have no moderator left on BGG`,
    body:
      `The BGG ${one ? 'account of every moderator of this game' : 'accounts of every moderator of these games'} in progress ` +
      `${one ? 'has' : 'have'} been deleted, so nobody can moderate ${one ? 'it' : 'them'}:\n\n` +
      lines +
      '\n' +
      `On ${one ? 'its' : 'each'} game page you can add a moderator, or close the game.\n`,
  };
}

/**
 * What the job would do now (deleted_accounts_list).
 *
 * @returns each game to cancel, seat to remove and game to report
 */
export async function deletedAccountsList(): Promise<DeletedAccountsRow[]> {
  return z.array(Row).parse(await callProc('jobs', 'deleted_accounts_list'));
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/**
 * One run: list, re-check each account on BGG, then cancel, unseat and report.
 *
 * @param deps - the log, apply flag, BGG re-check and test hooks
 * @returns what was done (or would be)
 */
export async function deletedAccountsRun(deps: DeletedAccountsDeps): Promise<DeletedAccountsResult> {
  const { log, apply } = deps;
  const result: DeletedAccountsResult = { apply, canceled: [], unseated: [], reported: [], mailed: [], found: [], waiting: 0, mail: null };
  const verb = (done: string, would: string) => (apply ? done : would);
  let rows = await deletedAccountsList();
  if (rows.length === 0) return result;

  if (apply) {
    const token = deps.bggToken ?? null;
    const recheck =
      deps.recheck ??
      (async (name: string): Promise<Recheck> => {
        const link = await bggAvatarLink(name, token);
        return link === false ? 'deleted' : link === null ? 'error' : 'found';
      });
    if (!deps.recheck && !token) {
      log('[deleted] BGG_API_TOKEN is not set: nothing done (the accounts must be checked on BGG again first)');
      result.waiting = rows.length;
      return result;
    }
    const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const status = new Map<number, Recheck>();
    for (const a of new Map(rows.flatMap((r) => r.accounts.map((x) => [x.id, x] as const))).values()) {
      if (status.size > 0) await sleep(deps.pauseMs ?? AVATAR_PAUSE_MS);
      let s: Recheck;
      try {
        s = await recheck(a.name);
      } catch {
        s = 'error';
      }
      status.set(a.id, s);
      if (s === 'found') {
        await avatarBggDeleted('jobs', a.id)(false);
        result.found.push(a.id);
        log(`[deleted] user ${a.id}: BGG knows the account again; unmarked`);
      } else if (s === 'error') {
        log(`[deleted] user ${a.id}: BGG couldn't be asked; their games wait for tomorrow`);
      }
    }
    const ready = (r: DeletedAccountsRow) => r.accounts.every((a) => status.get(a.id) === 'deleted');
    result.waiting += rows.filter((r) => !ready(r) && r.accounts.some((a) => status.get(a.id) === 'error')).length;
    rows = rows.filter(ready);
  }

  for (const g of rows.filter((r) => r.step === 'cancel')) {
    if (apply) {
      const [row] = await callProc<{ canceled: number }>('jobs', 'game_cancel_deleted_mods', [g.id]);
      if (Number(row?.canceled) !== 1) continue;
    }
    result.canceled.push(g.id);
    log(`[deleted] game ${g.id}: ${verb('canceled', 'would cancel')} (every moderator's BGG account is deleted)`);
  }

  for (const s of rows.filter((r) => r.step === 'unseat')) {
    if (apply) {
      try {
        const [row] = await callProc<{ removed: number }>('jobs', 'seat_remove_deleted', [s.id, s.seat_id]);
        if (Number(row?.removed) !== 1) continue;
      } catch (err) {
        result.waiting++;
        log(`[deleted] game ${s.id}, seat ${s.seat_id}: left on the list (${message(err)})`);
        continue;
      }
    }
    result.unseated.push(s.seat_id!);
    log(`[deleted] game ${s.id}, seat ${s.seat_id}: user ${s.accounts[0]?.id} ${verb('taken off', 'would be taken off')} the sign-up list`);
  }

  let orphans = rows.filter((r) => r.step === 'notify');
  if (apply && orphans.length > 0) {
    const ids = new Set((await callProc<{ id: number }>('jobs', 'games_orphan_notice', [JSON.stringify(orphans.map((g) => g.id))])).map((r) => Number(r.id)));
    orphans = orphans.filter((g) => ids.has(g.id));
  }
  if (orphans.length > 0) {
    result.reported = orphans.map((g) => g.id);
    result.mail = orphanMail(orphans);
    result.mailed = z.array(Account).parse(await callProc('jobs', 'staff_mail_list'));
    for (const to of result.mailed) {
      if (apply) await callProc('jobs', 'bgg_mail_user_add', [to.id, result.mail.subject, result.mail.body]);
    }
    log(`[deleted] ${orphans.length} game(s) in progress with no moderator left: ${verb('GeekMail queued', 'would GeekMail')} to ${result.mailed.length} Admin and Staff`);
  }
  return result;
}

/**
 * The daily task: one applied run.
 *
 * @param deps - the log and BGG's API token (always applied)
 * @returns the counts line for the log and Job_runs
 */
export async function deletedAccountsDaily(deps: Omit<DeletedAccountsDeps, 'apply'>): Promise<string> {
  const r = await deletedAccountsRun({ ...deps, apply: true });
  return (
    `${r.canceled.length} canceled, ${r.unseated.length} taken off sign-up lists, ${r.reported.length} games reported to ` +
    `${r.mailed.length} Admin and Staff, ${r.found.length} accounts found on BGG again, ${r.waiting} waiting`
  );
}
