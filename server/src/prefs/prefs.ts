// Your saved choices and your notes on a game's seats, kept with your account
// (step 7.0, rebuild migration 38). Routes need a login (config login); the
// rules are in SQL: notes are kept by the game's current players, moderators
// and guests (perm_can_note), a note is only ever read back by its writer
// (notes_for_game reads p_user_id's notes only), and its seat must belong to
// the game.

import { Prefs, PREFS_MAX_BYTES, type GameNote, type NoteSaved, type PrefsAnswer, type PrefsSaved } from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { BadRequest } from '../api/shapes.ts';
import { callProc } from '../db/callProc.ts';
import { storedDateTime } from '../games/deadlines.ts';
import { PermissionDenied } from '../permissions.ts';

/** Database time as UTC ISO. */
function utc(value: string): string {
  return storedDateTime(value)?.toInstant().toString() ?? value;
}

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function userId(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in first.');
  return auth.user.id;
}

const PrefsRow = z.object({ prefs: z.string(), updated_at: z.string() });
const SavedRow = z.object({ updated_at: z.string() });
const NoteRow = z.object({ seat_id: z.number(), note: z.string(), updated_at: z.string() });
const NoteSavedRow = z.object({ saved: z.coerce.number() });

/** Your saved choices, cleaned with the current shape (a section that no longer fits is dropped). */
export async function getPrefs(auth: RequestAuth): Promise<PrefsAnswer> {
  const [raw] = await callProc(auth.account, 'prefs_get', [userId(auth)]);
  if (!raw) return { prefs: null, updatedAt: null };
  const row = PrefsRow.parse(raw);
  let stored: unknown;
  try {
    stored = JSON.parse(row.prefs);
  } catch {
    return { prefs: null, updatedAt: null };
  }
  return { prefs: cleanPrefs(stored), updatedAt: utc(row.updated_at) };
}

/**
 * The document with only what the shape knows; a section that doesn't fit is
 * dropped rather than refusing the rest.
 */
export function cleanPrefs(input: unknown): Prefs {
  const out: Prefs = { version: 1 };
  if (typeof input !== 'object' || input === null) return out;
  const src = input as Record<string, unknown>;
  for (const section of ['tables', 'frontPage', 'playerPage', 'footer'] as const) {
    const one = Prefs.shape[section].safeParse(src[section]);
    if (one.success && one.data !== undefined) (out as Record<string, unknown>)[section] = one.data;
  }
  return out;
}

/** Store the whole document; the last save wins. */
export async function savePrefs(auth: RequestAuth, prefs: Prefs): Promise<PrefsSaved> {
  const text = JSON.stringify(cleanPrefs(prefs));
  if (Buffer.byteLength(text) > PREFS_MAX_BYTES) throw new BadRequest('Your saved choices are over 64 KB.');
  const [raw] = await callProc(auth.account, 'prefs_set', [userId(auth), text]);
  return { updatedAt: utc(SavedRow.parse(raw).updated_at) };
}

/** Your notes in one game. */
export async function gameNotes(auth: RequestAuth, gameId: number): Promise<GameNote[]> {
  const rows = await callProc(auth.account, 'notes_for_game', [userId(auth), gameId]);
  return rows.map((raw) => {
    const r = NoteRow.parse(raw);
    return { seatId: r.seat_id, note: r.note, updatedAt: utc(r.updated_at) };
  });
}

/** Write, change or (blank text) remove your note on a seat of the game. */
export async function setNote(auth: RequestAuth, gameId: number, seatId: number, text: string): Promise<NoteSaved> {
  const [raw] = await callProc(auth.account, 'note_set', [userId(auth), gameId, seatId, text]);
  return { saved: NoteSavedRow.parse(raw).saved === 1 };
}
