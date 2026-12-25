-- Rebuild migration 43: table and column comments.
--
-- Only sets comments (Todd, 2026-12-25): a meaning for every table and column
-- that had none, so DBeaver and other database tools show what each one holds.
-- Comments that were already there are kept (Bio's are the old profile page's
-- field labels).
--
-- A column comment needs MODIFY COLUMN with the column's whole definition;
-- each one here repeats the definition exactly as SHOW CREATE TABLE gives it
-- for sql/werewolf_schema.sql, so nothing but the comment changes. ALGORITHM =
-- INSTANT makes MariaDB refuse a statement that would do more than change
-- metadata (it never copies a table).
--
-- Not covered: tables rebuild/automod is changing (AM_roles, AM_template, Games, Seats),
-- and the jobs service's and Web Push's new tables (Job_cursors, Job_runs, Push_game_mutes, Push_reminders, Push_room_state, Push_settings, Push_subscriptions),
-- which are still being worked on on rebuild/jobs.
--
-- Undo: 2026-12-rebuild-43-table-column-comments-rollback.sql

ALTER TABLE `Auth_attempts`
  COMMENT='Sign-ups, sent passwords and failed logins, for the sign-up cooldown and the login limit',
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `kind` enum('signup','password_sent','login_fail') NOT NULL COMMENT 'signup: an account was made; password_sent: a password went out by GeekMail; login_fail: a wrong password',
  MODIFY COLUMN `name` varchar(50) DEFAULT NULL COMMENT 'The user name it was for',
  MODIFY COLUMN `ip` varbinary(16) DEFAULT NULL COMMENT 'The client''s address (INET6_ATON form; IPv4 or IPv6)',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it happened',
  ALGORITHM = INSTANT;

ALTER TABLE `Auto_dusk`
  COMMENT='The weekdays a Standard game''s dusk may fall on; no row: any day',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT 'The game (one row per game)',
  MODIFY COLUMN `mon` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: a dusk may fall on Monday',
  MODIFY COLUMN `tue` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: a dusk may fall on Tuesday',
  MODIFY COLUMN `wed` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: a dusk may fall on Wednesday',
  MODIFY COLUMN `thu` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: a dusk may fall on Thursday',
  MODIFY COLUMN `fri` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: a dusk may fall on Friday',
  MODIFY COLUMN `sat` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: a dusk may fall on Saturday',
  MODIFY COLUMN `sun` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: a dusk may fall on Sunday',
  ALGORITHM = INSTANT;

ALTER TABLE `Bgg_action_texts`
  MODIFY COLUMN `action_id` int(10) unsigned NOT NULL COMMENT 'The outbox row (Bgg_actions.id) this text belongs to',
  ALGORITHM = INSTANT;

ALTER TABLE `Bgg_actions`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(10) unsigned DEFAULT NULL COMMENT 'The game it is about, if any',
  MODIFY COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat it is about, if any (a replacement or handover)',
  MODIFY COLUMN `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) COMMENT 'When it was recorded',
  MODIFY COLUMN `sent_at` datetime(3) DEFAULT NULL COMMENT 'When BGG took it; NULL: not sent yet',
  MODIFY COLUMN `attempts` smallint(5) unsigned NOT NULL DEFAULT 0 COMMENT 'How many times sending was tried',
  MODIFY COLUMN `last_error` varchar(500) DEFAULT NULL COMMENT 'What went wrong the last time, for an admin',
  ALGORITHM = INSTANT;

ALTER TABLE `Bio`
  COMMENT='Each player''s profile; the old profile page shows the column comments as its field labels',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The player (one profile each)',
  ALGORITHM = INSTANT;

ALTER TABLE `CC_info`
  COMMENT='Cassandra Competition (2007) claims: a player claimed a game to complete its records; kept as history',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT 'The claimed game',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT 'Who claimed it',
  MODIFY COLUMN `claim_time` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When they claimed it',
  MODIFY COLUMN `challenger_id` int(10) unsigned DEFAULT NULL COMMENT 'Who challenged the claim, if anyone',
  MODIFY COLUMN `type_error` enum('game','player') DEFAULT NULL COMMENT 'What the challenge said was wrong: the game or a player',
  MODIFY COLUMN `desc_error` mediumtext DEFAULT NULL COMMENT 'The challenger''s description of the error',
  ALGORITHM = INSTANT;

ALTER TABLE `CC_players`
  COMMENT='Cassandra Competition (2007) teams; kept as history',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `team` varchar(50) NOT NULL COMMENT 'Their team''s name',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_mentions`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `message_id` int(10) unsigned NOT NULL COMMENT 'The message that mentions them',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_message_edits`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `message_id` int(10) unsigned NOT NULL COMMENT 'The edited message',
  MODIFY COLUMN `replaced_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When this version was replaced',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_messages`
  COMMENT='Chat lines in a game''s rooms: messages, order lines, Cassandra''s notices and moderator broadcasts',
  MODIFY COLUMN `id` int(11) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `room_id` int(10) unsigned NOT NULL COMMENT 'The room it was posted in',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT 'Who typed it (never rewritten); 306 for Cassandra',
  MODIFY COLUMN `kind` enum('message','order','notice','broadcast') NOT NULL DEFAULT 'message' COMMENT 'message: a player''s or moderator''s line; order: a game or physics order; notice: from Cassandra; broadcast: a moderator''s line sent to many rooms',
  MODIFY COLUMN `message` mediumtext NOT NULL COMMENT 'The line as stored: HTML from the chat markup, cleaned',
  MODIFY COLUMN `post_time` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was posted (America/Chicago)',
  MODIFY COLUMN `edited_at` datetime DEFAULT NULL COMMENT 'When it was last edited; NULL: never (earlier versions in Chat_message_edits)',
  MODIFY COLUMN `hidden_at` datetime DEFAULT NULL COMMENT 'When a moderator hid it; NULL: shown',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_reactions`
  MODIFY COLUMN `message_id` int(10) unsigned NOT NULL COMMENT 'The message reacted to',
  MODIFY COLUMN `created_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When they reacted',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_reads`
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT 'The reader',
  MODIFY COLUMN `room_id` int(10) unsigned NOT NULL COMMENT 'The room',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_rooms`
  COMMENT='A game''s chat rooms; who is in each is Chat_users',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT 'The game the room belongs to',
  MODIFY COLUMN `name` varchar(100) NOT NULL COMMENT 'The room''s name',
  MODIFY COLUMN `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off' COMMENT 'Off; On (green: a reset or the dawn reset lifts it); Secure (red: only a moderator lifts it)',
  MODIFY COLUMN `max_post` int(11) DEFAULT NULL COMMENT 'Posts allowed between resets for the whole room; NULL: no limit',
  MODIFY COLUMN `remaining_post` int(11) DEFAULT NULL COMMENT 'Posts left until the next reset; at 0 the room locks (trigger Chat_rooms_bu)',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When the room was made',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_thread_reads`
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT 'The reader',
  MODIFY COLUMN `room_id` int(10) unsigned NOT NULL COMMENT 'The thread''s room',
  MODIFY COLUMN `joined_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When they joined the thread',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_users`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id (a place)',
  MODIFY COLUMN `room_id` int(5) unsigned NOT NULL COMMENT 'The room',
  MODIFY COLUMN `alias` varchar(50) DEFAULT NULL COMMENT 'The name the place posts under; NULL: the user name',
  MODIFY COLUMN `secret` enum('on','') DEFAULT NULL COMMENT 'Not used since rebuild migration 21 (the old copy mode); dropped at cutover',
  MODIFY COLUMN `last_view` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'The old read time; not used since rebuild migration 21 (read pointers are in Chat_reads)',
  MODIFY COLUMN `color` varchar(7) NOT NULL DEFAULT '#000000' COMMENT 'The color of the place''s name in the room (#rrggbb)',
  MODIFY COLUMN `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off' COMMENT 'Off; On (a reset lifts it); Secure (only a moderator lifts it)',
  MODIFY COLUMN `max_post` int(11) DEFAULT NULL COMMENT 'Posts this place may make between resets; NULL: no limit',
  MODIFY COLUMN `remaining_post` int(11) DEFAULT NULL COMMENT 'Posts left until the next reset; at 0 the place locks (trigger Chat_users_bu)',
  MODIFY COLUMN `open` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'The start of the place''s read window',
  MODIFY COLUMN `close` datetime DEFAULT NULL COMMENT 'The end of the read window; NULL: still open',
  ALGORITHM = INSTANT;

ALTER TABLE `Exits`
  COMMENT='Physics: a game''s exits; Loc_exits says which locations each leads between',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `name` varchar(100) NOT NULL COMMENT 'The exit''s name, as players see it',
  MODIFY COLUMN `travel_text` mediumtext DEFAULT NULL COMMENT 'Sent to the seat''s mod chat when it goes through',
  MODIFY COLUMN `template_id` int(5) unsigned DEFAULT NULL COMMENT 'The key: a seat needs an item of this template to pass; NULL: no key',
  MODIFY COLUMN `comment` mediumtext DEFAULT NULL COMMENT 'The moderators'' own note',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was made',
  ALGORITHM = INSTANT;

ALTER TABLE `Game_day_log`
  COMMENT='When each phase of a game began: one row per game, phase and day; the first time logged is kept',
  MODIFY COLUMN `id` int(11) NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `phase` enum('day','night') NOT NULL DEFAULT 'night' COMMENT 'day or night',
  MODIFY COLUMN `day` int(11) NOT NULL DEFAULT 0 COMMENT 'The game day it belongs to',
  MODIFY COLUMN `change_time` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When the phase began (America/Chicago, like Posts.time_stamp)',
  MODIFY COLUMN `article_id` int(11) DEFAULT NULL COMMENT 'The moderator''s dawn or dusk post; NULL when set by hand on the game page',
  ALGORITHM = INSTANT;

ALTER TABLE `Game_orders`
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `desc` varchar(100) NOT NULL COMMENT 'The action''s name, as the seat''s actions list it',
  MODIFY COLUMN `target_id` int(10) unsigned DEFAULT NULL COMMENT 'The person targeted; NULL: none, or the day kill victim (target_daykill)',
  MODIFY COLUMN `user_text` varchar(1000) NOT NULL COMMENT 'The note with the order (cleaned HTML); '''' for none',
  MODIFY COLUMN `cancel` smallint(1) DEFAULT NULL COMMENT 'NULL: an order; 2: a cancel of the order that counted, repeating its target and note; 1: an old-style cancel',
  MODIFY COLUMN `day` int(2) NOT NULL COMMENT 'The game day it was given on',
  MODIFY COLUMN `last_updated` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When it was given',
  ALGORITHM = INSTANT;

ALTER TABLE `Game_series`
  COMMENT='Game series names; kept for a future feature (Games.series_id)',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `name` varchar(50) NOT NULL COMMENT 'The series'' name',
  ALGORITHM = INSTANT;

ALTER TABLE `Item_orders`
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `user_id` int(5) unsigned NOT NULL COMMENT 'Who typed it',
  MODIFY COLUMN `game_id` int(5) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `item_id` int(5) unsigned NOT NULL COMMENT 'The item',
  MODIFY COLUMN `kind` enum('pickup','pass','drop') NOT NULL COMMENT 'pickup, pass or drop',
  MODIFY COLUMN `status` enum('active','canceled','processed') NOT NULL DEFAULT 'active' COMMENT 'active: waits for the next run; canceled; processed: carried out (see outcome)',
  MODIFY COLUMN `last_updated` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When it was given or last changed',
  ALGORITHM = INSTANT;

ALTER TABLE `Item_templates`
  COMMENT='Physics: item templates; a new item takes its template''s values, and an exit''s key is a template',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `name` varchar(100) NOT NULL COMMENT 'The template''s name',
  MODIFY COLUMN `description` mediumtext DEFAULT NULL COMMENT 'The items'' description',
  MODIFY COLUMN `visibility` enum('obvious','hide','conceal','invis') NOT NULL DEFAULT 'conceal' COMMENT 'obvious, hide, conceal or invis (as Items.visibility)',
  MODIFY COLUMN `mobility` enum('fixed','heavy','mobile','nonphys') NOT NULL DEFAULT 'nonphys' COMMENT 'fixed, heavy, mobile or nonphys (as Items.mobility)',
  MODIFY COLUMN `room_id` int(10) unsigned DEFAULT NULL COMMENT 'A chat room the holder gets a place in',
  MODIFY COLUMN `room_alias` varchar(50) DEFAULT NULL COMMENT 'The holder''s name in that room',
  MODIFY COLUMN `room_color` varchar(7) DEFAULT '#000000' COMMENT 'The holder''s name color in that room',
  ALGORITHM = INSTANT;

ALTER TABLE `Items`
  COMMENT='Physics: a game''s items, each held by a seat, a person, a location or nobody',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `template_id` int(5) unsigned DEFAULT NULL COMMENT 'The template it was made from',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `name` varchar(100) NOT NULL COMMENT 'The item''s name',
  MODIFY COLUMN `description` mediumtext DEFAULT NULL COMMENT 'Sent to a new holder''s mod chat',
  MODIFY COLUMN `visibility` enum('obvious','hide','conceal','invis') NOT NULL DEFAULT 'conceal' COMMENT 'obvious or conceal: can be picked up where it lies; hide or invis: can''t be',
  MODIFY COLUMN `mobility` enum('fixed','heavy','mobile','nonphys') NOT NULL DEFAULT 'nonphys' COMMENT 'fixed: can''t be moved; heavy: a seat holding it can''t move; mobile: can be carried; nonphys: can be passed to a seat anywhere (the others only within one location)',
  MODIFY COLUMN `room_id` int(10) unsigned DEFAULT NULL COMMENT 'A chat room the holder gets a place in',
  MODIFY COLUMN `room_alias` varchar(50) DEFAULT NULL COMMENT 'The holder''s name in that room; NULL: their usual one',
  MODIFY COLUMN `room_color` varchar(7) DEFAULT '#000000' COMMENT 'The holder''s name color in that room',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was made',
  ALGORITHM = INSTANT;

ALTER TABLE `Live_events`
  MODIFY COLUMN `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id; the live stream''s position',
  MODIFY COLUMN `game_id` int(10) unsigned DEFAULT NULL COMMENT 'The game it concerns',
  MODIFY COLUMN `room_id` int(10) unsigned DEFAULT NULL COMMENT 'The chat room it concerns',
  MODIFY COLUMN `message_id` int(10) unsigned DEFAULT NULL COMMENT 'The chat line it concerns',
  MODIFY COLUMN `order_id` int(10) unsigned DEFAULT NULL COMMENT 'The game order it concerns',
  MODIFY COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat whose orders changed',
  MODIFY COLUMN `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) COMMENT 'When it happened',
  ALGORITHM = INSTANT;

ALTER TABLE `Loc_exits`
  COMMENT='Physics: which exit leads from which location to which',
  MODIFY COLUMN `loc_from_id` int(5) unsigned NOT NULL COMMENT 'The location it leads from',
  MODIFY COLUMN `loc_to_id` int(5) unsigned NOT NULL COMMENT 'The location it leads to',
  MODIFY COLUMN `exit_id` int(5) unsigned NOT NULL COMMENT 'The exit',
  ALGORITHM = INSTANT;

ALTER TABLE `Locations`
  COMMENT='Physics: a game''s locations',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `name` varchar(60) NOT NULL COMMENT 'The location''s name',
  MODIFY COLUMN `description` mediumtext DEFAULT NULL COMMENT 'What players are told there',
  MODIFY COLUMN `comment` mediumtext DEFAULT NULL COMMENT 'The moderators'' own note',
  MODIFY COLUMN `subgame_id` int(4) unsigned DEFAULT NULL COMMENT 'A sub-thread tied to the location: a seat there gets a seat in it',
  MODIFY COLUMN `room_id` int(5) unsigned DEFAULT NULL COMMENT 'The location''s chat room: seats standing there get a place in it',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was made',
  MODIFY COLUMN `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off' COMMENT 'Off, On or Secure; kept with no effect (Todd, 2026-12-25)',
  MODIFY COLUMN `visibility` enum('None','Search','Full') NOT NULL DEFAULT 'Full' COMMENT 'None, Search or Full; kept with no effect (Todd, 2026-12-25)',
  ALGORITHM = INSTANT;

ALTER TABLE `Misc_users`
  COMMENT='Other per-player settings',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `google_calendar` mediumtext DEFAULT NULL COMMENT 'The Google Calendar embed code for their stats page',
  ALGORITHM = INSTANT;

ALTER TABLE `Moderators`
  COMMENT='Who moderates each game',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL DEFAULT 0 COMMENT 'The moderator',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL DEFAULT 0 COMMENT 'The game',
  MODIFY COLUMN `comment` mediumtext DEFAULT NULL COMMENT 'The moderator''s own comment on the game (games moderated)',
  ALGORITHM = INSTANT;

ALTER TABLE `Move_orders`
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `user_id` int(4) unsigned NOT NULL COMMENT 'Who typed it',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `exit_id` int(5) unsigned NOT NULL COMMENT 'The exit to go through',
  MODIFY COLUMN `status` enum('active','canceled','processed') NOT NULL DEFAULT 'active' COMMENT 'active: waits for the next run; canceled; processed: carried out (see outcome)',
  MODIFY COLUMN `last_updated` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When it was given or last changed',
  ALGORITHM = INSTANT;

ALTER TABLE `Physics_processing`
  COMMENT='Physics: when the jobs service processes a game''s item and move orders',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `type` enum('item','movement') NOT NULL COMMENT 'item or movement orders',
  MODIFY COLUMN `frequency` enum('7daily','5daily','hourly','2hourly','30mins','15mins','immediate') NOT NULL COMMENT 'How often: 7daily, 5daily (weekdays), hourly, 2hourly, 30mins, 15mins, or immediate (when given)',
  MODIFY COLUMN `minute` tinyint(2) unsigned NOT NULL COMMENT 'The minute of the hour it runs (0-59)',
  MODIFY COLUMN `hour` tinyint(2) unsigned DEFAULT NULL COMMENT 'The hour of day for daily runs (0-23); NULL otherwise',
  MODIFY COLUMN `last_run` datetime DEFAULT NULL COMMENT 'When it last ran; a new schedule counts from when it was set',
  ALGORITHM = INSTANT;

ALTER TABLE `Player_notes`
  MODIFY COLUMN `seat_id` int(10) unsigned NOT NULL COMMENT 'The seat the note is about',
  MODIFY COLUMN `note` varchar(1000) NOT NULL COMMENT 'The note',
  MODIFY COLUMN `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When it was last saved',
  ALGORITHM = INSTANT;

ALTER TABLE `Players`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id (one holding of a seat)',
  MODIFY COLUMN `seat_id` int(10) unsigned NOT NULL COMMENT 'The seat held',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT 'The holder',
  ALGORITHM = INSTANT;

ALTER TABLE `Posts`
  COMMENT='A game thread''s BGG posts, as the post collector read them',
  MODIFY COLUMN `article_id` int(10) NOT NULL DEFAULT 0 COMMENT 'The BGG article id',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL DEFAULT 0 COMMENT 'The game whose thread it is in',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL DEFAULT 0 COMMENT 'Who posted it',
  MODIFY COLUMN `time_stamp` datetime NOT NULL COMMENT 'When it was posted (America/Chicago)',
  MODIFY COLUMN `text` mediumtext NOT NULL COMMENT 'The post''s text',
  MODIFY COLUMN `num_edits` int(3) NOT NULL DEFAULT 0 COMMENT 'How many times BGG says it was edited',
  ALGORITHM = INSTANT;

ALTER TABLE `Remember_tokens`
  COMMENT='Login tokens: the cookie holds the selector and the validator, the table its hash',
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT 'Whose login it is',
  MODIFY COLUMN `selector` binary(8) NOT NULL COMMENT 'Finds the row (the cookie''s first half)',
  MODIFY COLUMN `validator_hash` binary(32) NOT NULL COMMENT 'SHA-256 of the cookie''s second half',
  MODIFY COLUMN `persistent` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: Keep me logged in (a lasting cookie); 0: ends with the browser session',
  MODIFY COLUMN `expires` datetime NOT NULL COMMENT 'When the login ends',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was made',
  ALGORITHM = INSTANT;

ALTER TABLE `Roles`
  COMMENT='Role names for seats (Seats.role_id)',
  MODIFY COLUMN `id` int(2) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `type` varchar(50) NOT NULL DEFAULT '' COMMENT 'The role''s name',
  ALGORITHM = INSTANT;

ALTER TABLE `Schema_procedures`
  MODIFY COLUMN `name` varchar(64) NOT NULL COMMENT 'The routine''s name',
  MODIFY COLUMN `kind` enum('PROCEDURE','FUNCTION') NOT NULL COMMENT 'PROCEDURE or FUNCTION',
  MODIFY COLUMN `path` varchar(255) NOT NULL COMMENT 'Its file under sql/procedures/',
  MODIFY COLUMN `sha256` binary(32) NOT NULL COMMENT 'SHA-256 of its CREATE statement; a different file redeploys it',
  MODIFY COLUMN `deployed_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was last installed',
  ALGORITHM = INSTANT;

ALTER TABLE `Seat_vote_moves`
  MODIFY COLUMN `table_name` enum('Votes','Tally') NOT NULL COMMENT 'The table the row is in',
  ALGORITHM = INSTANT;

ALTER TABLE `Social_sites`
  COMMENT='Social sites players list themselves on',
  MODIFY COLUMN `id` smallint(4) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `site_name` varchar(200) NOT NULL COMMENT 'The site''s name',
  MODIFY COLUMN `url` varchar(200) DEFAULT NULL COMMENT 'The site''s address',
  MODIFY COLUMN `category` enum('Chatting','Gaming','Social Media','Personal','Other') NOT NULL COMMENT 'The group the site is listed under',
  MODIFY COLUMN `link` varchar(200) DEFAULT NULL COMMENT 'A player''s address on the site, with <userinfo> where their info goes',
  ALGORITHM = INSTANT;

ALTER TABLE `Social_users`
  COMMENT='Players'' names or addresses on social sites',
  MODIFY COLUMN `site_id` smallint(4) unsigned NOT NULL COMMENT 'The site',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `user_info` varchar(200) NOT NULL COMMENT 'Their name or address there',
  ALGORITHM = INSTANT;

ALTER TABLE `Stat_results`
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT 'The stat''s title',
  MODIFY COLUMN `row_count` int(10) unsigned NOT NULL DEFAULT 0 COMMENT 'How many rows it has',
  ALGORITHM = INSTANT;

ALTER TABLE `Stat_rows`
  MODIFY COLUMN `stat_id` smallint(5) unsigned NOT NULL COMMENT 'The stat',
  ALGORITHM = INSTANT;

ALTER TABLE `Stats`
  COMMENT='The old Fun Statistics: title and the query the old page ran; the rebuild uses stat_<id> procedures (Stat_results)',
  MODIFY COLUMN `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT 'The stat''s number',
  MODIFY COLUMN `title` varchar(100) NOT NULL DEFAULT 'Untitled' COMMENT 'The stat''s title',
  MODIFY COLUMN `sql` mediumtext NOT NULL COMMENT 'The old query',
  ALGORITHM = INSTANT;

ALTER TABLE `Tally`
  COMMENT='The vote tally, one row per vote standing or taken back; kept by trigger Votes_bi',
  MODIFY COLUMN `id` int(11) NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `day` int(11) NOT NULL COMMENT 'The game day',
  MODIFY COLUMN `votee` int(10) unsigned DEFAULT NULL COMMENT 'Who the vote is for; NULL when it isn''t for a player (see misc)',
  MODIFY COLUMN `voter` int(10) unsigned NOT NULL COMMENT 'Who voted',
  MODIFY COLUMN `vote_article` int(11) NOT NULL COMMENT 'The BGG post with the vote',
  MODIFY COLUMN `vote_count` int(11) NOT NULL COMMENT 'The vote''s number that day (1 for the first)',
  MODIFY COLUMN `unvote` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: the vote was taken back',
  MODIFY COLUMN `unvote_article` int(11) DEFAULT NULL COMMENT 'The post that took it back; NULL: none, or a seat handover closed it',
  MODIFY COLUMN `nightfall` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: the voter also voted nightfall',
  MODIFY COLUMN `nightfall_article` int(11) DEFAULT NULL COMMENT 'The post with the nightfall vote',
  MODIFY COLUMN `misc` varchar(50) DEFAULT NULL COMMENT 'The vote''s text when it isn''t for a player (nightfall, No Kill); '''' or NULL otherwise',
  ALGORITHM = INSTANT;

ALTER TABLE `Timezones`
  COMMENT='The time zones players choose in their profile (Bio.time_zone)',
  MODIFY COLUMN `zone` varchar(1) NOT NULL COMMENT 'The zone''s letter',
  MODIFY COLUMN `GMT` int(11) NOT NULL COMMENT 'Whole hours from GMT, standard time',
  MODIFY COLUMN `description` varchar(75) NOT NULL DEFAULT '' COMMENT 'The zone''s name and places',
  ALGORITHM = INSTANT;

ALTER TABLE `User_level_changes`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `from_level` tinyint(3) unsigned NOT NULL COMMENT 'The level before',
  MODIFY COLUMN `to_level` tinyint(3) unsigned NOT NULL COMMENT 'The level after',
  MODIFY COLUMN `changed_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it changed',
  ALGORITHM = INSTANT;

ALTER TABLE `User_levels`
  MODIFY COLUMN `id` tinyint(3) unsigned NOT NULL COMMENT 'The level',
  MODIFY COLUMN `name` varchar(20) NOT NULL COMMENT 'Its name',
  ALGORITHM = INSTANT;

ALTER TABLE `User_prefs`
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `prefs` longtext NOT NULL COMMENT 'Their saved choices, as JSON',
  MODIFY COLUMN `updated_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3) COMMENT 'When they were last saved',
  ALGORITHM = INSTANT;

ALTER TABLE `Users`
  COMMENT='Everyone with an account: their BGG name, password and level',
  MODIFY COLUMN `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id; 306 is Cassandra',
  MODIFY COLUMN `name` varchar(50) NOT NULL DEFAULT '' COMMENT 'Their BGG user name',
  MODIFY COLUMN `password` varchar(255) NOT NULL DEFAULT 'none' COMMENT 'The password hash; ''none'': no password yet',
  MODIFY COLUMN `level` tinyint(3) unsigned NOT NULL DEFAULT 3 COMMENT '1 admin, 2 staff, 3 player, 0 blocked (User_levels)',
  ALGORITHM = INSTANT;

ALTER TABLE `Vote_nicknames`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  ALGORITHM = INSTANT;

ALTER TABLE `Votes`
  COMMENT='Every vote action the vote scanner found in a game''s posts; trigger Votes_bi keeps Tally',
  MODIFY COLUMN `id` int(11) NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `article_id` int(11) NOT NULL COMMENT 'The BGG post it is in',
  MODIFY COLUMN `day` int(11) NOT NULL COMMENT 'The game day',
  MODIFY COLUMN `voter` int(10) unsigned NOT NULL COMMENT 'Who voted',
  MODIFY COLUMN `votee` int(10) unsigned DEFAULT NULL COMMENT 'Who the vote is for; NULL when it isn''t for a player (see misc)',
  MODIFY COLUMN `type` varchar(20) NOT NULL COMMENT 'vote or unvote',
  MODIFY COLUMN `misc` mediumtext DEFAULT NULL COMMENT 'The vote''s text when it isn''t for a player (nightfall, No Kill, unknown:<text>)',
  MODIFY COLUMN `valid` tinyint(1) NOT NULL DEFAULT 1 COMMENT '1: it counts; 0: it doesn''t (an edited post, an unknown name, a vote the game doesn''t allow)',
  MODIFY COLUMN `edited` tinyint(1) NOT NULL COMMENT '1: the post was edited',
  ALGORITHM = INSTANT;

ALTER TABLE `Wolfy_awards`
  COMMENT='The Wolfy Award categories',
  MODIFY COLUMN `id` int(2) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `award` varchar(50) NOT NULL COMMENT 'The award''s name',
  ALGORITHM = INSTANT;

ALTER TABLE `Wolfy_games`
  COMMENT='Wolfy Awards given to games',
  MODIFY COLUMN `award_id` int(2) unsigned NOT NULL COMMENT 'The award',
  MODIFY COLUMN `game_id` int(3) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `year` int(4) NOT NULL COMMENT 'The year it was for',
  MODIFY COLUMN `award_post` int(10) NOT NULL COMMENT 'The BGG article announcing it',
  ALGORITHM = INSTANT;

ALTER TABLE `Wolfy_players`
  COMMENT='Wolfy Awards given to players',
  MODIFY COLUMN `award_id` int(2) unsigned NOT NULL COMMENT 'The award',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `year` int(4) NOT NULL COMMENT 'The year it was for',
  MODIFY COLUMN `award_post` int(10) NOT NULL COMMENT 'The BGG article announcing it',
  ALGORITHM = INSTANT;

ALTER TABLE `Wotw`
  COMMENT='Wolf of the Week: one player each week',
  MODIFY COLUMN `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The week''s wolf',
  MODIFY COLUMN `num` int(3) NOT NULL COMMENT 'The week''s number',
  MODIFY COLUMN `start_date` date DEFAULT NULL COMMENT 'The week''s first day',
  MODIFY COLUMN `thread_id` int(11) NOT NULL COMMENT 'Its BGG thread',
  ALGORITHM = INSTANT;
