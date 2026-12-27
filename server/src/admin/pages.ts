// The admin pages (step 5.6): the lookup lists, players' levels and the vote
// nicknames. Routes allow level 1 only (config maxLevel 1); the level change
// checks again in SQL (admin_user_level_set), as every rule there.

import type { AdminGame, AdminUser, AdminUsersFilter, LevelChange, LevelChanged, NewNickname, VoteNickname } from 'cassy-shared/api';
import { Level } from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { PermissionDenied } from '../permissions.ts';

/**
 * The logged-in admin's user id.
 * @throws PermissionDenied unless the user is level 1.
 */
function adminId(auth: RequestAuth): number {
  if (!auth.user || auth.user.level !== 1) throw new PermissionDenied('Only admins may do this.');
  return auth.user.id;
}

const level = z.coerce.number().pipe(Level);

const GameRow = z.object({
  id: z.number(),
  number: z.number().nullable(),
  title: z.string(),
  status: z.string(),
  thread_id: z.number().nullable(),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
});

const UserRow = z.object({ id: z.number(), name: z.string(), level });

const ChangedRow = z.object({ from_level: level, to_level: level, changed: z.coerce.number() });

const ChangeRow = z.object({
  id: z.number(),
  user_id: z.number(),
  user_name: z.string(),
  changed_by: z.number(),
  changed_by_name: z.string(),
  from_level: level,
  to_level: level,
  changed_at: z.string(),
});

const NicknameRow = z.object({ id: z.number(), nickname: z.string(), user_id: z.number(), name: z.string() });
const NewNicknameRow = z.object({ id: z.coerce.number(), nickname: z.string() });

/** Every game's id, number and title, by id (game_ids.php). */
export async function adminGames(auth: RequestAuth): Promise<AdminGame[]> {
  adminId(auth);
  const rows = await callProc(auth.account, 'admin_games_list');
  return rows.map((raw) => {
    const r = GameRow.parse(raw);
    return {
      id: r.id,
      number: r.number,
      title: r.title,
      status: r.status as AdminGame['status'],
      threadId: r.thread_id,
      start: r.start_date,
      end: r.end_date,
    };
  });
}

/** Accounts by level (user_ids.php, privileged_users.php). */
export async function adminUsers(auth: RequestAuth, filter: AdminUsersFilter): Promise<AdminUser[]> {
  adminId(auth);
  const rows = await callProc(auth.account, 'admin_users_list', [filter]);
  return rows.map((raw) => UserRow.parse(raw));
}

/** Change an account's level; recorded in User_level_changes. */
export async function setUserLevel(auth: RequestAuth, userId: number, to: Level): Promise<LevelChanged> {
  const me = adminId(auth);
  const [raw] = await callProc(auth.account, 'admin_user_level_set', [me, userId, to]);
  const r = ChangedRow.parse(raw);
  return { from: r.from_level, to: r.to_level, changed: r.changed === 1 };
}

/** The latest level changes, newest first. */
export async function levelChanges(auth: RequestAuth, userId: number | undefined, limit: number): Promise<LevelChange[]> {
  adminId(auth);
  const rows = await callProc(auth.account, 'admin_level_changes', [userId ?? null, limit]);
  return rows.map((raw) => {
    const r = ChangeRow.parse(raw);
    return {
      id: r.id,
      user: { id: r.user_id, name: r.user_name },
      changedBy: { id: r.changed_by, name: r.changed_by_name },
      from: r.from_level,
      to: r.to_level,
      at: r.changed_at,
    };
  });
}

/** The vote scanner's nicknames, by nickname. */
export async function voteNicknames(auth: RequestAuth): Promise<VoteNickname[]> {
  adminId(auth);
  const rows = await callProc(auth.account, 'admin_nicknames_list');
  return rows.map((raw) => {
    const r = NicknameRow.parse(raw);
    return { id: r.id, nickname: r.nickname, user: { id: r.user_id, name: r.name } };
  });
}

/** Add a nickname (stored trimmed and lower case). */
export async function addVoteNickname(auth: RequestAuth, userId: number, nickname: string): Promise<NewNickname> {
  adminId(auth);
  const [raw] = await callProc(auth.account, 'admin_nickname_add', [userId, nickname]);
  return NewNicknameRow.parse(raw);
}

/**
 * Deletes a vote nickname (DELETE /api/admin/vote-nicknames/:id). Level 1 only.
 * @param auth - The request's login (a level 1 admin).
 * @param id - The nickname's id.
 * @throws PermissionDenied unless the user is level 1.
 */
export async function deleteVoteNickname(auth: RequestAuth, id: number): Promise<{ ok: true }> {
  adminId(auth);
  await callProc(auth.account, 'admin_nickname_delete', [id]);
  return { ok: true };
}
