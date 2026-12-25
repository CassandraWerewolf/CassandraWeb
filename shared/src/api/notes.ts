// Your private notes on a game's seats (step 7.0, rebuild migration 38).
//
//   GET /api/games/:id/notes          → GameNote[]   your notes in this game
//   PUT /api/games/:id/notes/:seat    NoteSet → NoteSaved   blank text removes it
//
// Logged in only. A note is read only by its writer: never by the game's
// moderators, staff or admins. Plain text (shown as text, never HTML), at most
// 1,000 characters. It sits on the seat, so it stays when someone replaces in.
// Errors: 404 game_not_found, 404 seat_not_found (not one of this game's seats),
// 400 note_too_long.
import { z } from 'zod';

export const NOTE_MAX_CHARS = 1000;

export const GameNote = z.object({ seatId: z.number().int().positive(), note: z.string(), updatedAt: z.string() });
export type GameNote = z.infer<typeof GameNote>;

export const NoteSet = z.object({ text: z.string().max(NOTE_MAX_CHARS * 2) }).strict();
export type NoteSet = z.infer<typeof NoteSet>;

export const NoteSaved = z.object({ saved: z.boolean() });
export type NoteSaved = z.infer<typeof NoteSaved>;
