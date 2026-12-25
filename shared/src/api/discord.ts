// The footer's Discord badge (logged in, as the badge):
//   GET /api/discord   → DiscordAnswer
//
// online: how many of the Cassandra Discord server's members Discord shows as
// online (its public widget's count, read by our server at most every 10 minutes),
// or null when Discord hasn't said. Nothing else from Discord is passed on.
import { z } from 'zod';

/**
 * The answer of GET /api/discord: how many members of the Cassandra Discord server show as online.
 *
 * @remarks `online` is null when Discord hasn't said. The server reads Discord's public widget at most every 10 minutes.
 */
export const DiscordAnswer = z.object({ online: z.number().int().nonnegative().nullable() });
/** The footer Discord badge's count (GET /api/discord). */
export type DiscordAnswer = z.infer<typeof DiscordAnswer>;
