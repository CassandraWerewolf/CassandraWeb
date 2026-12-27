// Your own things (step 5.1; shapes: cassy-shared/api me.ts):
//   POST /api/me/avatar/refresh   bring your avatar in line with BGG
//
// At most one refresh a minute per player, so the button can't be used to
// flood BGG (as werewolf/players/edit_profile.php; like the old site's stamp
// file, the count is kept by each API copy). The messages are the old page's.

import type { FastifyInstance } from 'fastify';
import { AvatarRefreshAnswer } from 'cassy-shared/api';
import { avatarUrl } from '../../avatars/names.ts';
import { avatarBggDeleted, avatarStore, refreshAvatar, type RefreshResult } from '../../avatars/refresh.ts';
import { apiError } from '../errors.ts';
import type { RequestAuth } from '../session.ts';
import { answer } from '../shapes.ts';

/** A refresh's outcome and the avatar file you have afterwards. */
export type AvatarRefresher = (auth: RequestAuth) => Promise<{ result: RefreshResult; file: string | null }>;

/** What the real avatar refresh needs: the avatars folder and BGG's XML API token (null: refreshes report an error). */
export interface AvatarSettings {
  dir: string;
  bggToken: string | null;
}

/** The real refresh: BGG through src/avatars, stored with your own account. */
export function realAvatarRefresher(settings: AvatarSettings): AvatarRefresher {
  return async (auth) => {
    const user = auth.user!;
    const current = user.avatar ?? null;
    const save = avatarStore(auth.account, user.id);
    let stored = current;
    const result = await refreshAvatar(user.id, user.name, current, {
      dir: settings.dir,
      bggToken: settings.bggToken,
      store: async (file) => {
        const ok = await save(file);
        if (ok) stored = file;
        return ok;
      },
      markDeleted: avatarBggDeleted(auth.account, user.id),
    });
    return { result, file: stored };
  };
}

const MESSAGES: Record<Exclude<RefreshResult, 'error'>, string> = {
  updated: 'Your avatar was updated from BGG.',
  unchanged: 'Your avatar already matches BGG.',
  none: "You don't have an avatar on BGG, so none is shown here.",
  deleted: "BGG has no account with your name any more, so your avatar can't be refreshed. The last one stays.",
};

/** The least time between two avatar refreshes by one player, in ms. */
export const REFRESH_EVERY_MS = 60_000;

/**
 * Registers POST /api/me/avatar/refresh, at most once a minute per player.
 * @param api - The Fastify app; routes are registered under /api.
 * @param refresher - Does the refresh (tests pass a stand-in).
 */
export function meRoutes(api: FastifyInstance, refresher: AvatarRefresher): void {
  const lastRefresh = new Map<number, number>();

  // Fetches your BGG avatar again now (at most once a minute).
  api.post('/me/avatar/refresh', { config: { login: true } }, async (req, reply) => {
    const user = req.auth.user!;
    const now = Date.now();
    const wait = (lastRefresh.get(user.id) ?? 0) + REFRESH_EVERY_MS - now;
    if (wait > 0) {
      void reply.header('Retry-After', String(Math.ceil(wait / 1000)));
      return reply.code(429).send(apiError('wait', 'Please wait a minute before refreshing again.'));
    }
    lastRefresh.set(user.id, now);
    if (lastRefresh.size > 10_000) {
      for (const [id, at] of lastRefresh) if (at + REFRESH_EVERY_MS < now) lastRefresh.delete(id);
    }

    const { result, file } = await refresher(req.auth);
    if (result === 'error') {
      return reply.code(502).send(apiError('bgg_error', "BGG couldn't be reached just now. Please try again later."));
    }
    return answer(AvatarRefreshAnswer, { status: result, avatar: avatarUrl(file), message: MESSAGES[result] });
  });
}
