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

export const playerSummary = (player: number) => apiCall('GET', `players/${player}`, undefined, PlayerSummary);

export const playerGamesPlayed = (player: number) => apiCall('GET', `players/${player}/games-played`, undefined, GamesPlayed);

export const playerGamesModerated = (player: number) =>
  apiCall('GET', `players/${player}/games-moderated`, undefined, z.array(GameModerated));

export const playedWith = (player: number) => apiCall('GET', `players/${player}/played-with`, undefined, z.array(PlayedWith));

/** The Finished games two players shared. */
export const playedTogether = (player: number, other: number) =>
  apiCall('GET', `players/${player}/played-with?with=${other}`, undefined, z.array(PlayedGame));

export const playerProfile = (player: number) => apiCall('GET', `players/${player}/profile`, undefined, Profile);

export const saveProfile = (profile: ProfileInput) => apiCall('PUT', 'me/profile', profile, Profile);

/** Change your password; your other browsers are logged out. */
export const changePassword = (change: PasswordChange) => apiCall('PUT', 'me/password', change, Ok);

/** Your own comment on a game you played (seat: when you held two). */
export const saveGameComment = (game: number, input: CommentInput) =>
  apiCall('PUT', `games/${game}/comment`, input, z.object({ seatId: z.number() }));

export const saveModeratorComment = (game: number, input: ModeratorCommentInput) =>
  apiCall('PUT', `games/${game}/moderator-comment`, input, Ok);

export const ranks = () => apiCall('GET', 'ranks', undefined, Ranks);

export const wolfyAwards = () => apiCall('GET', 'wolfys', undefined, z.array(WolfyAward));

export const wolvesOfTheWeek = () => apiCall('GET', 'wotw', undefined, z.array(WotwWeek));

export const addWolfOfTheWeek = (input: WotwInput) => apiCall('POST', 'wotw', input, z.object({ id: z.number() }));
