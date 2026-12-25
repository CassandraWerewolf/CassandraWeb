// The footer's Discord badge (src/api/discord.ts has the rules).
import { DiscordAnswer } from '../api/discord.ts';
import { apiCall } from './http.ts';

/** How many members of the Cassandra Discord server are online (null: unknown). */
export const discordOnline = () => apiCall('GET', 'discord', undefined, DiscordAnswer);
