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

/** An account level: 0 Blocked, 1 Admin, 2 Staff, 3 Player. A lower number is more trusted, except 0. */
export const Level = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
/** An account level: 0 Blocked, 1 Admin, 2 Staff, 3 Player. */
export type Level = z.infer<typeof Level>;

/** Each level's name for people: Blocked, Admin, Staff, Player. */
export const LEVEL_NAMES: Record<Level, string> = { 0: 'Blocked', 1: 'Admin', 2: 'Staff', 3: 'Player' };

/** A game on the admin games list (GET /api/admin/games). */
export const AdminGame = z.object({
  id,
  number: z.number().int().nullable(),
  title: z.string(),
  status: GameStatus,
  threadId: z.number().int().nullable(),
  /** The game's start date (UTC, ISO 8601), or null. */
  start: z.string().nullable(),
  /** The game's end date (UTC, ISO 8601), or null. */
  end: z.string().nullable(),
});
/** A game on the admin games list. */
export type AdminGame = z.infer<typeof AdminGame>;

/** all: every account by name; privileged: Admin and Staff by level; or one level. */
export const AdminUsersFilter = z.enum(['all', 'privileged', 'admin', 'staff', 'blocked']);
/** Which accounts the admin user list shows. */
export type AdminUsersFilter = z.infer<typeof AdminUsersFilter>;

/** The query of GET /api/admin/users: which accounts to list (default all). */
export const AdminUsersQuery = z.object({ level: AdminUsersFilter.default('all') }).strict();
/** The admin user list's filter. */
export type AdminUsersQuery = z.infer<typeof AdminUsersQuery>;

/** An account on the admin user list: id, name and level. */
export const AdminUser = z.object({ id, name: z.string(), level: Level });
/** An account on the admin user list. */
export type AdminUser = z.infer<typeof AdminUser>;

/** The body of PUT /api/admin/users/:id/level: the new level. Nobody may change their own level. */
export const LevelSet = z.object({ level: Level }).strict();
/** A new level for an account. */
export type LevelSet = z.infer<typeof LevelSet>;

/** changed is false when the account had that level already (nothing recorded). */
export const LevelChanged = z.object({ from: Level, to: Level, changed: z.boolean() });
/** The answer of PUT /api/admin/users/:id/level: the old and new level. */
export type LevelChanged = z.infer<typeof LevelChanged>;

/**
 * The query of GET /api/admin/level-changes: one user's changes (or everyone's) and how many, newest first (1-500, default 100).
 */
export const LevelChangesQuery = z
  .object({
    user: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().min(1).max(500).default(100),
  })
  .strict();
/** The level-change history query. */
export type LevelChangesQuery = z.infer<typeof LevelChangesQuery>;

/** One recorded level change: whose, by whom, from and to which level, and when. */
export const LevelChange = z.object({
  id,
  user: z.object({ id, name: z.string() }),
  changedBy: z.object({ id, name: z.string() }),
  from: Level,
  to: Level,
  /** When the change was made (UTC, ISO 8601). */
  at: z.string(),
});
/** One recorded level change. */
export type LevelChange = z.infer<typeof LevelChange>;

/** A vote nickname: another name the vote scanner reads as this player (stored lower case). */
export const VoteNickname = z.object({ id, nickname: z.string(), user: z.object({ id, name: z.string() }) });
/** A vote nickname and the player it stands for. */
export type VoteNickname = z.infer<typeof VoteNickname>;

/** The body of POST /api/admin/vote-nicknames: the player and the nickname to add. */
export const NicknameAdd = z.object({ userId: id, nickname: z.string().min(1).max(200) }).strict();
/** A vote nickname to add. */
export type NicknameAdd = z.infer<typeof NicknameAdd>;

/** The answer of POST /api/admin/vote-nicknames: the new nickname's id and its stored (lower case) text. */
export const NewNickname = z.object({ id, nickname: z.string() });
/** A vote nickname just added. */
export type NewNickname = z.infer<typeof NewNickname>;
