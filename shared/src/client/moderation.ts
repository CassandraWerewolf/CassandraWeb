// Moderator tools, part one (src/api/moderation.ts has the list and the rules).
import { z } from 'zod';
import {
  type GameCreate,
  type GameDates,
  type GameDeadlines,
  type GameDetails,
  GameEdit,
  type GameSchedule,
  type GameSettings,
  type GameStatusChange,
  NewId,
  type VoteCounter,
} from '../api/moderation.ts';
import { apiCall } from './http.ts';

const Ok = z.object({ ok: z.literal(true) });

/** A new game in Sign-up, moderated by you; its thread must exist on BGG. */
export const createGame = (game: GameCreate) => apiCall('POST', 'games', game, NewId);

/** A game on the calendar, before it has a sign-up thread. */
export const scheduleGame = (game: GameSchedule) => apiCall('POST', 'games/scheduled', game, NewId);

/** Everything the edit forms show (the game's editors). */
export const gameEdit = (game: number) => apiCall('GET', `games/${game}/edit`, undefined, GameEdit);

export const setSchedule = (game: number, schedule: GameSchedule) => apiCall('PUT', `games/${game}/schedule`, schedule, Ok);

/** A Scheduled game gets its thread and opens for sign-ups (its moderators). */
export const openSignup = (game: number, details: GameCreate) => apiCall('POST', `games/${game}/signup-open`, details, Ok);

export const cancelGame = (game: number) => apiCall('POST', `games/${game}/cancel`, {}, z.object({ canceled: z.boolean() }));

export const deleteGame = (game: number) => apiCall('DELETE', `games/${game}`, undefined, z.object({ deleted: z.number() }));

/** Change only the fields given. */
export const setGameDetails = (game: number, details: GameDetails) => apiCall('PUT', `games/${game}/details`, details, Ok);

export const setGameDates = (game: number, dates: GameDates) => apiCall('PUT', `games/${game}/dates`, dates, Ok);

export const setGameDeadlines = (game: number, deadlines: GameDeadlines) => apiCall('PUT', `games/${game}/deadlines`, deadlines, Ok);

export const setGameStatus = (game: number, status: GameStatusChange) => apiCall('PUT', `games/${game}/status`, status, Ok);

/** Level 1: an abandoned game In Progress becomes Finished. */
export const closeGame = (game: number) => apiCall('POST', `games/${game}/close`, {}, Ok);

export const setGameWinner = (game: number, winner: 'Evil' | 'Good' | 'Other' | null) => apiCall('PUT', `games/${game}/winner`, { winner }, Ok);

export const setGameModerators = (game: number, userIds: number[]) => apiCall('PUT', `games/${game}/moderators`, { userIds }, Ok);

export const addSubthread = (game: number, threadId: number) => apiCall('POST', `games/${game}/subthreads`, { threadId }, NewId);

export const deleteSubthread = (game: number, sub: number) => apiCall('DELETE', `games/${game}/subthreads/${sub}`, undefined, Ok);

export const setGameSettings = (game: number, settings: GameSettings) => apiCall('PUT', `games/${game}/settings`, settings, Ok);

export const setVoteCounter = (game: number, counter: VoteCounter) => apiCall('PUT', `games/${game}/vote-counter`, counter, Ok);
