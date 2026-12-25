// The front page, game lists, sign-ups, my games, active players and search
// (src/api/games.ts has the list and the rules).
import { z } from 'zod';
import {
  ActivePeople,
  Front,
  FrontMarker,
  GameHit,
  GameListItem,
  type GameListType,
  ModeratedGame,
  MyGame,
  PlayerHit,
  Signup,
} from '../api/games.ts';
import { apiCall } from './http.ts';

/** The front page: counts and its six panels (the same for everyone). */
export const frontPage = () => apiCall('GET', 'front', undefined, Front);

/** Your markers on the front page's games (logged in). */
export const frontMarkers = () => apiCall('GET', 'front/markers', undefined, z.array(FrontMarker));

/** A game list by type (GET /api/games?type=). */
export const gameList = (type: GameListType) => apiCall('GET', `games?type=${type}`, undefined, z.array(GameListItem));

/** Every game in Sign-up (GET /api/signups). */
export const signups = () => apiCall('GET', 'signups', undefined, z.array(Signup));

/** The running games where you hold a living seat. */
export const myGames = () => apiCall('GET', 'games/mine', undefined, z.array(MyGame));

/** The games you moderate that haven't started. */
export const moderatedGames = () => apiCall('GET', 'me/games', undefined, z.array(ModeratedGame));

/** The players and moderators of running games (GET /api/active). */
export const activePeople = () => apiCall('GET', 'active', undefined, ActivePeople);

/** Player names starting with `text` (at most 20; 60 searches a minute). */
export const searchPlayers = (text: string) =>
  apiCall('GET', `search/players?q=${encodeURIComponent(text)}`, undefined, z.array(PlayerHit));

/** Games whose title holds `text`, or with that number (at most 20, newest first). */
export const searchGames = (text: string) =>
  apiCall('GET', `search/games?q=${encodeURIComponent(text)}`, undefined, z.array(GameHit));
