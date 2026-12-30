// What each BGG outbox row (Bgg_actions) says, written when it is sent from
// the game as it is then (procedure bgg_action_claim). The old site's words
// (werewolf/php/bgg.php edit_playerlist_post and notify_moderator,
// werewolf/php/game_cancel.php, werewolf/vote_tally.php, werewolf/replace.php,
// werewolf/signup.php), with Todd's fixes (2026-12-24):
//   - "Cassy counts it" says "Cassandra"; links use https
//   - a player stepping in: the subject was "Player no longer needs to be
//     replaced" (copied from another mail); now "Player has been replaced"
//   - "has removed the requested to be replaced" → "has withdrawn the request
//     to be replaced"
//   - the first player-list post is the list itself (it said "This post is
//     where the player list will be updated..." until the first join)
//   - the password GeekMail is signed "Cassandra" (was "Melsana, Pilotbob")
//     and links to the new change-password page
// The names are the players' account names, as the old site posted them,
// except in a game that shows aliases (Todd, 2026-12-24): the replacement
// replies and GeekMails name the seat by its alias, so a public thread never
// ties an alias to an account; a hand-over then says "A new player has
// replaced <alias>" (both holders share the alias).
// The *_text kinds and thread_create (rebuild migration 40, for automod)
// carry their text, written when they were asked for (bgg_action_add_text):
// it is sent as stored.

import { VOTE_RULES_TEXT } from './voteRulesText.ts';

/** The site's address, used in links inside BGG posts and GeekMails. */
export const SITE = 'https://cassandrawerewolf.com';

/** A claimed outbox row (bgg_action_claim's columns). */
export interface ClaimedAction {
  id: number;
  kind: string;
  game_id: number | null;
  seat_id: number | null;
  user_id: number | null;
  attempts: number;
  title: string | null;
  status: string | null;
  thread_id: number | null;
  player_list_id: number | null;
  auto_vt: string | null;
  allow_nightfall: string | null;
  allow_nolynch: string | null;
  user_name: string | null;
  replaced_name: string | null;
  /** The seat's alias when the game shows aliases (bgg_action_claim), else null. */
  seat_alias: string | null;
  moderators: string[];
  players: string[];
  first_article: number | null;
  list_post_unknown: boolean;
  /** The stored text (Bgg_action_texts) of the *_text kinds and thread_create; else null. */
  subject: string | null;
  body: string | null;
}

/**
 * One thing to do on BGG for an outbox row: a thread reply, a post edit, a GeekMail, a new thread,
 * nothing (skip, marked done) or not yet (hold, tried again later).
 */
export type BggWrite =
  | { type: 'reply'; threadId: number; body: string }
  | { type: 'edit'; articleId: number; threadId: number; body: string }
  /** saveCopy: keep a copy in Cassandra's BGG Sent folder (only the stale-game job's mails; Todd, 2026-12-30). */
  | { type: 'mail'; to: string[]; subject: string; body: string; saveCopy?: true }
  /** A new thread for the game (thread_create). */
  | { type: 'create'; subject: string; body: string }
  /** Nothing to send after all; marked done with the reason. */
  | { type: 'skip'; reason: string }
  /** Not now: try again later (never given up for it). */
  | { type: 'hold'; reason: string; minutes: number };

/**
 * The sign-up post's text (edit_playerlist_post).
 *
 * @param threadId - the game's BGG thread, for the sign-up link
 * @param players - the players' names in sign-up order
 * @returns the post body in BGG markup
 */
export function playerListText(threadId: number, players: readonly string[]): string {
  return (
    'Player List According to Cassandra:\n' +
    players.map((p) => `${p}\n`).join('') +
    `\n${players.length} players are signed up.\n` +
    '\n To sign up for this game go to \n' +
    `${SITE}/game/${threadId}\n`
  );
}

/** What the player-list post is edited to say when the game is canceled. */
export const CANCELED_TEXT = 'This game has been canceled. Sign-ups are closed.\n';

/**
 * The vote counter's rules post (vote_tally.php action=on).
 *
 * @param threadId - the game's BGG thread
 * @param autoVt - the tiebreak method: `lhv` (longest held vote) or another value (longest held last vote)
 * @param allowNightfall - `No` to disallow Nightfall votes; anything else allows them
 * @param allowNoKill - `No` to disallow "no day kill" votes; anything else allows them
 * @returns the post body in BGG markup
 */
export function voteRulesText(threadId: number, autoVt: string, allowNightfall: string, allowNoKill: string): string {
  const tiebreak =
    autoVt === 'lhv'
      ? 'Your Moderator has chosen to use the Longest Held Vote method for a tiebreaker'
      : 'Your Moderator has chosen to use the Longest Held Last Vote method for a tiebreaker';
  return (
    VOTE_RULES_TEXT +
    '\n' +
    `${tiebreak} - This is just for Cassandra system, and there may be a different tiebreaker specified by your Moderator in the ruleset.\n` +
    `Your Moderator has chosen to [b]${allowNightfall === 'No' ? 'dis' : ''}allow[/b] Nightfall votes.\n` +
    `Your Moderator has chosen to [b]${allowNoKill === 'No' ? 'dis' : ''}allow[/b] No Kill votes.\n\n` +
    `Vote Log Page: ${SITE}/game/${threadId}/votes\n` +
    `Vote Tally Page: ${SITE}/game/${threadId}/tally\n`
  );
}

/**
 * The moderators' GeekMail after a join or a leave (notify_moderator).
 *
 * @param title - the game's title
 * @param threadId - the game's BGG thread, or null for no link
 * @param players - the players signed up now
 * @param who - the player who joined or left
 * @param action - `added` for a join, `removed` for a leave
 * @returns the GeekMail's subject and body
 */
export function playerListMail(title: string, threadId: number | null, players: readonly string[], who: string, action: 'added' | 'removed') {
  return {
    subject: `Player List for ${title} has been updated`,
    body:
      'The current player list according to Cassandra is\n' +
      players.map((p) => `${p}\n`).join('') +
      `\n${players.length} players are signed up.\n` +
      `\n${who} was ${action}.\n` +
      (threadId ? `\nGo to Game: https://www.boardgamegeek.com/thread/${threadId}\n` : ''),
  };
}

/**
 * The password GeekMail (signup.php).
 *
 * @param name - the new account's user name
 * @param password - the generated first password
 * @returns the GeekMail's subject and body
 * @remarks The body holds a password: never log it.
 */
export function passwordMail(name: string, password: string) {
  return {
    subject: 'Cassandra Project Password',
    body:
      'Welcome to Cassandra Werewolf.\n\n' +
      'You can now log in and edit your data, and have access to some very cool, fun, and useful tools for playing BGG Werewolf.\n\n' +
      `Your username is ${name} \n and your password is = ${password}\n\n` +
      `Please [url=${SITE}/password]login and change[/url] it to something easier to remember. ` +
      'Feel free to swing by [url=https://boardgamegeek.com/thread/1897478]this thread[/url] and say hi.\n\n' +
      'Enjoy,\nCassandra\n',
  };
}

const replacementWanted = (name: string, threadId: number) =>
  `r{ We are looking for a player to replace ${name}.  Please go to ${SITE}/game/${threadId} to replace the player. }r`;
const replacementWithdrawn = (name: string) => `r{ ${name} no longer needs to be replaced.}r`;
const playerReplaced = (newName: string, oldName: string) =>
  `r{ ${newName} has replaced ${oldName}.  If you have (un)voted ${oldName} since the last Cassandra vote tally, ` +
  'please [b][unvote all][/b] and revote your current choice just to make sure Cassandra counts it correctly.}r';
const aliasReplaced = (alias: string) =>
  `r{ A new player has replaced ${alias}.  If you have (un)voted ${alias} since the last Cassandra vote tally, ` +
  'please [b][unvote all][/b] and revote your current choice just to make sure Cassandra counts it correctly.}r';

/**
 * What to send for a claimed outbox row (not password GeekMail: see {@link passwordMail}).
 *
 * @param a - the claimed row, as bgg_action_claim returns it
 * @returns the BGG write to make, or a skip or hold with its reason
 */
export function bggWriteFor(a: ClaimedAction): BggWrite {
  // A GeekMail to one person needs no game. One with no game is the stale-game
  // job's (bgg_mail_user_add: its warnings and cancel notices cover several
  // games), and only those keep a copy in Cassandra's Sent folder, as on the old
  // site; automod's mails (about one game) don't, being too many.
  if (a.kind === 'mail_user_text') {
    if (!a.body) return { type: 'skip', reason: 'no stored text' };
    if (a.user_name === null) return { type: 'skip', reason: 'no player named' };
    const mail: BggWrite = { type: 'mail', to: [a.user_name], subject: a.subject || a.title || 'Cassandra', body: a.body };
    return a.game_id === null ? { ...mail, saveCopy: true } : mail;
  }
  if (a.game_id === null || a.title === null) return { type: 'skip', reason: 'no game' };
  const thread = a.thread_id && a.thread_id > 0 ? a.thread_id : null;
  const toModerators = (subject: string, body: string): BggWrite =>
    a.moderators.length === 0 ? { type: 'skip', reason: 'no moderator to write to' } : { type: 'mail', to: a.moderators, subject, body };
  const needUser = a.user_name === null;
  // The seat's name in the replacement texts: its alias in a game that shows aliases.
  const seatName = a.seat_alias ?? a.user_name;
  switch (a.kind) {
    case 'player_list':
      if (a.status !== 'Sign-up') return { type: 'skip', reason: `the game isn't in Sign-up (${a.status})` };
      if (!thread) return { type: 'skip', reason: 'the game has no thread' };
      if (a.player_list_id) return { type: 'edit', articleId: a.player_list_id, threadId: thread, body: playerListText(thread, a.players) };
      // A first post whose answer was lost may be there already: don't make a second one.
      if (a.list_post_unknown) return { type: 'hold', reason: "an earlier player-list post's result is unknown", minutes: 60 };
      return { type: 'reply', threadId: thread, body: playerListText(thread, a.players) };
    case 'game_canceled':
      if (!a.player_list_id || !thread) return { type: 'skip', reason: 'the game has no player-list post' };
      return { type: 'edit', articleId: a.player_list_id, threadId: thread, body: CANCELED_TEXT };
    case 'vote_counter_rules':
      if (!thread) return { type: 'skip', reason: 'the game has no thread' };
      if (!a.auto_vt || a.auto_vt === 'No') return { type: 'skip', reason: 'the vote counter is off again' };
      return { type: 'reply', threadId: thread, body: voteRulesText(thread, a.auto_vt, a.allow_nightfall ?? 'Yes', a.allow_nolynch ?? 'Yes') };
    case 'thread_replacement_wanted':
      if (!thread) return { type: 'skip', reason: 'the game has no thread' };
      if (needUser) return { type: 'skip', reason: 'no player named' };
      return { type: 'reply', threadId: thread, body: replacementWanted(seatName!, thread) };
    case 'thread_replacement_withdrawn':
      if (!thread) return { type: 'skip', reason: 'the game has no thread' };
      if (needUser) return { type: 'skip', reason: 'no player named' };
      return { type: 'reply', threadId: thread, body: replacementWithdrawn(seatName!) };
    case 'thread_player_replaced':
      if (!thread) return { type: 'skip', reason: 'the game has no thread' };
      if (needUser || a.replaced_name === null) return { type: 'skip', reason: 'the handover was undone' };
      return { type: 'reply', threadId: thread, body: a.seat_alias ? aliasReplaced(a.seat_alias) : playerReplaced(a.user_name!, a.replaced_name) };
    case 'mail_player_joined':
    case 'mail_player_left': {
      if (needUser) return { type: 'skip', reason: 'no player named' };
      const m = playerListMail(a.title, thread, a.players, a.user_name!, a.kind === 'mail_player_joined' ? 'added' : 'removed');
      return toModerators(m.subject, m.body);
    }
    case 'mail_replacement_wanted':
      if (needUser) return { type: 'skip', reason: 'no player named' };
      return toModerators('Player needs to be replaced', `${seatName} has requested to be replaced in ${a.title}`);
    case 'mail_replacement_withdrawn':
      if (needUser) return { type: 'skip', reason: 'no player named' };
      return toModerators('Player no longer needs to be replaced', `${seatName} has withdrawn the request to be replaced in ${a.title}`);
    case 'mail_player_replaced':
      if (needUser || a.replaced_name === null) return { type: 'skip', reason: 'the handover was undone' };
      return toModerators(
        'Player has been replaced',
        a.seat_alias ? `A new player has replaced ${a.seat_alias} in ${a.title}` : `${a.user_name} has replaced ${a.replaced_name} in ${a.title}`,
      );
    case 'thread_text':
      if (!thread) return { type: 'skip', reason: 'the game has no thread' };
      if (!a.body) return { type: 'skip', reason: 'no stored text' };
      return { type: 'reply', threadId: thread, body: a.body };
    case 'mail_players_text':
      if (!a.body) return { type: 'skip', reason: 'no stored text' };
      if (a.players.length === 0) return { type: 'skip', reason: 'no player to write to' };
      return { type: 'mail', to: a.players, subject: a.subject || a.title, body: a.body };
    case 'thread_create':
      if (thread) return { type: 'skip', reason: 'the game has a thread already' };
      if (!a.body || !a.subject) return { type: 'skip', reason: 'no stored subject and text' };
      return { type: 'create', subject: a.subject, body: a.body };
    default:
      return { type: 'skip', reason: `unknown kind ${a.kind}` };
  }
}
