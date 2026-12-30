// Every refusal a procedure can give (SIGNAL SQLSTATE '45000'), as the API
// answers it: the status and a sentence for players. The code itself is the
// error code the apps see. A test reads every SIGNAL in sql/procedures/ and
// fails if a code is missing here (test/unit/refusals.test.ts); an unknown
// code answers 500 and is logged.
//
// The statuses (docs/dev/api.md):
//   400  the request asks for something that can't be (a wrong action, target, emoji)
//   403  you can see it but may not do this (you can't post, it isn't yours)
//   404  it doesn't exist, or you may not see it: the same answer, so ids can't
//        be tried one by one to learn that a room exists (Todd, 2026-12-24)
//   409  the game's or message's state refuses it now (too late, locked, dead)
// A route may answer a code differently where the thing is public anyway
// (config.refusals): a game's chat search or "mark all read" answers
// not_allowed with 403, since anyone may see that the game exists.

import { CANNOT_POST_REASONS, type CannotPostReason } from 'cassy-shared/chat';
import { ORDER_REFUSAL_TEXT } from '../orders/rules.ts';

/** The statuses a refusal can answer with (500: a refusal no route should meet). */
export type RefusalStatus = 400 | 403 | 404 | 409 | 500;

/** How the API answers one refusal code. */
export interface RefusalAnswer {
  /** The HTTP status. */
  status: RefusalStatus;
  /** A sentence for players. */
  message: string;
}

/** Why you can't post in a room (chat_post_refusal), for players. */
export const CANNOT_POST_TEXT: Record<CannotPostReason, string> = {
  not_member: "You aren't a member of this room.",
  room_locked: 'This room is locked.',
  you_locked: "You've been locked in this room.",
  window_closed: 'This room is closed to you now.',
  game_finished: 'The game is over.',
  game_not_started: "The game hasn't started yet.",
};

/** The one answer for "doesn't exist" and "you may not see it". */
const NOT_FOUND = "There's nothing here, or you can't see it.";

/** Every procedure refusal code, with its status and words (the code is the error the apps see). */
export const REFUSALS: Record<string, RefusalAnswer> = {
  // Chat (sql/procedures/chat/).
  not_allowed: { status: 404, message: NOT_FOUND },
  not_found: { status: 404, message: "That message isn't in this room, or you can't see it." },
  empty_message: { status: 400, message: 'There is no message to send.' },
  bad_emoji: { status: 400, message: 'A reaction is one emoji.' },
  bad_label: { status: 400, message: 'A device name is 1 to 100 characters, without < or >.' },
  bad_search: { status: 400, message: 'Search for 2 to 100 characters.' },
  bad_query: { status: 400, message: 'Search for 1 to 100 characters.' },
  bad_type: { status: 400, message: "That list doesn't exist." },
  client_id_used: { status: 409, message: 'That message was already sent.' },
  message_hidden: { status: 409, message: 'The moderator hid that message.' },
  not_a_thread: { status: 409, message: "That message can't start a thread." },
  too_late: { status: 409, message: 'Messages can only be edited for 5 minutes after posting.' },
  not_yours: { status: 403, message: 'You can only edit your own messages.' },
  hidden_member: { status: 403, message: "You can't do that while hidden in this room." },
  ...Object.fromEntries(CANNOT_POST_REASONS.map((r) => [r, { status: 403, message: CANNOT_POST_TEXT[r] }])),

  // Game orders (sql/procedures/orders/); the words are the old site's.
  no_seat: { status: 403, message: ORDER_REFUSAL_TEXT.no_seat },
  dead: { status: 409, message: ORDER_REFUSAL_TEXT.dead },
  locked: { status: 409, message: ORDER_REFUSAL_TEXT.locked },
  nothing_to_cancel: { status: 409, message: ORDER_REFUSAL_TEXT.nothing_to_cancel },
  daykill_at_night: { status: 409, message: ORDER_REFUSAL_TEXT.daykill_at_night },
  bad_action: { status: 400, message: ORDER_REFUSAL_TEXT.bad_action },
  bad_target: { status: 400, message: ORDER_REFUSAL_TEXT.bad_target },
  target_required: { status: 400, message: ORDER_REFUSAL_TEXT.target_required },
  bad_text: { status: 400, message: ORDER_REFUSAL_TEXT.bad_text },
  text_too_long: { status: 400, message: ORDER_REFUSAL_TEXT.text_too_long },
  bad_room: { status: 400, message: ORDER_REFUSAL_TEXT.bad_room },
  bad_seat: { status: 400, message: "That seat isn't in this game." },
  bad_setup: { status: 400, message: 'An action or group name is too long, or the target choice is unknown.' },

  // Games (sql/procedures/game/; the game page is step 5.3, the changes 5.5).
  game_not_found: { status: 404, message: NOT_FOUND },
  bad_mode: { status: 400, message: "Show everyone's posts, the players' posts or one person's." },
  game_started: { status: 409, message: "The game has started, so it can't be deleted." },
  not_in_signup: { status: 409, message: 'That can only be done while the game is in Sign-up.' },
  // Moderator tools (step 5.5a).
  game_canceled: { status: 409, message: "This game was canceled, so it can't be changed." },
  not_editor: { status: 403, message: "Only this game's moderators can change it." },
  moderators_only: { status: 403, message: "Only this game's moderators can do that." },
  bad_title: { status: 400, message: 'A game needs a title of 1 to 200 characters.' },
  thread_in_use: { status: 409, message: 'Another game already uses that BGG thread.' },
  not_in_progress: { status: 409, message: 'That can only be done while the game is In Progress.' },
  vote_counter_off: { status: 409, message: "Cassandra's vote counter is off for this game: turn it on first." },
  recount_wait: { status: 409, message: 'One recount a minute: wait a moment and try again.' },
  not_for_subthread: { status: 409, message: "A sub-thread can't do that: change its main game instead." },
  bad_status_move: {
    status: 409,
    message: 'A game can go from Sign-up to In Progress, from In Progress to Finished, or back from Finished to In Progress.',
  },
  moderator_required: { status: 400, message: 'A game needs at least one moderator.' },
  bad_user: { status: 400, message: "One of those players doesn't exist." },
  bad_guest: { status: 409, message: "A game's moderators, former moderators and players can't be its guests." },
  guest_cant_join: { status: 409, message: "That's one of this game's guests: a moderator takes them off the guest list first." },
  subthread_not_found: { status: 404, message: "That isn't one of this game's sub-threads." },
  // Sign-up and seats (step 5.5b).
  moderator_cant_join: { status: 409, message: "A game's moderators, and anyone who used to moderate it, can't take a seat in it." },
  already_signed_up: { status: 409, message: "You're already signed up for this game." },
  game_full: { status: 409, message: 'This game is full.' },
  not_signed_up: { status: 409, message: "You aren't signed up for this game." },
  no_thread: { status: 409, message: "This game has no BGG thread yet." },
  seat_not_found: { status: 404, message: "That isn't one of this game's seats." },
  seat_has_history: { status: 409, message: 'That seat already has chat lines or orders, so it stays: replace its player instead.' },
  seat_game_started: { status: 409, message: "The game has started, so players can't be removed: replace them instead." },
  bad_name: { status: 400, message: 'A player name is 1 to 50 characters.' },
  player_blocked: { status: 409, message: 'That player is blocked from Cassandra.' },
  already_in_game: { status: 409, message: 'That player already holds a living seat in this game.' },
  bad_seat_value: { status: 400, message: "One of those seat values doesn't fit." },
  alias_in_use: { status: 409, message: 'Another seat in this game already has that alias.' },
  role_count: { status: 400, message: 'Give exactly one role for each seat.' },
  no_longer_needed: { status: 409, message: 'This seat no longer needs a replacement.' },
  game_not_started: { status: 409, message: "The game hasn't started yet: add or remove players instead." },
  bad_period: { status: 400, message: 'Say the day or night (Day or Night, and its number) the replacement came in.' },
  already_holds_seat: { status: 409, message: 'That player already holds this seat.' },
  no_replacement: { status: 409, message: 'This seat has had no replacement to undo.' },
  // Chat room setup (step 5.5c).
  chat_setup_closed: { status: 409, message: 'Chat rooms can only be set up while the game is in Sign-up or In Progress.' },
  room_not_found: { status: 404, message: "That isn't one of this game's chat rooms." },
  place_not_found: { status: 404, message: "That isn't a member of this chat room." },
  bad_member: { status: 400, message: 'Only seats of this game, its moderators and its guests can be chat room members.' },
  already_member: { status: 409, message: 'That seat or person is already in this room.' },
  moderator_place: { status: 409, message: "Moderators are in every room: they can't be removed, hidden, locked, limited or given a window." },
  bad_chat_value: { status: 400, message: "One of those chat room values doesn't fit." },
  bad_window: { status: 400, message: 'A read window needs an open time, and its close must come after it.' },

  // Physics setup (sql/procedures/physics/, step 5.7).
  physics_setup_closed: { status: 409, message: 'Physics can only be set up while the game is in Sign-up or In Progress.' },
  location_not_found: { status: 404, message: "That isn't one of this game's locations." },
  exit_not_found: { status: 404, message: "That isn't one of this game's exits." },
  template_not_found: { status: 404, message: "That isn't one of this game's item templates." },
  item_not_found: { status: 404, message: "That isn't one of this game's items." },
  location_occupied: { status: 409, message: 'Players are standing in that location: move them out first.' },
  exit_has_orders: { status: 409, message: "Players have given move orders through that exit, so it can't be deleted." },
  item_has_orders: { status: 409, message: "Players have given orders for that item, so it can't be deleted." },
  bad_owner: { status: 400, message: "An item belongs to one of this game's seats, one of its moderators, one of its locations, or nobody." },
  bad_subgame: { status: 400, message: "A location can only lead into one of this game's sub-threads." },
  bad_physics_value: { status: 400, message: "One of those physics values doesn't fit." },
  bad_import: { status: 400, message: "That isn't a physics setup file Cassandra can read, or a part of it doesn't fit." },

  // Physics orders (sql/procedures/physics/, phase 6).
  bad_exit: { status: 400, message: "You can't go that way from where you are." },
  bad_item_order: { status: 400, message: 'Each item order is pickup, pass (with a target), drop or keep, once per item.' },
  // Automod templates (sql/procedures/automod/; docs/rebuild/automod-plan.md).
  am_template_not_found: { status: 404, message: "There's no such automod template." },
  am_role_not_found: { status: 404, message: "That isn't one of this template's roles." },
  am_not_owner: { status: 403, message: "Only the template's owner or an admin can change it." },
  am_copy_owner_only: { status: 403, message: "Only the template's owner can copy its roles." },
  am_not_in_edit: { status: 409, message: 'A template can only be changed in Edit mode.' },
  role_in_use: { status: 409, message: 'A game was played with this role, so it stays: copy the template to change it.' },
  am_template_in_use: { status: 409, message: "Games were made from this template, so it can't be deleted." },
  am_bad_mode_move: { status: 409, message: 'A template goes from Edit to Test, and only then to Active.' },
  am_test_needs_admin: { status: 403, message: 'Only an admin can move a template from Edit to Test.' },
  am_template_not_ready: { status: 409, message: "This template isn't ready to leave Edit mode: see the problems on its page." },
  am_games_running: { status: 409, message: "A game made from this template isn't finished, so it can't go back to Edit mode." },
  bad_automod_value: { status: 400, message: "One of those template values doesn't fit." },
  // Starting an automod game and the admin automod page (step 9).
  am_cannot_start: { status: 403, message: "You can't start a game from this template: it isn't Active, or it is in Test and isn't yours." },
  am_limit_signup: { status: 409, message: 'You already have two automod games in Sign-up. You can start another once one of them begins.' },
  am_limit_started: { status: 409, message: "You've started 5 automod games in the last 30 days, the most allowed. Please try again later." },
  am_limit_site: { status: 409, message: 'There are already 20 automod games in Sign-up. Please try again once one of them begins.' },
  bad_automod_game: { status: 400, message: "One of those game settings doesn't fit." },
  am_not_stuck: { status: 409, message: "This game isn't stopped on a failed post." },
  bad_automod_post: { status: 400, message: 'Send a message of 1 to 10,000 characters.' },

  // Admin pages (sql/procedures/admin/, step 5.6).
  own_level: { status: 403, message: "You can't change your own level." },
  bad_level: { status: 400, message: 'A level is 0 (Blocked), 1 (Admin), 2 (Staff) or 3 (Player).' },
  bad_filter: { status: 400, message: 'The list is all, privileged, admin, staff or blocked.' },
  account_not_found: { status: 404, message: "There's no account with that id." },
  bad_nickname: { status: 400, message: 'A nickname is 1 to 50 characters.' },
  nickname_taken: { status: 409, message: 'That nickname is already taken.' },
  nickname_not_found: { status: 404, message: "There's no such nickname." },

  // Your saved choices and notes (sql/procedures/prefs/, notes/; step 7.0).
  bad_prefs: { status: 400, message: "Those saved choices don't fit (at most 64 KB)." },
  note_too_long: { status: 400, message: 'A note is at most 1,000 characters.' },
  cant_note: { status: 403, message: "Only this game's players, moderators and guests keep notes on it." },

  // Web Push (sql/procedures/push/; rebuild migration 42).
  push_bad_subscription: { status: 400, message: "That isn't a browser's push subscription Cassandra can use." },
  push_device_limit: { status: 409, message: 'You have 10 devices with notifications already: remove one first.' },
  push_try_again: { status: 409, message: 'This browser was being set up at the same moment. Please try again.' },
  push_no_device: { status: 409, message: 'Turn notifications on for this device first.' },
  push_test_wait: { status: 409, message: 'One test a minute: wait a moment and try again.' },

  // Players and their pages (sql/procedures/players/, step 5.4a).
  player_not_found: { status: 404, message: "There's no player by that name." },
  game_in_signup: { status: 409, message: "The game hasn't started yet: comments open once it has." },
  not_your_game: { status: 403, message: 'You can only comment on games you played in.' },
  seat_required: { status: 400, message: 'You held two seats in this game: say which one the comment is for.' },
  not_moderator: { status: 403, message: 'You can only comment on games you moderated.' },
  bad_time_zone: { status: 400, message: "That isn't one of the time zones." },
  bad_color: { status: 400, message: 'A chat color is # and six hex digits, like #3366cc.' },
  bad_birthday: { status: 400, message: "That birthday can't be right." },
  bad_number: { status: 400, message: "That number can't be below 0." },
  bad_gender: { status: 400, message: 'Choose M, F or nothing.' },
  bad_week: { status: 400, message: 'The week number and the thread id must be 1 or more.' },

  // Fun Statistics.
  stat_not_found: { status: 404, message: "There's no such statistic." },

  // Avatars: a name that isn't ours or isn't yours (the API never sends one).
  bad_file: { status: 400, message: "That isn't one of your avatar files." },

  // Inside the login and live code: they never reach a route as a refusal.
  bad_hash: { status: 500, message: 'Something went wrong on the server. Please try again.' },
  blocked: { status: 500, message: 'Something went wrong on the server. Please try again.' },
  password_changed: { status: 500, message: 'Something went wrong on the server. Please try again.' },
  user_not_found: { status: 500, message: 'Something went wrong on the server. Please try again.' },
  out_of_range: { status: 500, message: 'Something went wrong on the server. Please try again.' },

  // Inside the jobs service's vote scan and collector (sql/procedures/votes/,
  // collector/): never a route's.
  scan_conflict: { status: 500, message: 'Something went wrong on the server. Please try again.' },
  bad_range: { status: 500, message: 'Something went wrong on the server. Please try again.' },
  bad_write: { status: 500, message: 'Something went wrong on the server. Please try again.' },
  bad_posts: { status: 500, message: 'Something went wrong on the server. Please try again.' },
  // Automod's step (sql/procedures/automod/am_step_apply.sql): never a route's.
  step_conflict: { status: 500, message: 'Something went wrong on the server. Please try again.' },
  bad_automod_change: { status: 500, message: 'Something went wrong on the server. Please try again.' },
};

/**
 * How the API answers a procedure's refusal, with a route's own statuses applied.
 * @param code - the SIGNAL's MESSAGE_TEXT
 * @param overrides - the route's config.refusals (a status per code)
 * @returns the answer, or null for an unknown code (a server bug: 500, logged)
 */
export function refusalAnswer(code: string, overrides: Partial<Record<string, RefusalStatus>> = {}): RefusalAnswer | null {
  const known = REFUSALS[code];
  if (!known) return null;
  const status = overrides[code];
  return status === undefined ? known : { ...known, status };
}
