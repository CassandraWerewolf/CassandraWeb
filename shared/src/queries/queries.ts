// The queries both apps use (Pinia Colada's defineQueryOptions): the key, the
// API call, and how long an answer stays fresh. A page uses one with
// useQuery(prefsQuery) or useQuery(() => notesQuery(gameId)). Each page step of
// phase 7 adds the queries its page needs here, and phase 8 the mobile app's,
// so both apps use the same ones.
import { defineQueryOptions } from '@pinia/colada';
import { me } from '../client/auth.ts';
import { discordOnline } from '../client/discord.ts';
import { chatPhases, chatRoomDetail, chatRooms } from '../client/chat.ts';
import { gameByThread, gameChatRooms, gameSeats, gameSummary, gameTally, gameTimezones, gameVotes, timezones } from '../client/game.ts';
import { activePeople, frontMarkers, frontPage, gameList, moderatedGames, myGames, searchGames, searchPlayers, signups } from '../client/games.ts';
import { orderForm, orderHistory } from '../client/orders.ts';
import { gameNotes } from '../client/notes.ts';
import { gameEdit } from '../client/moderation.ts';
import { orderLog, orderSetup } from '../client/orders.ts';
import { physicsMe, physicsOrderList } from '../client/physics.ts';
import { roleTypes } from '../client/seats.ts';
import {
  playedTogether,
  playedWith,
  playerByName,
  playerGamesModerated,
  playerGamesPlayed,
  playerProfile,
  playerSummary,
  ranks,
  wolfyAwards,
  wolvesOfTheWeek,
} from '../client/players.ts';
import { getPrefs } from '../client/prefs.ts';
import { getPushDevices, getPushKey, getPushSettings } from '../client/push.ts';
import { stat, stats } from '../client/stats.ts';
import type { GameListType } from '../api/games.ts';
import type { StatTop } from '../api/stats.ts';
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

/** The server's Web Push key (null: push is off on this server); it changes only with a new key pair. */
export const pushKeyQuery = defineQueryOptions({
  key: keys.push('key'),
  query: () => getPushKey(),
  staleTime: 60 * 60_000,
});

/** Your devices that get notifications (logged in only), each with its switches. */
export const pushDevicesQuery = defineQueryOptions({
  key: keys.push('devices'),
  query: () => getPushDevices(),
  staleTime: 60_000,
});

/** Your notification choices and muted games (logged in only). */
export const pushSettingsQuery = defineQueryOptions({
  key: keys.push('settings'),
  query: () => getPushSettings(),
  staleTime: 60_000,
});

/** The footer's Discord count (logged in only); the server reads Discord at most every 10 minutes. Its own key, so game changes don't refetch it. */
export const discordQuery = defineQueryOptions({
  key: keys.discord,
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

// The list pages (step 7.1). Lists that games change live under ['front'] or
// ['lists', …], so a live game event refreshes them (live.ts).

/** The front page's six panels (public; the same for everyone). */
export const frontQuery = defineQueryOptions({
  key: keys.front,
  query: () => frontPage(),
  staleTime: 60_000,
});

/** Your markers on the front page's games (logged in only): signed up, new chat, needs a replacement. */
export const frontMarkersQuery = defineQueryOptions({
  key: [...keys.front, 'markers'],
  query: () => frontMarkers(),
  staleTime: 60_000,
  refetchOnWindowFocus: true,
});

/**
 * One game list (/games?type=), newest first.
 * @param type - which games: all, won by evil, good, other, in progress, or missing role info
 */
export const gameListQuery = defineQueryOptions((type: GameListType) => ({
  key: keys.lists('games', type),
  query: () => gameList(type),
  staleTime: 5 * 60_000,
}));

/** The people holding a seat in, or moderating, a running game (public). */
export const activeQuery = defineQueryOptions({
  key: keys.lists('active'),
  query: () => activePeople(),
  staleTime: 5 * 60_000,
});

/** My Stuff: the games you moderate that haven't started (logged in only). */
export const myStuffQuery = defineQueryOptions({
  key: keys.lists('myStuff'),
  query: () => moderatedGames(),
  staleTime: 60_000,
});

/** Player and moderator ranks (public). */
export const ranksQuery = defineQueryOptions({
  key: keys.lists('ranks'),
  query: () => ranks(),
  staleTime: 10 * 60_000,
});

/** Every Wolfy award (logged in only). */
export const wolfysQuery = defineQueryOptions({
  key: keys.lists('wolfys'),
  query: () => wolfyAwards(),
  staleTime: 10 * 60_000,
});

/** Every Wolf of the Week, newest first (logged in only). */
export const wotwQuery = defineQueryOptions({
  key: keys.lists('wotw'),
  query: () => wolvesOfTheWeek(),
  staleTime: 10 * 60_000,
});

/** Fun Statistics: the game counts and the stats to choose from (logged in only). */
export const statsQuery = defineQueryOptions({
  key: keys.lists('stats'),
  query: () => stats(),
  staleTime: 5 * 60_000,
});

/**
 * One stat's rows, as the jobs service last worked them out (logged in only).
 * @param which - the stat's id, and how many rows: 10, 25, 50 or all
 */
export const statQuery = defineQueryOptions(({ id, top }: { id: number; top: StatTop }) => ({
  key: keys.lists('stat', id, top),
  query: () => stat(id, top),
  staleTime: 5 * 60_000,
}));

/** The time zone chart: the 25 zones and who is in each (logged in only). */
export const timezonesQuery = defineQueryOptions({
  key: keys.lists('timezones'),
  query: () => timezones(),
  staleTime: 10 * 60_000,
});

// The mobile app's screens (phase 8). The lists live under ['lists', …], so a
// live game, orders or rooms event refreshes them (live.ts); one room's data
// under ['chat', room], one game's order form under ['game', id].

/** The running games where you hold a living seat, for the My Games cards (logged in only). */
export const myGamesQuery = defineQueryOptions({
  key: keys.lists('myGames'),
  query: () => myGames(),
  staleTime: 60_000,
});

/** Every game in Sign-up (logged in only). */
export const signupsQuery = defineQueryOptions({
  key: keys.lists('signups'),
  query: () => signups(),
  staleTime: 5 * 60_000,
});

/** Your chat list: your rooms in running games, and every room of the running games you moderate (logged in only). */
export const chatRoomsQuery = defineQueryOptions({
  key: keys.lists('chatRooms'),
  query: () => chatRooms(),
  staleTime: 60_000,
});

/**
 * One chat room as you see it, with the members you're shown.
 * @param room - The room's id.
 */
export const chatRoomQuery = defineQueryOptions((room: number) => ({
  key: keys.chat(room, 'detail'),
  query: () => chatRoomDetail(room),
  staleTime: 60_000,
}));

/**
 * When each Day and Night of a room's game began, for the chat's phase labels.
 * @param room - The room's id.
 */
export const chatPhasesQuery = defineQueryOptions((room: number) => ({
  key: keys.chat(room, 'phases'),
  query: () => chatPhases(room),
  staleTime: 5 * 60_000,
}));

/**
 * Your order form in a game: actions, targets, rooms and today's orders.
 * @param gameId - The game's id.
 */
export const orderFormQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'orders'),
  query: () => orderForm(gameId),
  staleTime: 30_000,
}));

/**
 * Your physics order form in a game: where your seat stands, its exits and items, and its active orders.
 * @param gameId - The game's id.
 * @remarks A scheduled run sends no live event, so it refreshes when you come back to the tab and after each order.
 */
export const physicsMeQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'physics', 'me'),
  query: () => physicsMe(gameId),
  staleTime: 10_000,
}));

/**
 * Every move and item order of a game, with what came of them (the game's editors).
 * @param gameId - The game's id.
 */
export const physicsOrdersQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'physics', 'orders'),
  query: () => physicsOrderList(gameId),
  staleTime: 10_000,
}));

/**
 * Your seat's (and group's) past orders in a game, newest first.
 * @param gameId - The game's id.
 */
export const orderHistoryQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'orders', 'history'),
  query: () => orderHistory(gameId),
  staleTime: 30_000,
}));

// ---------------------------------------------------------------------------
// One game's page (step 7.2). Every part is keyed under ['game', id], so a live
// `game` event refreshes whatever of it is on screen.

/**
 * The game a BGG thread number belongs to (the address /game/N). The answer is the game's summary, but
 * only its id is read from this entry: which game a thread is never changes, so it is kept all visit.
 * The summary itself lives under its own key (`gameSummaryQuery`), filled from this answer (useThreadGame).
 * @param thread - The BGG thread number.
 */
export const threadGameQuery = defineQueryOptions((thread: number) => ({
  key: keys.thread(thread),
  query: () => gameByThread(thread),
  staleTime: Infinity,
}));

/**
 * A game page's summary: details, moderators, your flags.
 * @param gameId - The game's id.
 */
export const gameSummaryQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'summary'),
  query: () => gameSummary(gameId),
  staleTime: 60_000,
}));

/**
 * A game's player table and the other posters.
 * @param gameId - The game's id.
 */
export const gameSeatsQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'seats'),
  query: () => gameSeats(gameId),
  staleTime: 60_000,
}));

/**
 * A game's vote tally, every day.
 * @param args - The game's id, and `by`: votee (who was voted for) or voter.
 */
export const gameTallyQuery = defineQueryOptions(({ gameId, by }: { gameId: number; by: 'votee' | 'voter' }) => ({
  key: keys.game(gameId, 'tally', by),
  query: () => gameTally(gameId, by),
  staleTime: 60_000,
}));

/**
 * A game's vote log, every day.
 * @param gameId - The game's id.
 */
export const gameVotesQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'votes'),
  query: () => gameVotes(gameId),
  staleTime: 60_000,
}));

/**
 * The time zone chart of a game's people (players, replacements, moderators).
 * @param gameId - The game's id.
 */
export const gameTimezonesQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'timezones'),
  query: () => gameTimezones(gameId),
  staleTime: 10 * 60_000,
}));

/**
 * The game's chat rooms you may read (the chat archive).
 * @param gameId - The game's id.
 */
export const gameChatRoomsQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'chatRooms'),
  query: () => gameChatRooms(gameId),
  staleTime: 60_000,
}));

/**
 * The player a name belongs to (the address /player/:name finds the id once; names are matched as the database does, case aside).
 * @param name - The name in the address.
 */
export const playerByNameQuery = defineQueryOptions((name: string) => ({
  key: keys.playerName(name),
  query: () => playerByName(name),
  staleTime: Infinity,
}));

/**
 * A player's stats page: totals and ranks, the short game lists, awards.
 * @param playerId - The player's user id.
 */
export const playerSummaryQuery = defineQueryOptions((playerId: number) => ({
  key: keys.player(playerId, 'summary'),
  query: () => playerSummary(playerId),
  staleTime: 60_000,
}));

/**
 * Every game a player played, with the result counts.
 * @param playerId - The player's user id.
 */
export const playerGamesPlayedQuery = defineQueryOptions((playerId: number) => ({
  key: keys.player(playerId, 'played'),
  query: () => playerGamesPlayed(playerId),
  staleTime: 60_000,
}));

/**
 * Every game a player moderated.
 * @param playerId - The player's user id.
 */
export const playerGamesModeratedQuery = defineQueryOptions((playerId: number) => ({
  key: keys.player(playerId, 'moderated'),
  query: () => playerGamesModerated(playerId),
  staleTime: 60_000,
}));

/**
 * Everyone a player shared a Finished game with, most games first.
 * @param playerId - The player's user id.
 */
export const playedWithQuery = defineQueryOptions((playerId: number) => ({
  key: keys.player(playerId, 'with'),
  query: () => playedWith(playerId),
  staleTime: 10 * 60_000,
}));

/**
 * The Finished games two players shared.
 * @param playerId - The player whose page it is.
 * @param otherId - The other player.
 */
export const playedTogetherQuery = defineQueryOptions(({ playerId, otherId }: { playerId: number; otherId: number }) => ({
  key: keys.player(playerId, 'with', otherId),
  query: () => playedTogether(playerId, otherId),
  staleTime: 10 * 60_000,
}));

/**
 * A player's profile (yours carries your birthday and may be edited).
 * @param playerId - The player's user id.
 */
export const playerProfileQuery = defineQueryOptions((playerId: number) => ({
  key: keys.player(playerId, 'profile'),
  query: () => playerProfile(playerId),
  staleTime: 60_000,
}));

/**
 * Everything the moderator tools' forms show (settings, vote counter, moderators); the game's editors only.
 * @param gameId - The game's id.
 */
export const gameEditQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'edit'),
  query: () => gameEdit(gameId),
  staleTime: 60_000,
}));

/** The role types a seat can have (Villager, Wolf, Seer, …), for the seat editors. */
export const roleTypesQuery = defineQueryOptions({
  key: ['roleTypes'] as const,
  query: () => roleTypes(),
  staleTime: Infinity,
});

/**
 * Each seat's order setup (the Game Order Assistant); the game's editors only.
 * @param gameId - The game's id.
 */
export const orderSetupQuery = defineQueryOptions((gameId: number) => ({
  key: keys.game(gameId, 'orders', 'setup'),
  query: () => orderSetup(gameId),
  staleTime: 60_000,
}));

/**
 * A game's order log, one day or every day; the game's editors only.
 * @param args - The game's id, and the day (undefined: every day).
 */
export const orderLogQuery = defineQueryOptions(({ gameId, day }: { gameId: number; day?: number }) => ({
  key: keys.game(gameId, 'orders', 'log', day ?? 'all'),
  query: () => orderLog(gameId, day),
  staleTime: 30_000,
}));
