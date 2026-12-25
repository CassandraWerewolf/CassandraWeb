// The queries both apps use (Pinia Colada's defineQueryOptions): the key, the
// API call, and how long an answer stays fresh. A page uses one with
// useQuery(prefsQuery) or useQuery(() => notesQuery(gameId)). Each page step of
// phase 7 adds the queries its page needs here, so mobile (phase 8) uses the
// same ones.
import { defineQueryOptions } from '@pinia/colada';
import { me } from '../client/auth.ts';
import { discordOnline } from '../client/discord.ts';
import { searchGames, searchPlayers } from '../client/games.ts';
import { gameNotes } from '../client/notes.ts';
import { getPrefs } from '../client/prefs.ts';
import { keys } from './keys.ts';

/** Searches need at least this many letters; shorter ones aren't sent. */
export const SEARCH_MIN_CHARS = 2;

/** Who is logged in: loaded once per visit, again when you come back to the tab. */
export const meQuery = defineQueryOptions({
  key: keys.me,
  query: () => me(),
  staleTime: 5 * 60_000,
  refetchOnWindowFocus: true,
});

/** Your saved choices (logged in only): again when you come back to the tab, so another browser's changes show. */
export const prefsQuery = defineQueryOptions({
  key: keys.prefs,
  query: () => getPrefs(),
  staleTime: 60_000,
  refetchOnWindowFocus: true,
});

/** The footer's Discord count (logged in only); the server reads Discord at most every 10 minutes. */
export const discordQuery = defineQueryOptions({
  key: keys.lists('discord'),
  query: () => discordOnline(),
  staleTime: 10 * 60_000,
});

/**
 * Your notes in one game (logged in only).
 * @param gameId - The game's id.
 */
export const notesQuery = defineQueryOptions((gameId: number) => ({
  key: keys.notes(gameId),
  query: () => gameNotes(gameId),
  staleTime: 5 * 60_000,
}));

/**
 * Player names starting with the text (the menu; at most 20). Not sent below {@link SEARCH_MIN_CHARS} characters.
 * @param text - The start of a name.
 */
export const playerSearchQuery = defineQueryOptions((text: string) => ({
  key: keys.search('players', text),
  query: () => searchPlayers(text),
  enabled: text.length >= SEARCH_MIN_CHARS,
  staleTime: 60_000,
}));

/**
 * Games by title or number (the menu; at most 20, newest first). Sent from one character, spaces around it ignored.
 * @param text - Text in the title, or the game's number.
 */
export const gameSearchQuery = defineQueryOptions((text: string) => ({
  key: keys.search('games', text.trim()),
  query: () => searchGames(text.trim()),
  enabled: text.trim().length >= 1,
  staleTime: 60_000,
}));
