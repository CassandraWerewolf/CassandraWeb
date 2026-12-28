// Admin pages (step 5.6; shapes and the list: cassy-shared/api admin.ts).
// Level 1 only. The game list and account lists replace game_ids.php,
// user_ids.php and privileged_users.php; changing a level and the vote
// nicknames are new (they were hand edits in SQL and bin/short.txt).

import type { FastifyInstance } from 'fastify';
import {
  AdminGame,
  AdminUser,
  AdminUsersQuery,
  LevelChange,
  LevelChanged,
  LevelChangesQuery,
  LevelSet,
  NewNickname,
  NicknameAdd,
  VoteNickname,
} from 'cassy-shared/api';
import { z } from 'zod';
import {
  addVoteNickname,
  adminGames,
  adminUsers,
  deleteVoteNickname,
  levelChanges,
  setUserLevel,
  voteNicknames,
} from '../../admin/pages.ts';
import { answer, body, idParam, query } from '../shapes.ts';

const admins = { config: { maxLevel: 1, refusals: { not_allowed: 403 } } } as const;
const Ok = z.object({ ok: z.literal(true) });

/**
 * Registers the admin endpoints (GET /api/admin/games, users, level-changes, vote-nicknames; PUT a user's level; add and delete nicknames). Level 1 only.
 * @param api - The Fastify app; routes are registered under /api.
 */
export function adminRoutes(api: FastifyInstance): void {
  api.get('/admin/games', admins, async (req) => answer(z.array(AdminGame), await adminGames(req.auth)));

  api.get('/admin/users', admins, async (req) => {
    const q = query(req, AdminUsersQuery, 'level is all, privileged, admin, staff or blocked.');
    return answer(z.array(AdminUser), await adminUsers(req.auth, q.level));
  });

  api.put('/admin/users/:id/level', admins, async (req) => {
    const b = body(req, LevelSet, 'Send level: 0 (Blocked), 1 (Admin), 2 (Staff) or 3 (Player).');
    return answer(LevelChanged, await setUserLevel(req.auth, idParam(req, 'id'), b.level));
  });

  api.get('/admin/level-changes', admins, async (req) => {
    const q = query(req, LevelChangesQuery, 'user is an account id and limit 1 to 500.');
    return answer(z.array(LevelChange), await levelChanges(req.auth, q.user, q.limit));
  });

  api.get('/admin/vote-nicknames', admins, async (req) => answer(z.array(VoteNickname), await voteNicknames(req.auth)));

  api.post('/admin/vote-nicknames', admins, async (req) => {
    const b = body(req, NicknameAdd, 'Send userId and nickname (1 to 50 characters).');
    return answer(NewNickname, await addVoteNickname(req.auth, b.userId, b.nickname));
  });

  api.delete('/admin/vote-nicknames/:id', admins, async (req) =>
    answer(Ok, await deleteVoteNickname(req.auth, idParam(req, 'id'))),
  );
}
