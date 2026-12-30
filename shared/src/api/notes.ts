// Your private notes on a game's seats (step 7.0, rebuild migration 38).
//
//   GET /api/games/:id/notes          → GameNote[]   your notes in this game
//   PUT /api/games/:id/notes/:seat    NoteSet → NoteSaved   blank text removes it
//
// Logged in only. Kept by the game's current players, its moderators and its
// guests (perm_can_note; GameSummary's you.canNote). A note is read only by its
// writer: never by anyone else, other moderators, staff or admins included.
// Plain text (shown as text, never HTML), at most 1,000 characters. It sits on
// the seat, so it stays when someone replaces in.
// Errors: 404 game_not_found, 404 seat_not_found (not one of this game's seats),
// 403 cant_note (not one of its players, moderators or guests now),
// 409 not_in_progress (writing outside In Progress), 400 note_too_long.
import { z } from 'zod';

/** The longest note, in characters. Longer notes are refused with 400 note_too_long. */
export const NOTE_MAX_CHARS = 1000;

/** One of your private notes in a game, as GET /api/games/:id/notes lists them. */
export const GameNote = z.object({ seatId: z.number().int().positive(), note: z.string(), updatedAt: z.string() });
/** A private note on one seat, read only by its writer. */
export type GameNote = z.infer<typeof GameNote>;

/**
 * The body of PUT /api/games/:id/notes/:seat: the note's new text; blank text removes the note.
 *
 * @remarks The shape allows twice {@link NOTE_MAX_CHARS} so the server can count characters itself and answer note_too_long.
 */
export const NoteSet = z.object({ text: z.string().max(NOTE_MAX_CHARS * 2) }).strict();
/** A note to save on a seat (blank: remove it). */
export type NoteSet = z.infer<typeof NoteSet>;

/**
 * The answer of PUT /api/games/:id/notes/:seat: saved is false when a blank text removed the note (or there was none).
 */
export const NoteSaved = z.object({ saved: z.boolean() });
/** Whether a note was saved. */
export type NoteSaved = z.infer<typeof NoteSaved>;
