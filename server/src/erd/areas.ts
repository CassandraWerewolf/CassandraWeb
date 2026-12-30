// The areas of the data model diagrams (src/erd/diagram.ts): every table of
// sql/werewolf_schema.sql belongs to exactly one. A new table needs a line
// here, or `npm run erd` and its test fail. A table listed here but not yet
// in the schema file is skipped, so tables from migrations on other
// branches can be listed ahead of time.

/** One area: its file name, its title and its tables. */
export interface Area {
  /** The diagram's file name, without .svg. */
  id: string;
  title: string;
  /** What the area covers, for the README. */
  about: string;
  /** Its fill color in the diagrams. */
  color: string;
  tables: readonly string[];
}

/** Every area, in the order the README and the overview show them. */
export const AREAS: readonly Area[] = [
  {
    id: 'games',
    title: 'Games and seats',
    about: 'Games, their seats and who holds them, moderators (and former ones), guests, roles, phases and game orders.',
    color: '#dbe8f6',
    tables: ['Former_moderators', 'Games', 'Seats', 'Moderators', 'Guests', 'Roles', 'Game_series', 'Game_day_log', 'Game_orders', 'Players', 'Auto_dusk', 'Player_notes'],
  },
  {
    id: 'votes',
    title: 'Posts and votes',
    about: "A game thread's BGG posts, the votes found in them, the tally and the vote scanner's nicknames.",
    color: '#f6e7d0',
    tables: ['Posts', 'Votes', 'Tally', 'Seat_vote_moves', 'Vote_nicknames'],
  },
  {
    id: 'chat',
    title: 'Chat and live updates',
    about: 'Chat rooms, their members and messages, edits, mentions, reactions, read marks, and the live-event outbox.',
    color: '#dff1e1',
    tables: [
      'Chat_rooms',
      'Chat_users',
      'Chat_former_places',
      'Chat_messages',
      'Chat_message_edits',
      'Chat_mentions',
      'Chat_reactions',
      'Chat_reads',
      'Chat_thread_reads',
      'Live_events',
    ],
  },
  {
    id: 'physics',
    title: 'Physics',
    about: "Locations, exits, item templates and items, players' move and item orders, and the processing schedule.",
    color: '#ece0f4',
    tables: ['Locations', 'Exits', 'Loc_exits', 'Item_templates', 'Items', 'Item_orders', 'Move_orders', 'Physics_processing'],
  },
  {
    id: 'automod',
    title: 'Automod',
    about: "Automod rule set templates, their roles and role lists, and each game's log.",
    color: '#f6dede',
    tables: ['AM_template', 'AM_roles', 'AM_role_lists', 'AM_game_log'],
  },
  {
    id: 'players',
    title: 'Players and accounts',
    about: 'Accounts and levels, logins, profiles, saved choices, time zones and social sites.',
    color: '#fbf3c8',
    tables: [
      'Users',
      'User_levels',
      'User_level_changes',
      'Auth_attempts',
      'Remember_tokens',
      'Bio',
      'Misc_users',
      'User_prefs',
      'Timezones',
      'Social_sites',
      'Social_users',
    ],
  },
  {
    id: 'stats',
    title: 'Stats and awards',
    about: 'Fun Statistics, the Wolfy Awards, Wolf of the Week and the 2007 Cassandra Competition records.',
    color: '#d9f0f0',
    tables: ['Stat_rows', 'Stat_results', 'Wolfy_awards', 'Wolfy_games', 'Wolfy_players', 'Wotw', 'CC_info', 'CC_players'],
  },
  {
    id: 'jobs',
    title: 'Jobs, push and BGG',
    about: "The jobs service's records, the BGG outbox, Web Push, and the installed-routines list.",
    color: '#e6e6e6',
    tables: [
      'Job_runs',
      'Job_cursors',
      'Bgg_actions',
      'Bgg_action_texts',
      'Push_subscriptions',
      'Push_settings',
      'Push_game_mutes',
      'Push_room_state',
      'Push_reminders',
      'Schema_procedures',
    ],
  },
];
