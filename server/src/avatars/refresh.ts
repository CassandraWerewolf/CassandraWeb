// Bringing a user's avatar in line with BGG, and tidying the folder
// (inventory: werewolf/php/avatar.php avatar_refresh and avatar_sweep).
// Callers: POST /api/me/avatar/refresh (phase 5, the player's own) and the
// daily job (phase 6, active players).

import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { callProc, type DbAccount } from '../db/callProc.ts';
import { bggGet, type BggGetOptions } from '../bgg/client.ts';
import { bggAvatarLink } from '../bgg/user.ts';
import { saveWebp } from './image.ts';
import { AVATAR_NAME, avatarFileName, avatarLinkAllowed } from './names.ts';

/**
 * A refresh's outcome: updated (a new picture), unchanged (it already matched BGG), none (no avatar on BGG), deleted (BGG has no such account any more; the user is marked and keeps their last avatar) or error (BGG couldn't be asked, or the picture couldn't be read; nothing changed).
 */
export type RefreshResult = 'updated' | 'unchanged' | 'none' | 'deleted' | 'error';

/** What {@link refreshAvatar} needs: the folder, BGG's token and how to store the result. */
export interface AvatarRefreshDeps {
  /** The avatars folder. */
  dir: string;
  /** BGG_API_TOKEN; without it BGG answers 401, so the refresh is an error. */
  bggToken: string | null;
  /** Stores the user's Bio.avatar (avatarStore); resolves false if it failed. */
  store: (file: string | null) => Promise<boolean>;
  /** Marks (true) or unmarks (false) the user's BGG account as deleted (avatarBggDeleted); resolves false if it failed. */
  markDeleted: (deleted: boolean) => Promise<boolean>;
  /** For tests: the fetch the BGG client uses. */
  fetch?: BggGetOptions['fetch'];
}

/** Stores a user's Bio.avatar through procedure avatar_set, as `account`. */
export function avatarStore(account: DbAccount, userId: number): (file: string | null) => Promise<boolean> {
  return async (file) => {
    try {
      await callProc(account, 'avatar_set', [userId, file]);
      return true;
    } catch {
      return false;
    }
  };
}

/** Marks or unmarks a user's BGG account as deleted (Users.bgg_deleted_at) through procedure avatar_bgg_deleted_set, as `account`. */
export function avatarBggDeleted(account: DbAccount, userId: number): (deleted: boolean) => Promise<boolean> {
  return async (deleted) => {
    try {
      await callProc(account, 'avatar_bgg_deleted_set', [userId, deleted ? 1 : 0]);
      return true;
    } catch {
      return false;
    }
  };
}

/** True when `path` is a file that exists. */
async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** Deletes an avatar file from the folder, only when its name is one of ours. */
async function deleteOurs(dir: string, file: string | null): Promise<void> {
  if (file !== null && AVATAR_NAME.test(file)) await rm(join(dir, file), { force: true });
}

/**
 * Brings the user's avatar in line with BGG. `current` is their Bio.avatar now.
 *   updated    a new picture was saved (the old file is deleted)
 *   unchanged  BGG has the picture we already keep: nothing downloaded
 *   none       the user has no avatar on BGG (any old one is removed)
 *   deleted    BGG has no such account any more: the user is marked
 *              (Users.bgg_deleted_at, so the daily job skips them) and their
 *              last avatar is kept
 *   error      BGG couldn't be asked, or the picture couldn't be read; nothing changed
 * A lookup that finds the account clears the mark (a re-created account).
 */
export async function refreshAvatar(userId: number, bggName: string, current: string | null, deps: AvatarRefreshDeps): Promise<RefreshResult> {
  const via = deps.fetch ? { fetch: deps.fetch } : {};
  const link = await bggAvatarLink(bggName, deps.bggToken, via);
  if (link === null) return 'error';
  if (link === false) return (await deps.markDeleted(true)) ? 'deleted' : 'error';
  // BGG knows the name: a mark from earlier goes (a failure here is harmless; the next lookup tries again).
  await deps.markDeleted(false);

  if (link === '') {
    if (current === null) return 'none';
    if (!(await deps.store(null))) return 'error';
    await deleteOurs(deps.dir, current);
    return 'none';
  }

  if (!avatarLinkAllowed(link)) return 'error';
  const file = avatarFileName(userId, link);
  if (file === current && (await isFile(join(deps.dir, file)))) return 'unchanged';

  // Order matters: the new file exists before Bio names it, and the old file
  // goes only after nothing names it. If the delete fails, the sweep removes it.
  const bytes = await bggGet(link, via);
  if (bytes === null || !(await saveWebp(bytes, join(deps.dir, file)))) return 'error';
  if (!(await deps.store(file))) return 'error'; // the new file is left for the sweep
  if (current !== file) await deleteOurs(deps.dir, current);
  return 'updated';
}

/** The sweep leaves files younger than this alone: one may be about to be named. */
export const SWEEP_MIN_AGE_MS = 3_600_000;
const TMP_NAME = /^[0-9]+-[0-9]+\.webp\.tmp$/;

/**
 * Deletes our files (and leftover .tmp files) that no Bio row names, once
 * they are an hour old. Anything not named like ours is left alone. With
 * `apply` false it only counts. Returns how many it deleted (or would).
 */
export async function sweepAvatars(dir: string, named: ReadonlySet<string>, apply: boolean, now = Date.now()): Promise<number> {
  let deleted = 0;
  for (const entry of await readdir(dir)) {
    if (named.has(entry) || !(AVATAR_NAME.test(entry) || TMP_NAME.test(entry))) continue;
    const path = join(dir, entry);
    let info;
    try {
      info = await stat(path);
    } catch {
      continue;
    }
    if (!info.isFile() || info.mtimeMs >= now - SWEEP_MIN_AGE_MS) continue;
    deleted++;
    if (apply) await rm(path, { force: true });
  }
  return deleted;
}
