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

/** The answer `{ok: true}`. */
const Ok = z.object({ ok: z.literal(true) });

/** A new game in Sign-up, moderated by you; its thread must exist on BGG. */
export const createGame = (game: GameCreate) => apiCall('POST', 'games', game, NewId);

/** A game on the calendar, before it has a sign-up thread. */
export const scheduleGame = (game: GameSchedule) => apiCall('POST', 'games/scheduled', game, NewId);

/** Everything the edit forms show (the game's editors). */
export const gameEdit = (game: number) => apiCall('GET', `games/${game}/edit`, undefined, GameEdit);

/** Changes a Scheduled game's title, start, description and length (PUT /api/games/:id/schedule). */
export const setSchedule = (game: number, schedule: GameSchedule) => apiCall('PUT', `games/${game}/schedule`, schedule, Ok);

/** A Scheduled game gets its thread and opens for sign-ups (its moderators). */
export const openSignup = (game: number, details: GameCreate) => apiCall('POST', `games/${game}/signup-open`, details, Ok);

/**
 * Cancels a game in Sign-up (POST /api/games/:id/cancel; moderators and level 1). `canceled` is false when it already was.
 */
export const cancelGame = (game: number) => apiCall('POST', `games/${game}/cancel`, {}, z.object({ canceled: z.boolean() }));

/**
 * Deletes a game that hasn't started (DELETE /api/games/:id; moderators and level 1). Answers how many game rows were deleted (with its sub-threads).
 */
export const deleteGame = (game: number) => apiCall('DELETE', `games/${game}`, undefined, z.object({ deleted: z.number() }));

/** Change only the fields given. */
export const setGameDetails = (game: number, details: GameDetails) => apiCall('PUT', `games/${game}/details`, details, Ok);

/** Changes a game's start, end and starts-when-full (PUT /api/games/:id/dates). */
export const setGameDates = (game: number, dates: GameDates) => apiCall('PUT', `games/${game}/dates`, dates, Ok);

/** Changes a game's dusk and dawn, or day and night lengths (PUT /api/games/:id/deadlines). */
export const setGameDeadlines = (game: number, deadlines: GameDeadlines) => apiCall('PUT', `games/${game}/deadlines`, deadlines, Ok);

/** Changes a game's status, phase and day (PUT /api/games/:id/status). */
export const setGameStatus = (game: number, status: GameStatusChange) => apiCall('PUT', `games/${game}/status`, status, Ok);

/** Level 1: an abandoned game In Progress becomes Finished. */
export const closeGame = (game: number) => apiCall('POST', `games/${game}/close`, {}, Ok);

/** Sets a game's winning side, or null for none (PUT /api/games/:id/winner). */
export const setGameWinner = (game: number, winner: 'Evil' | 'Good' | 'Other' | null) => apiCall('PUT', `games/${game}/winner`, { winner }, Ok);

/** Sets a game's moderators (PUT /api/games/:id/moderators). */
export const setGameModerators = (game: number, userIds: number[]) => apiCall('PUT', `games/${game}/moderators`, { userIds }, Ok);

/** Adds a sub-thread to a game by its BGG thread id (POST /api/games/:id/subthreads); answers the new game row's id. */
export const addSubthread = (game: number, threadId: number) => apiCall('POST', `games/${game}/subthreads`, { threadId }, NewId);

/** Removes a sub-thread from a game (DELETE /api/games/:id/subthreads/:sub). */
export const deleteSubthread = (game: number, sub: number) => apiCall('DELETE', `games/${game}/subthreads/${sub}`, undefined, Ok);

/** Changes a game's alias, missing-player and dawn chat reset settings (PUT /api/games/:id/settings). */
export const setGameSettings = (game: number, settings: GameSettings) => apiCall('PUT', `games/${game}/settings`, settings, Ok);

/** Changes Cassandra's vote counter for a game (PUT /api/games/:id/vote-counter; moderators). */
export const setVoteCounter = (game: number, counter: VoteCounter) => apiCall('PUT', `games/${game}/vote-counter`, counter, Ok);

/**
 * "Force vote tally post": Cassandra reads the game's thread within about a minute and posts the vote tally there
 * (POST /api/games/:id/vote-counter/recount; the game's moderators, In Progress, vote counter on, one a minute).
 */
export const recountVotes = (game: number) => apiCall('POST', `games/${game}/vote-counter/recount`, {}, Ok);
