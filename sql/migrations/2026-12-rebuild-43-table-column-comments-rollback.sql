-- Rebuild migration 43 rollback: table and column comments.
--
-- Takes the comments migration 43 added off again (back to none).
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
-- Undoes: 2026-12-rebuild-43-table-column-comments.sql

ALTER TABLE `Auth_attempts`
  COMMENT='',
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `kind` enum('signup','password_sent','login_fail') NOT NULL COMMENT '',
  MODIFY COLUMN `name` varchar(50) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `ip` varbinary(16) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Auto_dusk`
  COMMENT='',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `mon` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `tue` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `wed` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `thu` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `fri` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `sat` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `sun` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Bgg_action_texts`
  MODIFY COLUMN `action_id` int(10) unsigned NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Bgg_actions`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) COMMENT '',
  MODIFY COLUMN `sent_at` datetime(3) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `attempts` smallint(5) unsigned NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `last_error` varchar(500) DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Bio`
  COMMENT='',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `CC_info`
  COMMENT='',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `claim_time` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  MODIFY COLUMN `challenger_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `type_error` enum('game','player') DEFAULT NULL COMMENT '',
  MODIFY COLUMN `desc_error` mediumtext DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `CC_players`
  COMMENT='',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `team` varchar(50) NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_mentions`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `message_id` int(10) unsigned NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_message_edits`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `message_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `replaced_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_messages`
  COMMENT='',
  MODIFY COLUMN `id` int(11) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `room_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `kind` enum('message','order','notice','broadcast') NOT NULL DEFAULT 'message' COMMENT '',
  MODIFY COLUMN `message` mediumtext NOT NULL COMMENT '',
  MODIFY COLUMN `post_time` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  MODIFY COLUMN `edited_at` datetime DEFAULT NULL COMMENT '',
  MODIFY COLUMN `hidden_at` datetime DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_reactions`
  MODIFY COLUMN `message_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `created_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_reads`
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `room_id` int(10) unsigned NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_rooms`
  COMMENT='',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `name` varchar(100) NOT NULL COMMENT '',
  MODIFY COLUMN `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off' COMMENT '',
  MODIFY COLUMN `max_post` int(11) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `remaining_post` int(11) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_thread_reads`
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `room_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `joined_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Chat_users`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `room_id` int(5) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `alias` varchar(50) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `secret` enum('on','') DEFAULT NULL COMMENT '',
  MODIFY COLUMN `last_view` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  MODIFY COLUMN `color` varchar(7) NOT NULL DEFAULT '#000000' COMMENT '',
  MODIFY COLUMN `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off' COMMENT '',
  MODIFY COLUMN `max_post` int(11) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `remaining_post` int(11) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `open` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  MODIFY COLUMN `close` datetime DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Exits`
  COMMENT='',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `name` varchar(100) NOT NULL COMMENT '',
  MODIFY COLUMN `travel_text` mediumtext DEFAULT NULL COMMENT '',
  MODIFY COLUMN `template_id` int(5) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `comment` mediumtext DEFAULT NULL COMMENT '',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Game_day_log`
  COMMENT='',
  MODIFY COLUMN `id` int(11) NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `phase` enum('day','night') NOT NULL DEFAULT 'night' COMMENT '',
  MODIFY COLUMN `day` int(11) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `change_time` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  MODIFY COLUMN `article_id` int(11) DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Game_orders`
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `desc` varchar(100) NOT NULL COMMENT '',
  MODIFY COLUMN `target_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `user_text` varchar(1000) NOT NULL COMMENT '',
  MODIFY COLUMN `cancel` smallint(1) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `day` int(2) NOT NULL COMMENT '',
  MODIFY COLUMN `last_updated` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Game_series`
  COMMENT='',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `name` varchar(50) NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Item_orders`
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `user_id` int(5) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `game_id` int(5) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `item_id` int(5) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `kind` enum('pickup','pass','drop') NOT NULL COMMENT '',
  MODIFY COLUMN `status` enum('active','canceled','processed') NOT NULL DEFAULT 'active' COMMENT '',
  MODIFY COLUMN `last_updated` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Item_templates`
  COMMENT='',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `name` varchar(100) NOT NULL COMMENT '',
  MODIFY COLUMN `description` mediumtext DEFAULT NULL COMMENT '',
  MODIFY COLUMN `visibility` enum('obvious','hide','conceal','invis') NOT NULL DEFAULT 'conceal' COMMENT '',
  MODIFY COLUMN `mobility` enum('fixed','heavy','mobile','nonphys') NOT NULL DEFAULT 'nonphys' COMMENT '',
  MODIFY COLUMN `room_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `room_alias` varchar(50) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `room_color` varchar(7) DEFAULT '#000000' COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Items`
  COMMENT='',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `template_id` int(5) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `name` varchar(100) NOT NULL COMMENT '',
  MODIFY COLUMN `description` mediumtext DEFAULT NULL COMMENT '',
  MODIFY COLUMN `visibility` enum('obvious','hide','conceal','invis') NOT NULL DEFAULT 'conceal' COMMENT '',
  MODIFY COLUMN `mobility` enum('fixed','heavy','mobile','nonphys') NOT NULL DEFAULT 'nonphys' COMMENT '',
  MODIFY COLUMN `room_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `room_alias` varchar(50) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `room_color` varchar(7) DEFAULT '#000000' COMMENT '',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Live_events`
  MODIFY COLUMN `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `room_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `message_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `order_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Loc_exits`
  COMMENT='',
  MODIFY COLUMN `loc_from_id` int(5) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `loc_to_id` int(5) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `exit_id` int(5) unsigned NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Locations`
  COMMENT='',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `name` varchar(60) NOT NULL COMMENT '',
  MODIFY COLUMN `description` mediumtext DEFAULT NULL COMMENT '',
  MODIFY COLUMN `comment` mediumtext DEFAULT NULL COMMENT '',
  MODIFY COLUMN `subgame_id` int(4) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `room_id` int(5) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  MODIFY COLUMN `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off' COMMENT '',
  MODIFY COLUMN `visibility` enum('None','Search','Full') NOT NULL DEFAULT 'Full' COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Misc_users`
  COMMENT='',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `google_calendar` mediumtext DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Moderators`
  COMMENT='',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `comment` mediumtext DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Move_orders`
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `user_id` int(4) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `exit_id` int(5) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `status` enum('active','canceled','processed') NOT NULL DEFAULT 'active' COMMENT '',
  MODIFY COLUMN `last_updated` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Physics_processing`
  COMMENT='',
  MODIFY COLUMN `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `type` enum('item','movement') NOT NULL COMMENT '',
  MODIFY COLUMN `frequency` enum('7daily','5daily','hourly','2hourly','30mins','15mins','immediate') NOT NULL COMMENT '',
  MODIFY COLUMN `minute` tinyint(2) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `hour` tinyint(2) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `last_run` datetime DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Player_notes`
  MODIFY COLUMN `seat_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `note` varchar(1000) NOT NULL COMMENT '',
  MODIFY COLUMN `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Players`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `seat_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Posts`
  COMMENT='',
  MODIFY COLUMN `article_id` int(10) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `time_stamp` datetime NOT NULL COMMENT '',
  MODIFY COLUMN `text` mediumtext NOT NULL COMMENT '',
  MODIFY COLUMN `num_edits` int(3) NOT NULL DEFAULT 0 COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Remember_tokens`
  COMMENT='',
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `selector` binary(8) NOT NULL COMMENT '',
  MODIFY COLUMN `validator_hash` binary(32) NOT NULL COMMENT '',
  MODIFY COLUMN `persistent` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `expires` datetime NOT NULL COMMENT '',
  MODIFY COLUMN `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Roles`
  COMMENT='',
  MODIFY COLUMN `id` int(2) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `type` varchar(50) NOT NULL DEFAULT '' COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Schema_procedures`
  MODIFY COLUMN `name` varchar(64) NOT NULL COMMENT '',
  MODIFY COLUMN `kind` enum('PROCEDURE','FUNCTION') NOT NULL COMMENT '',
  MODIFY COLUMN `path` varchar(255) NOT NULL COMMENT '',
  MODIFY COLUMN `sha256` binary(32) NOT NULL COMMENT '',
  MODIFY COLUMN `deployed_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Seat_vote_moves`
  MODIFY COLUMN `table_name` enum('Votes','Tally') NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Social_sites`
  COMMENT='',
  MODIFY COLUMN `id` smallint(4) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `site_name` varchar(200) NOT NULL COMMENT '',
  MODIFY COLUMN `url` varchar(200) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `category` enum('Chatting','Gaming','Social Media','Personal','Other') NOT NULL COMMENT '',
  MODIFY COLUMN `link` varchar(200) DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Social_users`
  COMMENT='',
  MODIFY COLUMN `site_id` smallint(4) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `user_info` varchar(200) NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Stat_results`
  MODIFY COLUMN `title` varchar(100) NOT NULL COMMENT '',
  MODIFY COLUMN `row_count` int(10) unsigned NOT NULL DEFAULT 0 COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Stat_rows`
  MODIFY COLUMN `stat_id` smallint(5) unsigned NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Stats`
  COMMENT='',
  MODIFY COLUMN `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `title` varchar(100) NOT NULL DEFAULT 'Untitled' COMMENT '',
  MODIFY COLUMN `sql` mediumtext NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Tally`
  COMMENT='',
  MODIFY COLUMN `id` int(11) NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `day` int(11) NOT NULL COMMENT '',
  MODIFY COLUMN `votee` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `voter` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `vote_article` int(11) NOT NULL COMMENT '',
  MODIFY COLUMN `vote_count` int(11) NOT NULL COMMENT '',
  MODIFY COLUMN `unvote` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `unvote_article` int(11) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `nightfall` tinyint(1) NOT NULL DEFAULT 0 COMMENT '',
  MODIFY COLUMN `nightfall_article` int(11) DEFAULT NULL COMMENT '',
  MODIFY COLUMN `misc` varchar(50) DEFAULT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Timezones`
  COMMENT='',
  MODIFY COLUMN `zone` varchar(1) NOT NULL COMMENT '',
  MODIFY COLUMN `GMT` int(11) NOT NULL COMMENT '',
  MODIFY COLUMN `description` varchar(75) NOT NULL DEFAULT '' COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `User_level_changes`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `from_level` tinyint(3) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `to_level` tinyint(3) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `changed_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `User_levels`
  MODIFY COLUMN `id` tinyint(3) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `name` varchar(20) NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `User_prefs`
  MODIFY COLUMN `user_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `prefs` longtext NOT NULL COMMENT '',
  MODIFY COLUMN `updated_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3) COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Users`
  COMMENT='',
  MODIFY COLUMN `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `name` varchar(50) NOT NULL DEFAULT '' COMMENT '',
  MODIFY COLUMN `password` varchar(255) NOT NULL DEFAULT 'none' COMMENT '',
  MODIFY COLUMN `level` tinyint(3) unsigned NOT NULL DEFAULT 3 COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Vote_nicknames`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Votes`
  COMMENT='',
  MODIFY COLUMN `id` int(11) NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `article_id` int(11) NOT NULL COMMENT '',
  MODIFY COLUMN `day` int(11) NOT NULL COMMENT '',
  MODIFY COLUMN `voter` int(10) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `votee` int(10) unsigned DEFAULT NULL COMMENT '',
  MODIFY COLUMN `type` varchar(20) NOT NULL COMMENT '',
  MODIFY COLUMN `misc` mediumtext DEFAULT NULL COMMENT '',
  MODIFY COLUMN `valid` tinyint(1) NOT NULL DEFAULT 1 COMMENT '',
  MODIFY COLUMN `edited` tinyint(1) NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Wolfy_awards`
  COMMENT='',
  MODIFY COLUMN `id` int(2) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `award` varchar(50) NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Wolfy_games`
  COMMENT='',
  MODIFY COLUMN `award_id` int(2) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `game_id` int(3) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `year` int(4) NOT NULL COMMENT '',
  MODIFY COLUMN `award_post` int(10) NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Wolfy_players`
  COMMENT='',
  MODIFY COLUMN `award_id` int(2) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `year` int(4) NOT NULL COMMENT '',
  MODIFY COLUMN `award_post` int(10) NOT NULL COMMENT '',
  ALGORITHM = INSTANT;

ALTER TABLE `Wotw`
  COMMENT='',
  MODIFY COLUMN `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT '',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT '',
  MODIFY COLUMN `num` int(3) NOT NULL COMMENT '',
  MODIFY COLUMN `start_date` date DEFAULT NULL COMMENT '',
  MODIFY COLUMN `thread_id` int(11) NOT NULL COMMENT '',
  ALGORITHM = INSTANT;
