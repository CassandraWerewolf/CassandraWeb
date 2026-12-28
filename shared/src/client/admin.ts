// Admin pages (src/api/admin.ts has the list and the rules).
import { z } from 'zod';
import {
  AdminGame,
  AdminUser,
  LevelChange,
  LevelChanged,
  NewNickname,
  VoteNickname,
  type AdminUsersFilter,
  type Level,
} from '../api/admin.ts';
import { apiCall } from './http.ts';

/** The answer `{ok: true}`. */
const Ok = z.object({ ok: z.literal(true) });

/** Every game's id, number and title. */
export const adminGames = () => apiCall('GET', 'admin/games', undefined, z.array(AdminGame));

/** Accounts: all, privileged (Admin and Staff), admin, staff or blocked. */
export const adminUsers = (level: AdminUsersFilter = 'all') =>
  apiCall('GET', `admin/users?level=${level}`, undefined, z.array(AdminUser));

/** Change an account's level (never your own). */
export const setUserLevel = (userId: number, level: Level) =>
  apiCall('PUT', `admin/users/${userId}/level`, { level }, LevelChanged);

/** The latest level changes, newest first; one account's with userId. */
export const levelChanges = (userId?: number, limit = 100) =>
  apiCall('GET', `admin/level-changes?limit=${limit}${userId ? `&user=${userId}` : ''}`, undefined, z.array(LevelChange));

/** The vote scanner's nicknames. */
export const voteNicknames = () => apiCall('GET', 'admin/vote-nicknames', undefined, z.array(VoteNickname));

/** Adds a vote nickname for a player (POST /api/admin/vote-nicknames); it is stored lower case. */
export const addVoteNickname = (userId: number, nickname: string) =>
  apiCall('POST', 'admin/vote-nicknames', { userId, nickname }, NewNickname);

/** Deletes a vote nickname by its id (DELETE /api/admin/vote-nicknames/:id). */
export const deleteVoteNickname = (id: number) => apiCall('DELETE', `admin/vote-nicknames/${id}`, undefined, Ok);
