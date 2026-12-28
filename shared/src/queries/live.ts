// What each live event refreshes (one table for both apps). The stream says
// what changed (ids only); the app refreshes the queries that show it, and
// only those on screen fetch again.
import type { EntryKey } from '@pinia/colada';
import type { LiveEventData, LiveEventName } from '../api/live.ts';
import { keys, type KeyKind } from './keys.ts';

/** Which cached queries to refresh: those whose key starts with `key`, or all but some kinds. */
export type Refresh = { key: EntryKey } | { allBut: KeyKind[] };

/**
 * The refreshes a live event calls for.
 *
 * @param name - The event's name.
 * @param data - The event's data.
 * @returns The queries to refresh; none for events the screens handle themselves (chat lines, typing, read pointers).
 */
export function refreshesFor<K extends LiveEventName>(name: K, data: LiveEventData<K>): Refresh[] {
  switch (name) {
    case 'game':
    case 'orders':
    case 'rooms': {
      const gameId = (data as { gameId: number | null }).gameId;
      // A game's change can show on the front page and in the lists too.
      return gameId === null ? [] : [{ key: keys.game(gameId) }, { key: keys.front }, { key: ['lists'] }];
    }
    case 'reset':
      return [{ allBut: ['me'] }];
    case 'login':
      return [{ key: keys.me }];
    default:
      return [];
  }
}

/**
 * The BroadcastChannel on which each app tells the others open in this browser
 * (tabs, and the main site in the mobile app's frame) that you logged in or out,
 * so they ask who you are again at once. Both apps share one login (one site, one
 * cookie), so both post and listen here.
 */
export const LOGIN_TAB_CHANNEL = 'cassandra.login';
