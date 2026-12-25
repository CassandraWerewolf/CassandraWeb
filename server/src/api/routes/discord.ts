// The footer's Discord badge (shapes: cassy-shared/api discord.ts):
//   GET /api/discord   how many members of the Cassandra Discord server are online
//
// Logged in, as the badge. The count comes from src/discord/online.ts (Discord's
// public widget, read at most every 10 minutes per API copy), so a request here
// never waits on Discord more than once in that time.

import type { FastifyInstance } from 'fastify';
import { DiscordAnswer } from 'cassy-shared/api';
import type { DiscordOnline } from '../../discord/online.ts';
import { answer } from '../shapes.ts';

/**
 * Registers GET /api/discord, the footer badge's online count. Logged in only.
 * @param api - The Fastify app; routes are registered under /api.
 * @param online - Reads the count (cached; Discord is asked at most every 10 minutes).
 */
export function discordRoutes(api: FastifyInstance, online: DiscordOnline): void {
  // The footer badge's count of Cassandra Discord members online (cached; null when unknown).
  api.get('/discord', { config: { login: true } }, async () => answer(DiscordAnswer, { online: await online() }));
}
