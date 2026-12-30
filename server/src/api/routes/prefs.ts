// Your saved choices and notes on a game's seats (step 7.0; shapes and the
// list: cassy-shared/api prefs.ts, notes.ts). Logged in only; notes are kept
// by the game's current players, moderators and guests, and a note is only
// ever read back by its writer (the rules are in SQL: perm_can_note,
// notes_for_game).

import type { FastifyInstance } from 'fastify';
import { GameNote, NoteSaved, NoteSet, Prefs, PrefsAnswer, PrefsSaved, PREFS_MAX_BYTES } from 'cassy-shared/api';
import { z } from 'zod';
import { gameNotes, getPrefs, savePrefs, setNote } from '../../prefs/prefs.ts';
import { answer, body, idParam } from '../shapes.ts';

const players = { config: { login: true } } as const;

/**
 * Registers GET and PUT /api/me/prefs and the game notes endpoints. Logged in only.
 * @param api - The Fastify app; routes are registered under /api.
 */
export function prefsRoutes(api: FastifyInstance): void {
  api.get('/me/prefs', players, async (req) => answer(PrefsAnswer, await getPrefs(req.auth)));

  api.put('/me/prefs', { ...players, bodyLimit: PREFS_MAX_BYTES * 2 }, async (req) => {
    const b = body(req, Prefs, 'Send your saved choices as a version 1 document.');
    return answer(PrefsSaved, await savePrefs(req.auth, b));
  });

  api.get('/games/:id/notes', players, async (req) => answer(z.array(GameNote), await gameNotes(req.auth, idParam(req, 'id'))));

  api.put('/games/:id/notes/:seat', players, async (req) => {
    const b = body(req, NoteSet, 'Send text: your note (blank removes it).');
    return answer(NoteSaved, await setNote(req.auth, idParam(req, 'id'), idParam(req, 'seat'), b.text));
  });
}
