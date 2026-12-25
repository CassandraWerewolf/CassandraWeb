// Admin pages (step 5.6), level 1 only.
//
//   GET    /api/admin/games                     → AdminGame[]
//   GET    /api/admin/users?level=              AdminUsersQuery → AdminUser[]
//   PUT    /api/admin/users/:id/level           LevelSet → LevelChanged
//   GET    /api/admin/level-changes?user=&limit= LevelChangesQuery → LevelChange[]
//   GET    /api/admin/vote-nicknames            → VoteNickname[]
//   POST   /api/admin/vote-nicknames            NicknameAdd → NewNickname
//   DELETE /api/admin/vote-nicknames/:id        → {ok: true}
//
// Levels: 0 Blocked, 1 Admin, 2 Staff, 3 Player. Nobody changes their own
// level. A block takes effect at the player's next request. Nicknames are
// stored lower case; the vote scanner reads them at each scan.
import { z } from 'zod';
import { GameStatus } from './game.ts';

const id = z.number().int().positive();

export const Level = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
export type Level = z.infer<typeof Level>;

export const LEVEL_NAMES: Record<Level, string> = { 0: 'Blocked', 1: 'Admin', 2: 'Staff', 3: 'Player' };

export const AdminGame = z.object({
  id,
  number: z.number().int().nullable(),
  title: z.string(),
  status: GameStatus,
  threadId: z.number().int().nullable(),
  start: z.string().nullable(),
  end: z.string().nullable(),
});
export type AdminGame = z.infer<typeof AdminGame>;

/** all: every account by name; privileged: Admin and Staff by level; or one level. */
export const AdminUsersFilter = z.enum(['all', 'privileged', 'admin', 'staff', 'blocked']);
export type AdminUsersFilter = z.infer<typeof AdminUsersFilter>;

export const AdminUsersQuery = z.object({ level: AdminUsersFilter.default('all') }).strict();
export type AdminUsersQuery = z.infer<typeof AdminUsersQuery>;

export const AdminUser = z.object({ id, name: z.string(), level: Level });
export type AdminUser = z.infer<typeof AdminUser>;

export const LevelSet = z.object({ level: Level }).strict();
export type LevelSet = z.infer<typeof LevelSet>;

/** changed is false when the account had that level already (nothing recorded). */
export const LevelChanged = z.object({ from: Level, to: Level, changed: z.boolean() });
export type LevelChanged = z.infer<typeof LevelChanged>;

export const LevelChangesQuery = z
  .object({
    user: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().min(1).max(500).default(100),
  })
  .strict();
export type LevelChangesQuery = z.infer<typeof LevelChangesQuery>;

export const LevelChange = z.object({
  id,
  user: z.object({ id, name: z.string() }),
  changedBy: z.object({ id, name: z.string() }),
  from: Level,
  to: Level,
  at: z.string(),
});
export type LevelChange = z.infer<typeof LevelChange>;

export const VoteNickname = z.object({ id, nickname: z.string(), user: z.object({ id, name: z.string() }) });
export type VoteNickname = z.infer<typeof VoteNickname>;

export const NicknameAdd = z.object({ userId: id, nickname: z.string().min(1).max(200) }).strict();
export type NicknameAdd = z.infer<typeof NicknameAdd>;

export const NewNickname = z.object({ id, nickname: z.string() });
export type NewNickname = z.infer<typeof NewNickname>;
