// Your private notes on a game's seats (src/api/notes.ts has the rules).
import { z } from 'zod';
import { GameNote, NoteSaved } from '../api/notes.ts';
import { apiCall } from './http.ts';

/** Your notes in one game (nobody else's). */
export const gameNotes = (gameId: number) => apiCall('GET', `games/${gameId}/notes`, undefined, z.array(GameNote));

/** Write or change your note on a seat; blank text removes it. */
export const setNote = (gameId: number, seatId: number, text: string) =>
  apiCall('PUT', `games/${gameId}/notes/${seatId}`, { text }, NoteSaved);
