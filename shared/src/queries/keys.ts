// The names (query keys) of every piece of data the apps cache, fixed in step
// 7.0 so every page and the live stream agree. A key is a list; refreshing a
// key refreshes every key that starts with it, so all of a game's data
// (['game', 5, 'seats'], ['game', 5, 'tally'], …) refreshes from ['game', 5].
//
//   ['me']                         who is logged in
//   ['front']                      the front page lists (public)
//   ['game', id, part, …]          one game's data, by game id (never thread number)
//   ['player', id, part, …]        one player's pages, by user id
//   ['chat', room, part, …]        one chat room's data
//   ['prefs']                      your saved choices
//   ['notes', gameId]              your notes in one game
//   ['search', kind, text]         the menu's searches
//   ['lists', name, …]             other lists (games by type, active players, stats …)

export const keys = {
  me: ['me'] as const,
  front: ['front'] as const,
  game: (id: number, ...part: (string | number)[]) => ['game', id, ...part] as const,
  player: (id: number, ...part: (string | number)[]) => ['player', id, ...part] as const,
  chat: (room: number, ...part: (string | number)[]) => ['chat', room, ...part] as const,
  prefs: ['prefs'] as const,
  notes: (gameId: number) => ['notes', gameId] as const,
  search: (kind: 'players' | 'games', text: string) => ['search', kind, text] as const,
  lists: (name: string, ...part: (string | number)[]) => ['lists', name, ...part] as const,
};

/** The first part of a key: what kind of data it is. */
export type KeyKind = 'me' | 'front' | 'game' | 'player' | 'chat' | 'prefs' | 'notes' | 'search' | 'lists';
