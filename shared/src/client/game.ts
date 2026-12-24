// One game's page (src/api/game.ts has the list and the rules).
import { z } from 'zod';
import {
  GameChatRoom,
  GamePosts,
  type GamePostsQuery,
  GameSeats,
  GameSummary,
  GameVotes,
  ThreadGame,
  TimezoneChart,
} from '../api/game.ts';
import { apiCall } from './http.ts';

/** The game a BGG thread number belongs to (the web address /game/N). */
export const gameByThread = (thread: number) => apiCall('GET', `threads/${thread}`, undefined, ThreadGame);

export const gameSummary = (game: number) => apiCall('GET', `games/${game}`, undefined, GameSummary);

export const gameSeats = (game: number) => apiCall('GET', `games/${game}/seats`, undefined, GameSeats);

export const gameVotes = (game: number) => apiCall('GET', `games/${game}/votes`, undefined, GameVotes);

/** A page of the game's posts: everyone's, players' only, or one person's (by id). */
export function gamePosts(game: number, q: GamePostsQuery = {}) {
  const params = new URLSearchParams();
  if (q.who !== undefined) params.set('who', String(q.who));
  if (q.after !== undefined) params.set('after', String(q.after));
  if (q.limit !== undefined) params.set('limit', String(q.limit));
  const qs = params.toString();
  return apiCall('GET', `games/${game}/posts${qs ? `?${qs}` : ''}`, undefined, GamePosts);
}

export const gameTimezones = (game: number) => apiCall('GET', `games/${game}/timezones`, undefined, TimezoneChart);

export const timezones = () => apiCall('GET', 'timezones', undefined, TimezoneChart);

/** The game's chat rooms you may read (the chat archive, once Finished). */
export const gameChatRooms = (game: number) => apiCall('GET', `games/${game}/chat/rooms`, undefined, z.array(GameChatRoom));
