// The daily avatar job (phase 6; inventory: bin/avatars.php): keep active
// players' BGG avatars current, then tidy the avatars folder.
//
//   1. Refresh: each player from avatar_refresh_list (logged in within 90
//      days, or in a game in Sign-up or In Progress) through refreshAvatar
//      (src/avatars/refresh.ts): usually nothing changed and nothing is
//      downloaded. One player at a time, 2 seconds apart, through the one BGG
//      client (its exact User-Agent). Without BGG_API_TOKEN the refresh is
//      skipped (BGG answers 401 without it), as the old job did. A player
//      whose BGG account is gone (BGG answers 404) is marked and left off the
//      list from then on (Users.bgg_deleted_at; main's PR #188), so "errors"
//      means BGG trouble only.
//   2. Sweep: delete our files no Bio row names (sweepAvatars, avatar_names).
//
// A dry run (`npm run jobs -- avatars`) counts the players and the files it
// would delete, and asks BGG nothing.

import { callProc } from '../db/callProc.ts';
import type { BggGetOptions } from '../bgg/client.ts';
import { avatarBggDeleted, avatarStore, refreshAvatar, sweepAvatars, type RefreshResult } from '../avatars/refresh.ts';

/** Milliseconds to wait between two players' BGG lookups, so BGG sees a gentle, steady pace. */
export const AVATAR_PAUSE_MS = 2_000;

/** What the avatar job needs: the folder, the BGG token, a log and whether to change anything. */
export interface AvatarJobDeps {
  /** The avatars folder the site serves (AVATAR_DIR). */
  dir: string;
  /** BGG's API token, or null to skip the refresh (BGG answers 401 without one). */
  bggToken: string | null;
  /** Where progress and error lines go (one line each, no secrets). */
  log: (line: string) => void;
  /** True to refresh and delete; false for a dry run that only counts. */
  apply: boolean;
  /** Pause between players in milliseconds; defaults to {@link AVATAR_PAUSE_MS}. */
  pauseMs?: number;
  /** For tests: replaces the real wait between players. */
  sleep?: (ms: number) => Promise<void>;
  /** For tests: replaces the network fetch used for BGG. */
  fetch?: BggGetOptions['fetch'];
  /** For tests: replaces {@link refreshAvatar}. */
  refresh?: typeof refreshAvatar;
}

/** What one avatar run did. */
export interface AvatarJobResult {
  /** Players on the refresh list. */
  players: number;
  /** How many refreshes ended each way (updated, unchanged, none, deleted, error). */
  counts: Record<RefreshResult, number>;
  /** Files deleted by the sweep (or that would be, in a dry run). */
  swept: number;
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/**
 * Run the daily avatar job: refresh each listed player's BGG avatar, then sweep files no profile names.
 *
 * @param deps - the folder, token, log, apply flag and test hooks
 * @returns the player count, the refresh outcomes and the number of files swept
 * @remarks One player at a time, {@link AVATAR_PAUSE_MS} apart. A failure for one player is
 *   logged and counted as `error`; the run goes on.
 */
export async function avatarsRun(deps: AvatarJobDeps): Promise<AvatarJobResult> {
  const counts: Record<RefreshResult, number> = { updated: 0, unchanged: 0, none: 0, deleted: 0, error: 0 };
  const players = await callProc<{ id: number; name: string; avatar: string | null }>('jobs', 'avatar_refresh_list');
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const refresh = deps.refresh ?? refreshAvatar;
  let checked = 0;
  if (!deps.bggToken) {
    deps.log('[avatars] BGG_API_TOKEN is not set: skipping the refresh (BGG answers 401 without it)');
  } else if (deps.apply) {
    for (const p of players) {
      if (checked++ > 0) await sleep(deps.pauseMs ?? AVATAR_PAUSE_MS);
      const id = Number(p.id);
      let status: RefreshResult;
      try {
        const opts = { dir: deps.dir, bggToken: deps.bggToken, store: avatarStore('jobs', id), markDeleted: avatarBggDeleted('jobs', id), ...(deps.fetch ? { fetch: deps.fetch } : {}) };
        status = await refresh(id, String(p.name), p.avatar === null ? null : String(p.avatar), opts);
      } catch (err) {
        deps.log(`[avatars] user ${id}: ${message(err)}`);
        status = 'error';
      }
      counts[status]++;
      if (status === 'deleted') deps.log(`[avatars] user ${id}: BGG account deleted; skipped from now on`);
      else if (status === 'updated' || status === 'error') deps.log(`[avatars] user ${id}: ${status}`);
    }
  }
  const named = new Set((await callProc<{ avatar: string }>('jobs', 'avatar_names')).map((r) => String(r.avatar)));
  const swept = await sweepAvatars(deps.dir, named, deps.apply);
  return { players: deps.bggToken ? players.length : 0, counts, swept };
}

/**
 * The daily task: one applied avatar run.
 *
 * @param deps - the folder, token and log (always applied)
 * @returns the counts line for the log and Job_runs
 */
export async function avatarsDaily(deps: Omit<AvatarJobDeps, 'apply'>): Promise<string> {
  const r = await avatarsRun({ ...deps, apply: true });
  const c = r.counts;
  return `${r.players} active players: ${c.updated} updated, ${c.unchanged} unchanged, ${c.none} with no avatar, ${c.deleted} BGG accounts deleted, ${c.error} errors; ${r.swept} unused files deleted`;
}
