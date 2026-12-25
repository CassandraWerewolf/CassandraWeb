// Players and their pages (src/api/players.ts has the list and the rules).
import { z } from 'zod';
import {
  type CommentInput,
  GameModerated,
  GamesPlayed,
  type ModeratorCommentInput,
  type PasswordChange,
  PlayedGame,
  PlayedWith,
  PlayerRef,
  PlayerSummary,
  Profile,
  type ProfileInput,
  Ranks,
  WolfyAward,
  type WotwInput,
  WotwWeek,
} from '../api/players.ts';
import { apiCall } from './http.ts';

const Ok = z.object({ ok: z.literal(true) });

/** The account behind a player page's address (/player/:name). */
export const playerByName = (name: string) => apiCall('GET', `players/by-name/${encodeURIComponent(name)}`, undefined, PlayerRef);

/** A player's stats page (GET /api/players/:id). */
export const playerSummary = (player: number) => apiCall('GET', `players/${player}`, undefined, PlayerSummary);

/** The games a player played, with result counts (GET /api/players/:id/games-played). */
export const playerGamesPlayed = (player: number) => apiCall('GET', `players/${player}/games-played`, undefined, GamesPlayed);

/** The games a player moderated (GET /api/players/:id/games-moderated). */
export const playerGamesModerated = (player: number) =>
  apiCall('GET', `players/${player}/games-moderated`, undefined, z.array(GameModerated));

/** The players a player shared Finished games with (GET /api/players/:id/played-with). */
export const playedWith = (player: number) => apiCall('GET', `players/${player}/played-with`, undefined, z.array(PlayedWith));

/** The Finished games two players shared. */
export const playedTogether = (player: number, other: number) =>
  apiCall('GET', `players/${player}/played-with?with=${other}`, undefined, z.array(PlayedGame));

/** A player's profile (GET /api/players/:id/profile). */
export const playerProfile = (player: number) => apiCall('GET', `players/${player}/profile`, undefined, Profile);

/** Saves your profile (PUT /api/me/profile); answers it as saved. */
export const saveProfile = (profile: ProfileInput) => apiCall('PUT', 'me/profile', profile, Profile);

/** Change your password; your other browsers are logged out. */
export const changePassword = (change: PasswordChange) => apiCall('PUT', 'me/password', change, Ok);

/** Your own comment on a game you played (seat: when you held two). */
export const saveGameComment = (game: number, input: CommentInput) =>
  apiCall('PUT', `games/${game}/comment`, input, z.object({ seatId: z.number() }));

/** Saves your comment on a game you moderated (PUT /api/games/:id/moderator-comment). */
export const saveModeratorComment = (game: number, input: ModeratorCommentInput) =>
  apiCall('PUT', `games/${game}/moderator-comment`, input, Ok);

/** The ranks by games played and moderated (GET /api/ranks; public). */
export const ranks = () => apiCall('GET', 'ranks', undefined, Ranks);

/** Every Wolfy Award (GET /api/wolfys). */
export const wolfyAwards = () => apiCall('GET', 'wolfys', undefined, z.array(WolfyAward));

/** Every Wolf of the Week (GET /api/wotw). */
export const wolvesOfTheWeek = () => apiCall('GET', 'wotw', undefined, z.array(WotwWeek));

/** Adds a Wolf of the Week (POST /api/wotw; levels 1-2); answers its id. */
export const addWolfOfTheWeek = (input: WotwInput) => apiCall('POST', 'wotw', input, z.object({ id: z.number() }));
