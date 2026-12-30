-- MySQL dump 10.13  Distrib 5.5.62, for Linux (x86_64)
--
-- Host: cassandra-db.cmkhy6b9hsrs.us-east-1.rds.amazonaws.com    Database: werewolf
-- ------------------------------------------------------
-- Server version	5.6.40-log
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

-- Tables below name no character set, so they take the database's. Text is
-- utf8mb4 with the collation utf8mb4_uca1400_ai_ci (rebuild migration 02);
-- TEXT columns are MEDIUMTEXT, which holds as many characters as latin1 TEXT
-- did. No column is ASCII: login tokens are bytes and Auth_attempts.kind an
-- ENUM since rebuild migration 18.
ALTER DATABASE CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- The views run as cassy_owner (rebuild migration 45; before it, as the old
-- site's dbuser). sql/werewolf_accounts.sql creates that account after this
-- file, so loading the views gives a note that the definer doesn't exist yet.

-- Foreign keys (rebuild migration 16): every reference between tables has
-- one, named fk_<table>_<column>, ON DELETE RESTRICT and ON UPDATE RESTRICT.
-- FOREIGN_KEY_CHECKS=0 above lets a table name a parent defined further down.

--
-- Table structure for table `AM_roles`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `AM_roles` (
  `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `template_id` int(10) unsigned NOT NULL COMMENT 'The template',
  `role_id` int(2) unsigned NOT NULL COMMENT 'The role type (Roles)',
  `side` enum('Good','Evil','Other') NOT NULL COMMENT 'The role''s team',
  `game_action` enum('none','alive','dead','all') NOT NULL DEFAULT 'none' COMMENT 'Who the action may target (Seats.game_action)',
  `action_desc` enum('Kill','View','Guard','Protect','Block') DEFAULT NULL COMMENT 'The role''s action (Seats.ga_desc): Kill (with its group), View, Guard (bodyguard), Protect (martyr), Block (witch); NULL: none',
  `group_name` varchar(100) DEFAULT NULL COMMENT 'The order group and chat room shared with the same group''s roles; NULL: none',
  `n0_view_kind` enum('none','user_choice','random') NOT NULL DEFAULT 'none' COMMENT 'Night 0 view: none; user_choice (an ordinary View order on night 0); random (a random player, not of the roles in AM_role_lists n0_view_exclude nor a Tinker, when the template has random N0 views)',
  `view_hits_all` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: a view of any player is a hit; else the roles in AM_role_lists view_hits',
  `view_show` enum('role','side','named','text') DEFAULT NULL COMMENT 'What a view shows: role (the role, or "can not determine"), side (likewise), named (is / is not view_show_role_id), text (is / is not view_show_text); NULL: no view',
  `view_show_role_id` int(10) unsigned DEFAULT NULL COMMENT 'view_show named: the role a hit is shown as',
  `view_show_text` varchar(100) DEFAULT NULL COMMENT 'view_show text: the owner''s words for a hit',
  `reveal_kind` enum('none','role','side','both','text') NOT NULL DEFAULT 'role' COMMENT 'What the thread is told at this role''s death, when the template reveals: nothing, the role, the side, both, or reveal_text',
  `reveal_text` varchar(50) DEFAULT NULL COMMENT 'reveal_kind text: the owner''s words ("X was …")',
  `attribute` enum('Brutal','Tough','Tinker','White Hat') DEFAULT NULL COMMENT 'Brutal: takes a player with them at death; Tough: survives one kill; Tinker: views reversed; White Hat: revealed even when the template doesn''t reveal; NULL: none',
  `a_hidden` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: the player isn''t told of the attribute',
  `parity` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: counts with the wolves for parity',
  `promotion_parity` enum('yes','no') NOT NULL DEFAULT 'no' COMMENT 'yes: a promoted player keeps their own parity count; no: takes the new role''s',
  `require_role` tinyint(4) NOT NULL DEFAULT 1 COMMENT 'The player set (1, 2, …; AM_template.num_player_sets) the role is drawn from',
  PRIMARY KEY (`id`),
  KEY `fk_AM_roles_role_id` (`role_id`),
  KEY `fk_AM_roles_template_id` (`template_id`),
  KEY `fk_AM_roles_view_show_role_id` (`view_show_role_id`),
  CONSTRAINT `fk_AM_roles_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_AM_roles_template_id` FOREIGN KEY (`template_id`) REFERENCES `AM_template` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_AM_roles_view_show_role_id` FOREIGN KEY (`view_show_role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The roles of an automod template; lists in AM_role_lists (rebuild migration 39)';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `AM_role_lists`
-- (rebuild migration 39)
--

CREATE TABLE `AM_role_lists` (
  `am_role_id` int(10) unsigned NOT NULL COMMENT 'The template role the list belongs to',
  `list` enum('n0_knows','n0_view_exclude','view_hits','promotion') NOT NULL COMMENT 'n0_knows: learns at the start who holds these roles; n0_view_exclude: a random N0 view never falls on these; view_hits: a view of these is a hit; promotion: takes over the role of a dead player of these',
  `role_id` int(10) unsigned NOT NULL COMMENT 'A role (Roles.id) in the list',
  PRIMARY KEY (`am_role_id`,`list`,`role_id`),
  KEY `fk_AM_role_lists_role_id` (`role_id`),
  CONSTRAINT `fk_AM_role_lists_am_role_id` FOREIGN KEY (`am_role_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_AM_role_lists_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The role lists of an automod template role, one row per role (rebuild migration 39)';

--
-- Table structure for table `AM_game_log`
-- (rebuild migration 39)
--

CREATE TABLE `AM_game_log` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  `logged_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) COMMENT 'When (US Central)',
  `step` varchar(30) NOT NULL COMMENT 'The engine step that wrote it (start, dawn, dusk, daykill, …)',
  `message` varchar(1000) NOT NULL COMMENT 'What automod did and why',
  PRIMARY KEY (`id`),
  KEY `AM_game_log_game` (`game_id`,`id`),
  CONSTRAINT `fk_AM_game_log_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='What automod did in each game, for the admin page (rebuild migration 39; replaces the zCassyDebug rooms)';

--
-- Table structure for table `AM_template`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `AM_template` (
  `id` int(2) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `owner_id` int(10) unsigned NOT NULL COMMENT 'The player who made it (only they and admins change it)',
  `name` varchar(80) NOT NULL COMMENT 'The template''s name',
  `description` mediumtext NOT NULL COMMENT 'What the template is about, shown in the list',
  `ruleset` mediumtext NOT NULL DEFAULT '' COMMENT 'The rules post (BBCode) Cassandra puts at the head of each game; {{dusk}}, {{dawn}} and {{tiebreaker}} are filled in',
  `num_players` int(2) NOT NULL COMMENT 'How many players a game needs',
  `num_player_sets` varchar(50) NOT NULL DEFAULT '0' COMMENT 'How many roles are drawn from each player set, comma-separated ("7,1,1"); they add up to num_players',
  `role_reveal` enum('yes','no') NOT NULL DEFAULT 'yes' COMMENT 'If changed edit "expand_role_reveal" in edit_functions.php',
  `random_n0` enum('yes','no') NOT NULL DEFAULT 'yes' COMMENT 'yes: night 0 views are random (roles whose n0_view_kind is random)',
  `priest_type` enum('none','choose','daykill','all','passive') NOT NULL DEFAULT 'none' COMMENT 'none; choose (the priest views a dead player); daykill (gets the day kill victims'' views); all (also the night kill victims''); passive (roles are revealed while a priest lives)',
  `random_tinker` tinyint(1) NOT NULL DEFAULT '0' COMMENT '0=false, 1=true',
  `random_whitehat` tinyint(1) NOT NULL DEFAULT '0' COMMENT '0=false, 1=true',
  `mode` enum('Edit','Test','Active') NOT NULL DEFAULT 'Edit' COMMENT 'Edit: being changed; Test: its owner (and admins) may start games; Active: anyone may',
  PRIMARY KEY (`id`),
  KEY `fk_AM_template_owner_id` (`owner_id`),
  CONSTRAINT `fk_AM_template_owner_id` FOREIGN KEY (`owner_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Automod templates: the rules Cassandra moderates a game by (rebuild migration 39)';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Auth_attempts`
-- (sign-up cooldown; see sql/migrations/2026-12-auth-attempts.sql)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Auth_attempts` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `kind` enum('signup','password_sent','login_fail') NOT NULL COMMENT 'signup: an account was made; password_sent: a password went out by GeekMail; login_fail: a wrong password',
  `name` varchar(50) DEFAULT NULL COMMENT 'The user name it was for',
  `ip` varbinary(16) DEFAULT NULL COMMENT 'The client''s address (INET6_ATON form; IPv4 or IPv6)',
  `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it happened',
  PRIMARY KEY (`id`),
  KEY `kind_name` (`kind`,`name`,`created`),
  KEY `kind_ip` (`kind`,`ip`,`created`),
  KEY `created` (`created`)
) ENGINE=InnoDB COMMENT='Sign-ups, sent passwords and failed logins, for the sign-up cooldown and the login limit';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Auto_dusk`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Auto_dusk` (
  `game_id` int(10) unsigned NOT NULL COMMENT 'The game (one row per game)',
  `mon` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: a dusk may fall on Monday',
  `tue` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: a dusk may fall on Tuesday',
  `wed` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: a dusk may fall on Wednesday',
  `thu` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: a dusk may fall on Thursday',
  `fri` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: a dusk may fall on Friday',
  `sat` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: a dusk may fall on Saturday',
  `sun` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: a dusk may fall on Sunday',
  PRIMARY KEY (`game_id`),
  CONSTRAINT `fk_Auto_dusk_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The weekdays a Standard game''s dusk may fall on; no row: any day';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Bgg_actions`
-- (rebuild migration 30)
--

CREATE TABLE `Bgg_actions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `kind` enum('player_list','game_canceled','vote_counter_rules','thread_replacement_wanted','thread_replacement_withdrawn',
              'mail_player_joined','mail_player_left','mail_replacement_wanted','mail_replacement_withdrawn','password_geekmail',
              'thread_player_replaced','mail_player_replaced',
              'thread_text','mail_players_text','mail_user_text','thread_create') NOT NULL
    COMMENT 'What to tell BGG; the jobs service writes the text when it sends (the *_text kinds and thread_create: Bgg_action_texts)',
  `game_id` int(10) unsigned DEFAULT NULL COMMENT 'The game it is about, if any',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat it is about, if any (a replacement or handover)',
  `user_id` int(10) unsigned DEFAULT NULL COMMENT 'The player it is about (who joined, left or asks to be replaced; whose password)',
  `requested_by` int(10) unsigned DEFAULT NULL COMMENT 'Who did what caused it; NULL for the jobs service',
  `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) COMMENT 'When it was recorded',
  `next_try_at` datetime(3) DEFAULT NULL COMMENT 'After a failure: not before this; NULL: now',
  `sending_at` datetime(3) DEFAULT NULL COMMENT 'Set just before the BGG call; with sent_at NULL the result is unknown and it is never resent by itself',
  `sent_at` datetime(3) DEFAULT NULL COMMENT 'When BGG took it; NULL: not sent yet',
  `gave_up_at` datetime(3) DEFAULT NULL COMMENT 'Stopped after too many failures; kept for an admin to see',
  `attempts` smallint(5) unsigned NOT NULL DEFAULT 0 COMMENT 'How many times sending was tried',
  `last_error` varchar(500) DEFAULT NULL COMMENT 'What went wrong the last time, for an admin',
  `result_post_id` int(11) DEFAULT NULL COMMENT 'The BGG post a reply made',
  `pending_player_list` int(10) unsigned GENERATED ALWAYS AS (IF(`kind` = 'player_list' AND `sending_at` IS NULL AND `gave_up_at` IS NULL, `game_id`, NULL)) STORED
    COMMENT 'The game, while its player-list edit waits; unique, so one waits per game',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Bgg_actions_pending_player_list` (`pending_player_list`),
  KEY `Bgg_actions_to_send` (`sent_at`, `gave_up_at`, `created_at`),
  KEY `fk_Bgg_actions_game_id` (`game_id`),
  KEY `fk_Bgg_actions_seat_id` (`seat_id`),
  KEY `fk_Bgg_actions_user_id` (`user_id`),
  KEY `fk_Bgg_actions_requested_by` (`requested_by`),
  CONSTRAINT `fk_Bgg_actions_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Bgg_actions_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Bgg_actions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Bgg_actions_requested_by` FOREIGN KEY (`requested_by`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Bgg_actions_sent` CHECK (`sent_at` IS NULL OR `sending_at` IS NOT NULL)
) COMMENT='What to tell BGG (posts, GeekMail), ids only; sent by the jobs service; rebuild migration 30';

CREATE TABLE `Bgg_action_texts` (
  `action_id` int(10) unsigned NOT NULL COMMENT 'The outbox row (Bgg_actions.id) this text belongs to',
  `subject` varchar(250) DEFAULT NULL COMMENT 'A GeekMail''s or a new thread''s subject; NULL for a reply',
  `body` mediumtext NOT NULL COMMENT 'BGG markup, as it will be sent',
  PRIMARY KEY (`action_id`),
  CONSTRAINT `fk_Bgg_action_texts_action_id` FOREIGN KEY (`action_id`) REFERENCES `Bgg_actions` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) COMMENT='The stored text of an outbox row (rebuild migration 40)';

--
-- Table structure for table `Bio`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Bio` (
  `user_id` int(3) unsigned NOT NULL COMMENT 'The player (one profile each)',
  `avatar` varchar(60) DEFAULT NULL COMMENT 'BGG Avatar',
  `rl_name` varchar(50) DEFAULT NULL COMMENT 'Real Life Name',
  `email_addr` varchar(50) DEFAULT NULL COMMENT 'E-mail Address',
  `twitter_name` varchar(50) DEFAULT NULL COMMENT 'Twitter Name',
  `name_origin` mediumtext COMMENT 'Origin of Username',
  `b_date` date DEFAULT NULL COMMENT 'Birthday',
  `gender` enum('M','F') DEFAULT NULL COMMENT 'Gender',
  `location` varchar(200) DEFAULT NULL COMMENT 'Location',
  `time_zone` varchar(1) DEFAULT NULL COMMENT 'Time Zone',
  `mbti` mediumtext COMMENT '<a href=''http://en.wikipedia.org/wiki/MBTI''>MBTI</a>',
  `free_hours` mediumtext COMMENT 'Typical Hours to Play WW',
  `job` mediumtext COMMENT 'Job',
  `family` mediumtext COMMENT 'Family',
  `religion` mediumtext COMMENT 'Religion',
  `max_messages` int(11) NOT NULL DEFAULT '50' COMMENT 'Max New Chat Posts (0=All)',
  `comments` mediumtext COMMENT 'Anything Else',
  `chat_color` varchar(7) DEFAULT '#000000' COMMENT 'Chat Color Preference',
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_Bio_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Bio_chat_color` CHECK (`chat_color` IS NULL OR CAST(`chat_color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$')
) COMMENT='Each player''s profile; the old profile page shows the column comments as its field labels';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `CC_info`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `CC_info` (
  `game_id` int(10) unsigned NOT NULL COMMENT 'The claimed game',
  `user_id` int(10) unsigned NOT NULL COMMENT 'Who claimed it',
  `claim_time` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When they claimed it',
  `challenger_id` int(10) unsigned DEFAULT NULL COMMENT 'Who challenged the claim, if anyone',
  `type_error` enum('game','player') DEFAULT NULL COMMENT 'What the challenge said was wrong: the game or a player',
  `desc_error` mediumtext COMMENT 'The challenger''s description of the error',
  PRIMARY KEY (`game_id`),
  KEY `fk_CC_info_challenger_id` (`challenger_id`),
  KEY `fk_CC_info_user_id` (`user_id`),
  CONSTRAINT `fk_CC_info_challenger_id` FOREIGN KEY (`challenger_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_CC_info_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_CC_info_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Cassandra Competition (2007) claims: a player claimed a game to complete its records; kept as history';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `CC_players`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `CC_players` (
  `user_id` int(10) unsigned NOT NULL COMMENT 'The player',
  `team` varchar(50) NOT NULL COMMENT 'Their team''s name',
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_CC_players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Cassandra Competition (2007) teams; kept as history';
/*!40101 SET character_set_client = @saved_cs_client */;


--
-- Table structure for table `Chat_former_places`
-- (2026-12-chat-former-places.sql)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Chat_former_places` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `room_id` int(5) unsigned NOT NULL COMMENT 'The room',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat whose place was removed; NULL for a person''s own place',
  `user_id` int(3) unsigned DEFAULT NULL COMMENT 'The person whose own place was removed; NULL for a seat''s place',
  `alias` varchar(50) DEFAULT NULL COMMENT 'The name the place posted under; NULL: the user name',
  `color` varchar(7) NOT NULL DEFAULT '#000000' COMMENT 'The color of the place''s name in the room (#rrggbb)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Chat_former_places_room_seat` (`room_id`,`seat_id`),
  UNIQUE KEY `Chat_former_places_room_user` (`room_id`,`user_id`),
  KEY `fk_Chat_former_places_seat_id` (`seat_id`),
  KEY `fk_Chat_former_places_user_id` (`user_id`),
  CONSTRAINT `fk_Chat_former_places_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_former_places_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_former_places_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Chat_former_places_place` CHECK ((`seat_id` is null) <> (`user_id` is null)),
  CONSTRAINT `chk_Chat_former_places_color` CHECK (CAST(`color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$')
) COMMENT='The alias and color of removed chat places, so their old messages keep them';
/*!40101 SET character_set_client = @saved_cs_client */;


--
-- Table structure for table `Chat_messages`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Chat_messages` (
  `id` int(11) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `room_id` int(10) unsigned NOT NULL COMMENT 'The room it was posted in',
  `user_id` int(10) unsigned NOT NULL COMMENT 'Who typed it (never rewritten); 306 for Cassandra',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat it was posted from; NULL from a moderator, someone else or Cassandra',
  `client_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT 'Made by the app; a resend with the same id returns the first copy',
  `kind` enum('message','order','notice','broadcast') NOT NULL DEFAULT 'message' COMMENT 'message: a player''s or moderator''s line; order: a game or physics order; notice: from Cassandra; broadcast: a moderator''s line sent to many rooms',
  `message` mediumtext NOT NULL COMMENT 'The line as stored: HTML from the chat markup, cleaned',
  `post_time` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was posted (America/Chicago)',
  `reply_to_id` int(10) unsigned DEFAULT NULL COMMENT 'A quoted message in the same room',
  `thread_root_id` int(10) unsigned DEFAULT NULL COMMENT 'The thread this reply belongs to; NULL in the main flow',
  `edited_at` datetime DEFAULT NULL COMMENT 'When it was last edited; NULL: never (earlier versions in Chat_message_edits)',
  `hidden_by` int(10) unsigned DEFAULT NULL COMMENT 'The moderator who hid it',
  `hidden_at` datetime DEFAULT NULL COMMENT 'When a moderator hid it; NULL: shown',
  `is_root` tinyint(3) unsigned GENERATED ALWAYS AS (if(`thread_root_id` is null,1,NULL)) STORED COMMENT '1 in the main flow (for fk_Chat_messages_thread)',
  `is_reply` tinyint(3) unsigned GENERATED ALWAYS AS (if(`thread_root_id` is null,NULL,1)) STORED COMMENT '1 for a thread reply (for fk_Chat_messages_thread)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Chat_messages_client_id` (`user_id`,`client_id`),
  UNIQUE KEY `Chat_messages_id_room_root` (`id`,`room_id`,`is_root`),
  KEY `Chat_messages_room_id_idx` (`room_id`,`post_time`),
  KEY `Chat_messages_user_id_idx` (`user_id`),
  KEY `Chat_messages_flow` (`room_id`,`thread_root_id`,`id`),
  KEY `fk_Chat_messages_seat_id` (`seat_id`),
  KEY `fk_Chat_messages_thread` (`thread_root_id`,`room_id`,`is_reply`),
  KEY `fk_Chat_messages_reply_to` (`reply_to_id`,`room_id`),
  KEY `fk_Chat_messages_hidden_by` (`hidden_by`),
  CONSTRAINT `fk_Chat_messages_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_messages_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_messages_thread` FOREIGN KEY (`thread_root_id`, `room_id`, `is_reply`) REFERENCES `Chat_messages` (`id`, `room_id`, `is_root`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_messages_reply_to` FOREIGN KEY (`reply_to_id`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_messages_hidden_by` FOREIGN KEY (`hidden_by`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_messages_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Chat_messages_hidden` CHECK ((`hidden_by` is null) = (`hidden_at` is null))
) COMMENT='Chat lines in a game''s rooms: messages, order lines, Cassandra''s notices and moderator broadcasts';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Chat_message_edits`
-- (earlier versions of edited messages; rebuild migration 21)
--

CREATE TABLE `Chat_message_edits` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `message_id` int(10) unsigned NOT NULL COMMENT 'The edited message',
  `message` mediumtext NOT NULL COMMENT 'The text before this edit',
  `replaced_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When this version was replaced',
  PRIMARY KEY (`id`),
  KEY `fk_Chat_message_edits_message_id` (`message_id`,`id`),
  CONSTRAINT `fk_Chat_message_edits_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Earlier versions of edited chat messages; rebuild migration 21';

--
-- Table structure for table `Chat_mentions`
-- (rebuild migration 21)
--

CREATE TABLE `Chat_mentions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `message_id` int(10) unsigned NOT NULL COMMENT 'The message that mentions them',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'A mentioned seat: whoever holds it is told',
  `user_id` int(10) unsigned DEFAULT NULL COMMENT 'A mentioned person (a moderator or someone else in the room)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Chat_mentions_seat` (`message_id`,`seat_id`),
  UNIQUE KEY `Chat_mentions_user` (`message_id`,`user_id`),
  KEY `fk_Chat_mentions_seat_id` (`seat_id`),
  KEY `fk_Chat_mentions_user_id` (`user_id`),
  CONSTRAINT `chk_Chat_mentions_one` CHECK ((`seat_id` is null) <> (`user_id` is null)),
  CONSTRAINT `fk_Chat_mentions_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_mentions_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_mentions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The seat or person each chat message mentions; rebuild migration 21';

--
-- Table structure for table `Chat_reactions`
-- (rebuild migration 21)
--

CREATE TABLE `Chat_reactions` (
  `message_id` int(10) unsigned NOT NULL COMMENT 'The message reacted to',
  `user_id` int(10) unsigned NOT NULL COMMENT 'Who reacted',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat they reacted from (shown under the room''s name for it); NULL from a moderator or someone else',
  `emoji` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'Compared byte for byte: emoji that a collation would call equal stay apart',
  `created_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When they reacted',
  PRIMARY KEY (`message_id`,`user_id`,`emoji`),
  KEY `fk_Chat_reactions_user_id` (`user_id`),
  KEY `fk_Chat_reactions_seat_id` (`seat_id`),
  CONSTRAINT `fk_Chat_reactions_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_reactions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_reactions_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Emoji reactions to chat messages; rebuild migration 21';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Chat_reads`
-- (how far each person has read each room; rebuild migration 21)
--

CREATE TABLE `Chat_reads` (
  `user_id` int(10) unsigned NOT NULL COMMENT 'The reader',
  `room_id` int(10) unsigned NOT NULL COMMENT 'The room',
  `last_read_id` int(10) unsigned NOT NULL COMMENT 'The newest main-flow message read',
  PRIMARY KEY (`user_id`,`room_id`),
  KEY `fk_Chat_reads_last_read_id` (`last_read_id`,`room_id`),
  CONSTRAINT `fk_Chat_reads_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_reads_last_read_id` FOREIGN KEY (`last_read_id`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='How far each person has read each chat room (rebuild migration 21); no row: nothing yet';

--
-- Table structure for table `Chat_rooms`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Chat_rooms` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game the room belongs to',
  `name` varchar(100) NOT NULL COMMENT 'The room''s name',
  `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off' COMMENT 'Off; On (green: a reset or the dawn reset lifts it); Secure (red: only a moderator lifts it)',
  `max_post` int(11) DEFAULT NULL COMMENT 'Posts allowed between resets for the whole room; NULL: no limit',
  `remaining_post` int(11) DEFAULT NULL COMMENT 'Posts left until the next reset; at 0 the room locks (trigger Chat_rooms_bu)',
  `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When the room was made',
  PRIMARY KEY (`id`),
  KEY `Chat_room_game_id_idx` (`game_id`),
  CONSTRAINT `fk_Chat_rooms_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='A game''s chat rooms; who is in each is Chat_users';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Chat_users`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Chat_users` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id (a place)',
  `room_id` int(5) unsigned NOT NULL COMMENT 'The room',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat this place belongs to (whoever holds it); NULL for a person''s own place',
  `user_id` int(3) unsigned DEFAULT NULL COMMENT 'The person this place belongs to; NULL for a seat''s place',
  `alias` varchar(50) DEFAULT NULL COMMENT 'The name the place posts under; NULL: the user name',
  `color` varchar(7) NOT NULL DEFAULT '#000000' COMMENT 'The color of the place''s name in the room (#rrggbb)',
  `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off' COMMENT 'Off; On (a reset lifts it); Secure (only a moderator lifts it)',
  `max_post` int(11) DEFAULT NULL COMMENT 'Posts this place may make between resets; NULL: no limit',
  `remaining_post` int(11) DEFAULT NULL COMMENT 'Posts left until the next reset; at 0 the place locks (trigger Chat_users_bu)',
  `open` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'The start of the place''s read window',
  `close` datetime DEFAULT NULL COMMENT 'The end of the read window; NULL: still open',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Chat_users_room_seat` (`room_id`,`seat_id`),
  UNIQUE KEY `Chat_users_room_user` (`room_id`,`user_id`),
  KEY `fk_Chat_users_room_id` (`room_id`),
  KEY `fk_Chat_users_user_id` (`user_id`),
  KEY `fk_Chat_users_seat_id` (`seat_id`),
  CONSTRAINT `fk_Chat_users_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_users_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_users_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Chat_users_place` CHECK ((`seat_id` is null) <> (`user_id` is null)),
  CONSTRAINT `chk_Chat_users_color` CHECK (CAST(`color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$')
) COMMENT='Chat room places: a seat''s (whoever holds it) or a person''s; rebuild migration 21';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Chat_thread_reads`
-- (rebuild migration 21)
--

CREATE TABLE `Chat_thread_reads` (
  `user_id` int(10) unsigned NOT NULL COMMENT 'The reader',
  `root_id` int(10) unsigned NOT NULL COMMENT 'The message that starts the thread',
  `room_id` int(10) unsigned NOT NULL COMMENT 'The thread''s room',
  `is_root` tinyint(3) unsigned GENERATED ALWAYS AS (1) STORED COMMENT 'For the key to the root (it must be in the main flow)',
  `last_read_id` int(10) unsigned DEFAULT NULL COMMENT 'The newest reply read; NULL: none',
  `joined_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When they joined the thread',
  PRIMARY KEY (`user_id`,`root_id`),
  KEY `fk_Chat_thread_reads_root` (`root_id`,`room_id`,`is_root`),
  KEY `fk_Chat_thread_reads_last_read_id` (`last_read_id`,`room_id`),
  CONSTRAINT `fk_Chat_thread_reads_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_thread_reads_root` FOREIGN KEY (`root_id`, `room_id`, `is_root`) REFERENCES `Chat_messages` (`id`, `room_id`, `is_root`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_thread_reads_last_read_id` FOREIGN KEY (`last_read_id`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The chat threads each user is in, and how far they have read; rebuild migration 21';

--
-- Table structure for table `Exits`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Exits` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `name` varchar(100) NOT NULL COMMENT 'The exit''s name, as players see it',
  `travel_text` mediumtext COMMENT 'Sent to the seat''s mod chat when it goes through',
  `template_id` int(5) unsigned DEFAULT NULL COMMENT 'The key: a seat needs an item of this template to pass; NULL: no key',
  `comment` mediumtext COMMENT 'The moderators'' own note',
  `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was made',
  PRIMARY KEY (`id`),
  KEY `fk_Exits_game_id` (`game_id`),
  KEY `fk_Exits_template_id` (`template_id`),
  CONSTRAINT `fk_Exits_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Exits_template_id` FOREIGN KEY (`template_id`) REFERENCES `Item_templates` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Physics: a game''s exits; Loc_exits says which locations each leads between';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Former_moderators`
-- (2026-12-former-moderators.sql)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Former_moderators` (
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `user_id` int(3) unsigned NOT NULL COMMENT 'The former moderator',
  PRIMARY KEY (`game_id`,`user_id`),
  KEY `Former_moderators_user_id_idx` (`user_id`),
  CONSTRAINT `fk_Former_moderators_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Former_moderators_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Who was taken off a game''s moderator list: they can''t become its guests or players';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Game_day_log`
-- (when each phase began; see sql/migrations/2026-12-game-day-log.sql)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Game_day_log` (
  `id` int(11) NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  `phase` enum('day','night') NOT NULL DEFAULT 'night' COMMENT 'day or night',
  `day` int(11) NOT NULL DEFAULT '0' COMMENT 'The game day it belongs to',
  `change_time` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When the phase began (America/Chicago, like Posts.time_stamp)',
  `article_id` int(11) DEFAULT NULL COMMENT 'The moderator''s dawn or dusk post; NULL when set by hand on the game page',
  PRIMARY KEY (`id`),
  UNIQUE KEY `game_phase_day` (`game_id`,`phase`,`day`),
  KEY `fk_Game_day_log_article_id` (`article_id`),
  CONSTRAINT `fk_Game_day_log_article_id` FOREIGN KEY (`article_id`) REFERENCES `Posts` (`article_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Game_day_log_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='When each phase of a game began: one row per game, phase and day; the first time logged is kept';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Game_orders`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Game_orders` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `user_id` int(10) unsigned NOT NULL COMMENT 'Who typed it',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat that gave the order (whoever holds it); NULL only for some old orders',
  `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  `desc` varchar(100) NOT NULL COMMENT 'The action''s name, as the seat''s actions list it',
  `target_id` int(10) unsigned DEFAULT NULL COMMENT 'The person targeted; NULL: none, or the day kill victim (target_daykill)',
  `target_daykill` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'The target is today''s day kill victim (target_id is then NULL)',
  `user_text` varchar(1000) NOT NULL COMMENT 'The note with the order (cleaned HTML); '''' for none',
  `cancel` smallint(1) DEFAULT NULL COMMENT 'NULL: an order; 2: a cancel of the order that counted, repeating its target and note; 1: an old-style cancel',
  `day` int(2) NOT NULL COMMENT 'The game day it was given on',
  `last_updated` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT 'When it was given',
  PRIMARY KEY (`id`),
  KEY `game_id` (`game_id`,`user_id`),
  KEY `fk_Game_orders_target_id` (`target_id`),
  KEY `fk_Game_orders_user_id` (`user_id`),
  KEY `Game_orders_game_day_seat` (`game_id`,`day`,`seat_id`),
  KEY `fk_Game_orders_seat` (`seat_id`,`game_id`),
  CONSTRAINT `fk_Game_orders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Game_orders_seat` FOREIGN KEY (`seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Game_orders_target_id` FOREIGN KEY (`target_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Game_orders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Game_orders_target` CHECK (NOT (`target_daykill` AND `target_id` IS NOT NULL))
) COMMENT='Game orders; seat_id and target_daykill: rebuild migration 23';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Game_series`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Game_series` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `name` varchar(50) NOT NULL COMMENT 'The series'' name',
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) COMMENT='Game series names; kept for a future feature (Games.series_id)';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Games`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Games` (
  `id` int(4) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `number` int(4) DEFAULT NULL COMMENT 'The game''s number on the site, given when it starts (trigger Games_bu); NULL until then',
  `start_date` datetime DEFAULT NULL COMMENT 'When the game starts (or started)',
  `end_date` datetime DEFAULT NULL COMMENT 'When the game finished; stamped by trigger Games_bu',
  `title` varchar(200) NOT NULL DEFAULT '' COMMENT 'The game''s name',
  `status` enum('Finished','In Progress','Sign-up','Sub-Thread','Unknown','Canceled') NOT NULL DEFAULT 'In Progress' COMMENT 'Sign-up, In Progress, Finished or Canceled; Sub-Thread for a game''s side threads; Unknown for some old games',
  `winner` enum('','Evil','Good','Other') NOT NULL DEFAULT '' COMMENT 'The side that won; empty until the game is Finished',
  `thread_id` int(7) DEFAULT NULL COMMENT 'The game''s BGG thread; NULL: none yet',
  `parent_game_id` int(10) unsigned DEFAULT NULL COMMENT 'A sub-thread''s main game; NULL for a main game',
  `description` mediumtext COMMENT 'The moderator''s description (HTML, cleaned on the way in and out)',
  `swf` enum('Yes','No') NOT NULL DEFAULT 'No' COMMENT 'Used to specify that the game starts when full',
  `aprox_length` int(11) DEFAULT NULL COMMENT 'The expected length in days (7, 14 or 21)',
  `max_players` int(11) DEFAULT NULL COMMENT 'How many seats sign-up fills; NULL: no limit',
  `player_list_id` int(11) DEFAULT NULL COMMENT 'The BGG post (article id) with the player list, which Cassandra edits during sign-up',
  `complex` enum('Newbie','Low','Medium','High','Extreme','Kima') NOT NULL DEFAULT 'Medium' COMMENT 'How complex the game is, for players choosing one (Newbie to Kima)',
  `phase` enum('day','night') NOT NULL DEFAULT 'night' COMMENT 'The phase now: day or night',
  `day` int(11) NOT NULL DEFAULT '0' COMMENT 'The day number now (0 before day 1)',
  `game_order` enum('off','on') NOT NULL DEFAULT 'off' COMMENT 'on: the moderator has set up game orders',
  `auto_vt` enum('No','lhv','lhlv') NOT NULL DEFAULT 'No' COMMENT 'The vote counter: No (off), or its tie-breaker: lhv (longest held vote) or lhlv (longest held last vote)',
  `allow_nightfall` enum('Yes','No') NOT NULL DEFAULT 'Yes' COMMENT 'Yes: players may vote for nightfall',
  `allow_nolynch` enum('Yes','No') NOT NULL DEFAULT 'Yes' COMMENT 'Yes: players may vote for no day kill',
  `vote_by_alias` enum('No','Yes') NOT NULL DEFAULT 'No' COMMENT 'Yes: votes name aliases, not players',
  `phys_by_alias` enum('No','Yes') NOT NULL DEFAULT 'No' COMMENT 'Yes: physics names aliases, not players',
  `alias_display` enum('None','Private','Public') NOT NULL DEFAULT 'None' COMMENT 'Who sees the aliases: None (no aliases), Private (editors, the seat''s holders, everyone once Finished) or Public (everyone)',
  `updated_tally` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: a vote tally post is due (the collector posts it)',
  `votes_scanned_to` int(11) DEFAULT NULL COMMENT 'The last post (Posts.article_id) the vote scanner has read; NULL: none yet',
  `posts_collected_at` datetime DEFAULT NULL COMMENT 'When the collector last fetched the thread. Running game: NULL = collect now. Stopped game: a time = collect one last time',
  `tally_recount_at` datetime DEFAULT NULL COMMENT 'When a moderator last asked for a recount and tally post (at most one a minute); NULL: never',
  `dawn_chat_reset` enum('No','Yes') NOT NULL DEFAULT 'No' COMMENT 'Yes: each dawn lifts the On locks and resets the post limits in the game''s rooms',
  `missing_hr` int(3) DEFAULT NULL COMMENT 'moderator will be notified if a player hasn''t posted in x amount of hours',
  `deadline_speed` enum('Standard','Fast') NOT NULL DEFAULT 'Standard' COMMENT 'If Standard then lynch_time and na_deadline should be set, if Fast then day_lenght and night_length should be set',
  `lynch_time` time DEFAULT NULL COMMENT 'Standard games: the dusk deadline, a BGG clock time',
  `na_deadline` time DEFAULT NULL COMMENT 'Standard games: the dawn deadline (night actions due), a BGG clock time',
  `day_length` time DEFAULT NULL COMMENT 'Fast games: how long each day lasts',
  `night_length` time DEFAULT NULL COMMENT 'Fast games: how long each night lasts',
  `auto_deadline` time DEFAULT NULL COMMENT 'if this is set dawn and dusk will be automatically posted by cassy.  This time is the mimimum length that day should last on day1 and if there is a delay posting a deadline.',
  `automod_id` int(10) unsigned DEFAULT NULL COMMENT 'Automod: the template the game runs on; NULL: not an automod game',
  `automod_state` enum('signup','night0','night','dawn_wait','day','dusk_wait','daykill_wait','finished') DEFAULT NULL COMMENT 'Where automod is in the game (docs/rebuild/automod-plan.md); NULL: not an automod game',
  `automod_wait_action_id` int(10) unsigned DEFAULT NULL COMMENT 'Automod: the outbox post (Bgg_actions) the game waits for: sent, and read by the vote scanner',
  `automod_phase_change` datetime DEFAULT NULL COMMENT 'Automod: when the current phase began (Fast games time their deadlines from it)',
  `automod_nextdeadline` datetime DEFAULT NULL COMMENT 'used by any game with auto dawn/dusk selected to indicate when the next one should be posted.',
  `automod_weekend` tinyint(1) DEFAULT NULL COMMENT 'Automod: 1 runs over weekends; NULL: no deadline falls on Saturday or Sunday (US Central)',
  `automod_timestamp` datetime DEFAULT NULL COMMENT 'Automod: when the game was made, then each dawn (activity checks, empty sign-ups)',
  `automod_started_by` int(3) unsigned DEFAULT NULL COMMENT 'Automod: the player who started the game (the start limits); NULL: not an automod game, or started before rebuild migration 51',
  `automod_started_at` datetime DEFAULT NULL COMMENT 'Automod: when the game was started (the 30-day start limit); NULL as automod_started_by',
  `phys_move_limit` tinyint(3) unsigned DEFAULT NULL COMMENT 'Physics: how many moves each seat may make (0-255); NULL: no limit. A seat''s own limit replaces it',
  `phys_item_limit` tinyint(3) unsigned DEFAULT NULL COMMENT 'Physics: how many items each seat may hold (0-255); NULL: no limit. A seat''s own limit replaces it',
  `phys_reset_moves` enum('none','dawn','dusk') NOT NULL DEFAULT 'none' COMMENT 'Physics: when each seat''s move count goes back to 0: none, dawn or dusk',
  `series_id` int(10) unsigned DEFAULT NULL COMMENT 'The game series it belongs to (kept for a future feature); NULL: none',
  `stale_notice_at` datetime DEFAULT NULL COMMENT 'When the stale-game job warned the moderators; a new start date clears it',
  `full_since` datetime DEFAULT NULL COMMENT 'When sign-up filled the game (the starts-when-full rules); NULL: not full',
  `orphan_notice_at` datetime DEFAULT NULL COMMENT 'When Admin and Staff were told by GeekMail that every moderator''s BGG account is deleted (game in progress); NULL: not told',
  PRIMARY KEY (`id`),
  UNIQUE KEY `thread_id` (`thread_id`),
  KEY `status_idx` (`status`),
  KEY `winner_idx` (`winner`),
  KEY `end_date_idx` (`end_date`),
  KEY `start_date_idx` (`start_date`),
  KEY `fk_Games_automod_id` (`automod_id`),
  KEY `fk_Games_parent_game_id` (`parent_game_id`),
  KEY `fk_Games_series_id` (`series_id`),
  KEY `fk_Games_automod_wait_action_id` (`automod_wait_action_id`),
  KEY `fk_Games_automod_started_by` (`automod_started_by`,`automod_started_at`),
  CONSTRAINT `fk_Games_automod_id` FOREIGN KEY (`automod_id`) REFERENCES `AM_template` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Games_automod_wait_action_id` FOREIGN KEY (`automod_wait_action_id`) REFERENCES `Bgg_actions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Games_automod_started_by` FOREIGN KEY (`automod_started_by`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Games_parent_game_id` FOREIGN KEY (`parent_game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Games_series_id` FOREIGN KEY (`series_id`) REFERENCES `Game_series` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Every game and sub-thread: its settings, phase and deadlines';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Guests`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Guests` (
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `user_id` int(3) unsigned NOT NULL COMMENT 'The guest',
  PRIMARY KEY (`game_id`,`user_id`),
  KEY `Guests_user_id_idx` (`user_id`),
  CONSTRAINT `fk_Guests_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Guests_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB COMMENT='People a game''s moderators let into its chat rooms without a seat (mentors and others); issue #68';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Item_orders`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Item_orders` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `user_id` int(5) unsigned NOT NULL COMMENT 'Who typed it',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat that gave the order (whoever holds it); NULL only for some old orders',
  `game_id` int(5) unsigned NOT NULL COMMENT 'The game',
  `item_id` int(5) unsigned NOT NULL COMMENT 'The item',
  `kind` enum('pickup','pass','drop') NOT NULL COMMENT 'pickup, pass or drop',
  `target_seat_id` int(10) unsigned DEFAULT NULL COMMENT 'pass: the seat it goes to; NULL only for some old orders',
  `status` enum('active','canceled','processed') NOT NULL DEFAULT 'active' COMMENT 'active: waits for the next run; canceled; processed: carried out (see outcome)',
  `outcome` enum('done','no_seat','dead','nowhere','not_here','hidden','fixed','not_held','target_gone','apart','too_many') DEFAULT NULL COMMENT 'What came of it once processed: done, or why not (NULL: active, canceled, or old)',
  `last_updated` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT 'When it was given or last changed',
  PRIMARY KEY (`id`),
  KEY `game_id` (`game_id`),
  KEY `fk_Item_orders_item_id` (`item_id`),
  KEY `fk_Item_orders_user_id` (`user_id`),
  KEY `Item_orders_game_status` (`game_id`,`status`),
  KEY `fk_Item_orders_seat` (`seat_id`,`game_id`),
  KEY `fk_Item_orders_target_seat` (`target_seat_id`,`game_id`),
  CONSTRAINT `fk_Item_orders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Item_orders_item_id` FOREIGN KEY (`item_id`) REFERENCES `Items` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Item_orders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Item_orders_seat` FOREIGN KEY (`seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Item_orders_target_seat` FOREIGN KEY (`target_seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Item_orders_target` CHECK (`kind` = 'pass' OR `target_seat_id` IS NULL)
) COMMENT='Physics item orders (rebuild migration 37: by seat, with kind and outcome)';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Item_templates`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Item_templates` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `name` varchar(100) NOT NULL COMMENT 'The template''s name',
  `description` mediumtext COMMENT 'The items'' description',
  `visibility` enum('obvious','hide','conceal','invis') NOT NULL DEFAULT 'conceal' COMMENT 'obvious, hide, conceal or invis (as Items.visibility)',
  `mobility` enum('fixed','heavy','mobile','nonphys') NOT NULL DEFAULT 'nonphys' COMMENT 'fixed, heavy, mobile or nonphys (as Items.mobility)',
  `room_id` int(10) unsigned DEFAULT NULL COMMENT 'A chat room the holder gets a place in',
  `room_alias` varchar(50) DEFAULT NULL COMMENT 'The holder''s name in that room',
  `room_color` varchar(7) DEFAULT '#000000' COMMENT 'The holder''s name color in that room',
  PRIMARY KEY (`id`),
  KEY `game_id` (`game_id`),
  KEY `fk_Item_templates_room_id` (`room_id`),
  CONSTRAINT `fk_Item_templates_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Item_templates_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Item_templates_room_color` CHECK (`room_color` IS NULL OR CAST(`room_color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$')
) COMMENT='Physics: item templates; a new item takes its template''s values, and an exit''s key is a template';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Items`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Items` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `template_id` int(5) unsigned DEFAULT NULL COMMENT 'The template it was made from',
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `name` varchar(100) NOT NULL COMMENT 'The item''s name',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'Held by this seat (its holder now)',
  `user_id` int(10) unsigned DEFAULT NULL COMMENT 'Held by this person, who has no seat in the game',
  `loc_id` int(5) unsigned DEFAULT NULL COMMENT 'Lying in this location',
  `description` mediumtext COMMENT 'Sent to a new holder''s mod chat',
  `visibility` enum('obvious','hide','conceal','invis') NOT NULL DEFAULT 'conceal' COMMENT 'obvious or conceal: can be picked up where it lies; hide or invis: can''t be',
  `mobility` enum('fixed','heavy','mobile','nonphys') NOT NULL DEFAULT 'nonphys' COMMENT 'fixed: can''t be moved; heavy: a seat holding it can''t move; mobile: can be carried; nonphys: can be passed to a seat anywhere (the others only within one location)',
  `room_id` int(10) unsigned DEFAULT NULL COMMENT 'A chat room the holder gets a place in',
  `room_alias` varchar(50) DEFAULT NULL COMMENT 'The holder''s name in that room; NULL: their usual one',
  `room_color` varchar(7) DEFAULT '#000000' COMMENT 'The holder''s name color in that room',
  `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was made',
  PRIMARY KEY (`id`),
  KEY `fk_Items_game_id` (`game_id`),
  KEY `fk_Items_room_id` (`room_id`),
  KEY `fk_Items_template_id` (`template_id`),
  KEY `fk_Items_seat_id` (`seat_id`),
  KEY `fk_Items_user_id` (`user_id`),
  KEY `fk_Items_loc_id` (`loc_id`),
  CONSTRAINT `fk_Items_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Items_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Items_template_id` FOREIGN KEY (`template_id`) REFERENCES `Item_templates` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Items_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Items_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Items_loc_id` FOREIGN KEY (`loc_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Items_one_owner` CHECK ((`seat_id` IS NOT NULL) + (`user_id` IS NOT NULL) + (`loc_id` IS NOT NULL) <= 1),
  CONSTRAINT `chk_Items_room_color` CHECK (`room_color` IS NULL OR CAST(`room_color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$')
) COMMENT='Physics: a game''s items, each held by a seat, a person, a location or nobody';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Live_events`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Live_events` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id; the live stream''s position',
  `kind` enum('message','edit','reaction','hide','read','thread_read','order','order_lock','game','room') NOT NULL
    COMMENT 'message: a new chat line (orders'' lines too); edit, reaction, hide: a line changed; read, thread_read: user_id''s read pointer; order, order_lock: a seat''s orders; game: a public game page changed; room: a room''s setup changed, for user_id only',
  `game_id` int unsigned DEFAULT NULL COMMENT 'The game it concerns',
  `room_id` int unsigned DEFAULT NULL COMMENT 'The chat room it concerns',
  `root_id` int unsigned DEFAULT NULL COMMENT 'The thread''s first message, for a line in a thread',
  `message_id` int unsigned DEFAULT NULL COMMENT 'The chat line it concerns',
  `order_id` int unsigned DEFAULT NULL COMMENT 'The game order it concerns',
  `seat_id` int unsigned DEFAULT NULL COMMENT 'The seat whose orders changed',
  `user_id` int unsigned DEFAULT NULL COMMENT 'Whose read pointer (read, thread_read); NULL otherwise',
  `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) COMMENT 'When it happened',
  PRIMARY KEY (`id`),
  KEY `created_at` (`created_at`),
  KEY `fk_Live_events_game_id` (`game_id`),
  KEY `fk_Live_events_room_id` (`room_id`),
  KEY `fk_Live_events_root_id` (`root_id`),
  KEY `fk_Live_events_message_id` (`message_id`),
  KEY `fk_Live_events_order_id` (`order_id`),
  KEY `fk_Live_events_seat_id` (`seat_id`),
  KEY `fk_Live_events_user_id` (`user_id`),
  CONSTRAINT `fk_Live_events_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_root_id` FOREIGN KEY (`root_id`) REFERENCES `Chat_messages` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_order_id` FOREIGN KEY (`order_id`) REFERENCES `Game_orders` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) COMMENT='The live layer''s outbox: ids only, kept a day; rebuild migration 24';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Loc_exits`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Loc_exits` (
  `loc_from_id` int(5) unsigned NOT NULL COMMENT 'The location it leads from',
  `loc_to_id` int(5) unsigned NOT NULL COMMENT 'The location it leads to',
  `exit_id` int(5) unsigned NOT NULL COMMENT 'The exit',
  PRIMARY KEY (`loc_from_id`,`exit_id`),
  KEY `exit_id` (`exit_id`),
  KEY `fk_Loc_exits_loc_to_id` (`loc_to_id`),
  CONSTRAINT `fk_Loc_exits_exit_id` FOREIGN KEY (`exit_id`) REFERENCES `Exits` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Loc_exits_loc_from_id` FOREIGN KEY (`loc_from_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Loc_exits_loc_to_id` FOREIGN KEY (`loc_to_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Physics: which exit leads from which location to which';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Locations`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Locations` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `name` varchar(60) NOT NULL COMMENT 'The location''s name',
  `description` mediumtext COMMENT 'What players are told there',
  `comment` mediumtext COMMENT 'The moderators'' own note',
  `subgame_id` int(4) unsigned DEFAULT NULL COMMENT 'A sub-thread tied to the location: a seat there gets a seat in it',
  `room_id` int(5) unsigned DEFAULT NULL COMMENT 'The location''s chat room: seats standing there get a place in it',
  `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was made',
  `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off' COMMENT 'Off, On or Secure; kept with no effect (Todd, 2026-12-25)',
  `visibility` enum('None','Search','Full') NOT NULL DEFAULT 'Full' COMMENT 'None, Search or Full; kept with no effect (Todd, 2026-12-25)',
  PRIMARY KEY (`id`),
  KEY `fk_Locations_game_id` (`game_id`),
  KEY `fk_Locations_room_id` (`room_id`),
  KEY `fk_Locations_subgame_id` (`subgame_id`),
  CONSTRAINT `fk_Locations_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Locations_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Locations_subgame_id` FOREIGN KEY (`subgame_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Physics: a game''s locations';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Misc_users`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Misc_users` (
  `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  `google_calendar` mediumtext COMMENT 'The Google Calendar embed code for their stats page',
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_Misc_users_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Other per-player settings';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Moderators`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Moderators` (
  `user_id` int(3) unsigned NOT NULL DEFAULT '0' COMMENT 'The moderator',
  `game_id` int(4) unsigned NOT NULL DEFAULT '0' COMMENT 'The game',
  `comment` mediumtext COMMENT 'The moderator''s own comment on the game (games moderated)',
  PRIMARY KEY (`user_id`,`game_id`),
  KEY `game_id_idx` (`game_id`),
  CONSTRAINT `fk_Moderators_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Moderators_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Who moderates each game';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Move_orders`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Move_orders` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `user_id` int(4) unsigned NOT NULL COMMENT 'Who typed it',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat that gave the order (whoever holds it); NULL only for some old orders',
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `exit_id` int(5) unsigned NOT NULL COMMENT 'The exit to go through',
  `status` enum('active','canceled','processed') NOT NULL DEFAULT 'active' COMMENT 'active: waits for the next run; canceled; processed: carried out (see outcome)',
  `outcome` enum('done','no_seat','dead','nowhere','no_exit','no_key','too_heavy','exhausted') DEFAULT NULL COMMENT 'What came of it once processed: done, or why not (NULL: active, canceled, or old)',
  `last_updated` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT 'When it was given or last changed',
  PRIMARY KEY (`id`),
  KEY `game_id` (`game_id`),
  KEY `fk_Move_orders_exit_id` (`exit_id`),
  KEY `fk_Move_orders_user_id` (`user_id`),
  KEY `Move_orders_game_status` (`game_id`,`status`),
  KEY `fk_Move_orders_seat` (`seat_id`,`game_id`),
  CONSTRAINT `fk_Move_orders_exit_id` FOREIGN KEY (`exit_id`) REFERENCES `Exits` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Move_orders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Move_orders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Move_orders_seat` FOREIGN KEY (`seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Physics move orders (rebuild migration 37: by seat, with outcome)';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Physics_processing`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Physics_processing` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `type` enum('item','movement') NOT NULL COMMENT 'item or movement orders',
  `frequency` enum('7daily','5daily','hourly','2hourly','30mins','15mins','immediate') NOT NULL COMMENT 'How often: 7daily, 5daily (weekdays), hourly, 2hourly, 30mins, 15mins, or immediate (when given)',
  `minute` tinyint(2) unsigned NOT NULL COMMENT 'The minute of the hour it runs (0-59)',
  `hour` tinyint(2) unsigned DEFAULT NULL COMMENT 'The hour of day for daily runs (0-23); NULL otherwise',
  `last_run` datetime DEFAULT NULL COMMENT 'When it last ran; a new schedule counts from when it was set',
  PRIMARY KEY (`id`),
  KEY `fk_Physics_processing_game_id` (`game_id`),
  CONSTRAINT `fk_Physics_processing_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Physics: when the jobs service processes a game''s item and move orders';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Player_notes`
-- (rebuild migration 38)
--

CREATE TABLE `Player_notes` (
  `user_id` int(10) unsigned NOT NULL COMMENT 'The writer, the only one who reads it',
  `seat_id` int(10) unsigned NOT NULL COMMENT 'The seat the note is about',
  `note` varchar(1000) NOT NULL COMMENT 'The note',
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When it was last saved',
  PRIMARY KEY (`user_id`, `seat_id`),
  KEY `fk_Player_notes_seat_id` (`seat_id`),
  CONSTRAINT `fk_Player_notes_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Player_notes_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Player_notes_not_blank` CHECK (CHAR_LENGTH(TRIM(`note`)) > 0)
) ENGINE=InnoDB COMMENT='Private notes on a game''s seats, read only by their writer; rebuild migration 38';

--
-- Table structure for table `Players`
-- (who holds each seat; rebuild migration 21)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Players` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id (one holding of a seat)',
  `seat_id` int(10) unsigned NOT NULL COMMENT 'The seat held',
  `game_id` int(10) unsigned NOT NULL COMMENT 'The seat''s game (fk_Players_seat keeps them equal)',
  `user_id` int(10) unsigned NOT NULL COMMENT 'The holder',
  `holder_number` tinyint(3) unsigned NOT NULL COMMENT '1: who signed up for the seat; 2 and on: the replacements, in order',
  `period` enum('Day','Night') DEFAULT NULL COMMENT 'For a replacement: the day or night they took the seat',
  `number` int(11) DEFAULT NULL COMMENT 'For a replacement: the number of that day or night',
  `started_at` datetime(6) DEFAULT current_timestamp(6) COMMENT 'When they took the seat; stamped when the row is written. Old replacements: their first post or chat line in the game after taking it (rebuild migration 22); NULL for old first holders and replacements with neither',
  `comment` mediumtext DEFAULT NULL COMMENT 'The holder''s own comment on the game (games played); written only by them',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Players_seat_holder` (`seat_id`,`holder_number`),
  KEY `Players_game_user` (`game_id`,`user_id`),
  KEY `fk_Players_seat` (`seat_id`,`game_id`),
  KEY `fk_Players_user_id` (`user_id`),
  CONSTRAINT `fk_Players_seat` FOREIGN KEY (`seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Who holds each seat (rebuild migration 21): the first player, then each replacement in order';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Temporary table structure for view `Players_all`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Players_all` (
  `game_id` tinyint NOT NULL,
  `user_id` tinyint NOT NULL,
  `type` tinyint NOT NULL,
  `original_id` tinyint NOT NULL,
  `player_alias` tinyint NOT NULL,
  `alias_color` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;


--
-- Temporary table structure for view `Players_r`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Players_r` (
  `game_id` tinyint NOT NULL,
  `user_id` tinyint NOT NULL,
  `death_phase` tinyint NOT NULL,
  `death_day` tinyint NOT NULL,
  `player_alias` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Table structure for table `Posts`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Posts` (
  `article_id` int(10) NOT NULL DEFAULT '0' COMMENT 'The BGG article id',
  `game_id` int(4) unsigned NOT NULL DEFAULT '0' COMMENT 'The game whose thread it is in',
  `user_id` int(3) unsigned NOT NULL DEFAULT '0' COMMENT 'Who posted it',
  `time_stamp` datetime NOT NULL COMMENT 'When it was posted (America/Chicago)',
  `text` mediumtext NOT NULL COMMENT 'The post''s text',
  `num_edits` int(3) NOT NULL DEFAULT '0' COMMENT 'How many times BGG says it was edited',
  PRIMARY KEY (`article_id`),
  KEY `group_user_idx` (`game_id`,`user_id`),
  KEY `fk_Posts_user_id` (`user_id`),
  CONSTRAINT `fk_Posts_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Posts_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='A game thread''s BGG posts, as the post collector read them';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Remember_tokens`
-- (login tokens; see sql/migrations/2026-12-remember-tokens.sql)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Remember_tokens` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `user_id` int(10) unsigned NOT NULL COMMENT 'Whose login it is',
  `selector` binary(8) NOT NULL COMMENT 'Finds the row (the cookie''s first half)',
  `validator_hash` binary(32) NOT NULL COMMENT 'SHA-256 of the cookie''s second half',
  `persistent` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: Keep me logged in (a lasting cookie); 0: ends with the browser session',
  `expires` datetime NOT NULL COMMENT 'When the login ends',
  `created` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was made',
  PRIMARY KEY (`id`),
  UNIQUE KEY `selector` (`selector`),
  KEY `user_id` (`user_id`),
  KEY `expires` (`expires`),
  CONSTRAINT `fk_Remember_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB COMMENT='Login tokens: the cookie holds the selector and the validator, the table its hash';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Roles`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Roles` (
  `id` int(2) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `type` varchar(50) NOT NULL DEFAULT '' COMMENT 'The role''s name',
  PRIMARY KEY (`id`)
) COMMENT='Role names for seats (Seats.role_id)';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Schema_procedures`
-- (the procedure deploy step's record; rebuild migration 20)
--

CREATE TABLE `Schema_procedures` (
  `name` varchar(64) NOT NULL COMMENT 'The routine''s name',
  `kind` enum('PROCEDURE','FUNCTION') NOT NULL COMMENT 'PROCEDURE or FUNCTION',
  `path` varchar(255) NOT NULL COMMENT 'Its file under sql/procedures/',
  `sha256` binary(32) NOT NULL COMMENT 'SHA-256 of its CREATE statement; a different file redeploys it',
  `deployed_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was last installed',
  PRIMARY KEY (`name`),
  UNIQUE KEY `path` (`path`)
) COMMENT='Routines installed from sql/procedures/; rebuild migration 20';

--
-- Table structure for table `Seat_vote_moves`
-- (rebuild migration 31)
--

CREATE TABLE `Seat_vote_moves` (
  `holder_id` int(10) unsigned NOT NULL COMMENT 'The Players row (the new holder) whose handover moved it',
  `table_name` enum('Votes','Tally') NOT NULL COMMENT 'The table the row is in',
  `row_id` int(11) NOT NULL COMMENT 'Votes.id or Tally.id',
  `side` enum('voter','votee','closed') NOT NULL COMMENT 'Which column moved; closed: the new holder''s own open vote (their dead seat''s), which the handover closed',
  PRIMARY KEY (`holder_id`, `table_name`, `row_id`, `side`),
  CONSTRAINT `fk_Seat_vote_moves_holder_id` FOREIGN KEY (`holder_id`) REFERENCES `Players` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The vote and tally rows each seat handover moved, so undoing it moves exactly those back (rebuild migration 31)';

--
-- Table structure for table `Seats`
-- (the places in a game; was Players until rebuild migration 21)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Seats` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(4) unsigned NOT NULL DEFAULT '0' COMMENT 'The game',
  `role_name` varchar(100) DEFAULT NULL COMMENT 'The role''s name, as the moderator wrote it',
  `role_id` int(2) unsigned NOT NULL DEFAULT '1' COMMENT 'The role type (Roles)',
  `side` enum('Good','Evil','Other') DEFAULT NULL COMMENT 'The seat''s team: Good, Evil or Other; NULL: not set',
  `result_override` enum('Won','Lost') DEFAULT NULL COMMENT 'Won or Lost for this seat, whatever its team''s result; NULL: the team''s result',
  `game_action` enum('none','alive','dead','all') NOT NULL DEFAULT 'none' COMMENT 'Who the seat''s game orders may target: none (no orders), alive, dead or all',
  `ga_desc` mediumtext COMMENT 'The seat''s order actions, comma-separated',
  `ga_text` enum('','on') NOT NULL DEFAULT '' COMMENT 'on: an order may carry a note',
  `ga_group` varchar(50) DEFAULT NULL COMMENT 'The order group: the group''s latest order counts for all its seats; NULL: none',
  `ga_lock` smallint(1) DEFAULT NULL COMMENT '1: the seat''s orders are locked for the day; NULL: open',
  `mod_comment` mediumtext COMMENT 'The moderator''s note on the seat (editors only until the game is Finished)',
  `update_time` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When the row last changed',
  `death_phase` enum('','Alive','Day','Night') DEFAULT NULL COMMENT 'When the seat died: Day or Night; Alive, empty or NULL: alive',
  `death_day` smallint(2) DEFAULT NULL COMMENT 'The day number the seat died on; NULL: alive',
  `need_replace` tinyint(1) DEFAULT NULL COMMENT '1: the seat asks for a replacement',
  `automod_role_id` int(10) unsigned DEFAULT NULL COMMENT 'Automod: the template role the seat holds',
  `automod_promoted_id` int(10) unsigned DEFAULT NULL COMMENT 'Automod: the role the seat was promoted to; NULL: not promoted',
  `automod_attributes` set('Brutal','Tough','Tinker','White Hat') DEFAULT NULL COMMENT 'Automod: the attributes the seat''s role carries (its template role''s, plus a random Tinker or White Hat)',
  `need_to_confirm` tinyint(4) DEFAULT NULL COMMENT '1: the player must confirm they''re still coming (sign-up)',
  `signup_checked_at` datetime DEFAULT NULL COMMENT 'When the player signed up or last confirmed they''re still coming (automod asks after 7 days)',
  `tough_lives` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'How many more kills the seat survives (Tough)',
  `player_alias` varchar(50) DEFAULT NULL COMMENT 'The seat''s alias; NULL: none',
  `alias_color` varchar(7) NOT NULL DEFAULT '#000000' COMMENT 'The alias''s chat color, #rrggbb',
  `loc_id` int(5) unsigned DEFAULT NULL COMMENT 'Physics: the location the seat stands in; NULL: none',
  `modchat_id` int(5) unsigned DEFAULT NULL COMMENT 'The seat''s mod chat room; NULL: none',
  `phys_move_limit` smallint(4) unsigned DEFAULT NULL COMMENT 'Physics: the seat''s own move limit, replacing the game''s; NULL: the game''s',
  `phys_item_limit` int(4) unsigned DEFAULT NULL COMMENT 'Physics: the seat''s own item limit, replacing the game''s; NULL: the game''s',
  `phys_moves` smallint(5) unsigned NOT NULL DEFAULT '0' COMMENT 'Physics: moves made since the last reset',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Seats_id_game` (`id`,`game_id`),
  KEY `game_id_idx` (`game_id`),
  KEY `side` (`side`),
  KEY `player_alias` (`player_alias`),
  KEY `loc_id` (`loc_id`),
  KEY `fk_Seats_automod_promoted_id` (`automod_promoted_id`),
  KEY `fk_Seats_automod_role_id` (`automod_role_id`),
  KEY `fk_Seats_modchat_id` (`modchat_id`),
  KEY `fk_Seats_role_id` (`role_id`),
  CONSTRAINT `fk_Seats_automod_promoted_id` FOREIGN KEY (`automod_promoted_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Seats_automod_role_id` FOREIGN KEY (`automod_role_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Seats_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Seats_loc_id` FOREIGN KEY (`loc_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Seats_modchat_id` FOREIGN KEY (`modchat_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Seats_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Seats_alias_color` CHECK (CAST(`alias_color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$')
) COMMENT='The places in a game (rebuild migration 21; was Players). Who holds each: Players';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Social_sites`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Social_sites` (
  `id` smallint(4) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `site_name` varchar(200) NOT NULL COMMENT 'The site''s name',
  `url` varchar(200) DEFAULT NULL COMMENT 'The site''s address',
  `category` enum('Chatting','Gaming','Social Media','Personal','Other') NOT NULL COMMENT 'The group the site is listed under',
  `link` varchar(200) DEFAULT NULL COMMENT 'A player''s address on the site, with <userinfo> where their info goes',
  PRIMARY KEY (`id`),
  UNIQUE KEY `site_name` (`site_name`)
) COMMENT='Social sites players list themselves on';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Social_users`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Social_users` (
  `site_id` smallint(4) unsigned NOT NULL COMMENT 'The site',
  `user_id` int(10) unsigned NOT NULL COMMENT 'The player',
  `user_info` varchar(200) NOT NULL COMMENT 'Their name or address there',
  PRIMARY KEY (`site_id`,`user_id`),
  KEY `fk_Social_users_user_id` (`user_id`),
  CONSTRAINT `fk_Social_users_site_id` FOREIGN KEY (`site_id`) REFERENCES `Social_sites` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Social_users_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Players'' names or addresses on social sites';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Stat_results`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Stat_results` (
  `stat_id` smallint(5) unsigned NOT NULL COMMENT 'The stat''s number (the old Stats.id; procedure stat_<id>)',
  `title` varchar(100) NOT NULL COMMENT 'The stat''s title',
  `columns_json` longtext NOT NULL COMMENT 'The columns in order: key, label, kind (player, game, int, decimal, percent, date, text)' CHECK (json_valid(`columns_json`)),
  `row_count` int(10) unsigned NOT NULL DEFAULT 0 COMMENT 'How many rows it has',
  `refreshed_at` datetime(3) NOT NULL COMMENT 'When stats_refresh last worked it out',
  `took_ms` int(10) unsigned NOT NULL DEFAULT 0 COMMENT 'How long that took',
  PRIMARY KEY (`stat_id`)
) COMMENT='Fun Statistics, worked out ahead of time by stats_refresh (rebuild migration 28); rows in Stat_rows';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Stat_rows`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Stat_rows` (
  `stat_id` smallint(5) unsigned NOT NULL COMMENT 'The stat',
  `pos` int(10) unsigned NOT NULL COMMENT '1 for the first row',
  `data` longtext NOT NULL COMMENT 'One row: a JSON object keyed by the stat''s column keys' CHECK (json_valid(`data`)),
  PRIMARY KEY (`stat_id`,`pos`),
  CONSTRAINT `fk_Stat_rows_stat_id` FOREIGN KEY (`stat_id`) REFERENCES `Stat_results` (`stat_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Each Fun Statistic''s rows in order (rebuild migration 28)';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Tally`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Tally` (
  `id` int(11) NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  `day` int(11) NOT NULL COMMENT 'The game day',
  `votee` int(10) unsigned DEFAULT NULL COMMENT 'Who the vote is for; NULL when it isn''t for a player (see misc)',
  `voter` int(10) unsigned NOT NULL COMMENT 'Who voted',
  `vote_article` int(11) NOT NULL COMMENT 'The BGG post with the vote',
  `vote_count` int(11) NOT NULL COMMENT 'The vote''s number that day (1 for the first)',
  `unvote` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: the vote was taken back',
  `unvote_article` int(11) DEFAULT NULL COMMENT 'The post that took it back; NULL: none, or a seat handover closed it',
  `nightfall` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1: the voter also voted nightfall',
  `nightfall_article` int(11) DEFAULT NULL COMMENT 'The post with the nightfall vote',
  `misc` varchar(50) DEFAULT NULL COMMENT 'The vote''s text when it isn''t for a player (nightfall, No Kill); '''' or NULL otherwise',
  PRIMARY KEY (`id`),
  KEY `game_id` (`game_id`,`day`),
  KEY `fk_Tally_votee` (`votee`),
  KEY `fk_Tally_voter` (`voter`),
  CONSTRAINT `fk_Tally_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Tally_votee` FOREIGN KEY (`votee`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Tally_voter` FOREIGN KEY (`voter`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The vote tally, one row per vote standing or taken back; kept by trigger Votes_bi';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Timezones`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Timezones` (
  `zone` varchar(1) NOT NULL COMMENT 'The zone''s letter',
  `GMT` int(11) NOT NULL COMMENT 'Whole hours from GMT, standard time',
  `description` varchar(75) NOT NULL DEFAULT '' COMMENT 'The zone''s name and places',
  PRIMARY KEY (`zone`),
  UNIQUE KEY `GMT` (`GMT`)
) COMMENT='The time zones players choose in their profile (Bio.time_zone)';
/*!40101 SET character_set_client = @saved_cs_client */;


--
-- Table structure for table `User_level_changes`
-- (rebuild migration 35)
--

CREATE TABLE `User_level_changes` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `user_id` int(10) unsigned NOT NULL COMMENT 'Whose level changed',
  `changed_by` int(10) unsigned NOT NULL COMMENT 'The admin who changed it',
  `from_level` tinyint(3) unsigned NOT NULL COMMENT 'The level before',
  `to_level` tinyint(3) unsigned NOT NULL COMMENT 'The level after',
  `changed_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it changed',
  PRIMARY KEY (`id`),
  KEY `fk_User_level_changes_user_id` (`user_id`),
  KEY `fk_User_level_changes_changed_by` (`changed_by`),
  KEY `fk_User_level_changes_from_level` (`from_level`),
  KEY `fk_User_level_changes_to_level` (`to_level`),
  CONSTRAINT `fk_User_level_changes_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_User_level_changes_changed_by` FOREIGN KEY (`changed_by`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_User_level_changes_from_level` FOREIGN KEY (`from_level`) REFERENCES `User_levels` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_User_level_changes_to_level` FOREIGN KEY (`to_level`) REFERENCES `User_levels` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_User_level_changes_changed` CHECK (`from_level` <> `to_level`),
  CONSTRAINT `chk_User_level_changes_not_self` CHECK (`user_id` <> `changed_by`)
) ENGINE=InnoDB COMMENT='Every change to a player''s level, by an admin; rebuild migration 35';

--
-- Table structure for table `User_levels`
-- (the names of Users.level; rebuild migration 17. Its rows are part of the
-- structure, so they are here rather than in the data dump.)
--

CREATE TABLE `User_levels` (
  `id` tinyint(3) unsigned NOT NULL COMMENT 'The level',
  `name` varchar(20) NOT NULL COMMENT 'Its name',
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) COMMENT='User levels (Users.level); rebuild migration 17';
INSERT INTO `User_levels` (`id`, `name`) VALUES (0,'Blocked'),(1,'Admin'),(2,'Staff'),(3,'Player');

--
-- Table structure for table `Job_runs`
-- (rebuild migration 41)
--

CREATE TABLE `Job_runs` (
  `name` varchar(40) NOT NULL COMMENT 'The daily job: stale_games, avatars, deleted_accounts, live_events_trim, web_assets or stats',
  `last_day` date DEFAULT NULL COMMENT 'The (UTC) day of the last run claimed',
  `started_at` datetime(3) DEFAULT NULL COMMENT 'When the last run started',
  `finished_at` datetime(3) DEFAULT NULL COMMENT 'NULL while running, or when the last run broke off',
  `result` varchar(500) DEFAULT NULL COMMENT 'Counts, or the error, of the last run',
  PRIMARY KEY (`name`)
) COMMENT='The jobs service''s daily jobs: the day each last ran (rebuild migration 41)';

--
-- Web Push tables and Job_cursors
-- (rebuild migration 42)
--

CREATE TABLE `Push_subscriptions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  `endpoint` varchar(1000) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'The browser''s address at its push service: works like a password, never logged or sent to a browser',
  `p256dh` varchar(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'The browser''s public key (base64url, 65 bytes)',
  `auth` varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'The browser''s auth secret (base64url, 16 bytes)',
  `app` enum('desktop','mobile') NOT NULL COMMENT 'The site or the mobile app: where a click opens',
  `label` varchar(100) DEFAULT NULL COMMENT 'The browser''s own name for the device list ("Chrome on Mac")',
  `messages` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Kind switch: new messages in your rooms',
  `mentions_threads` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Kind switch: mentions and replies in your threads',
  `dusk` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Kind switch: dusk in an hour',
  `dawn` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Kind switch: dawn in an hour',
  `created_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When the device subscribed',
  `last_ok_at` datetime DEFAULT NULL COMMENT 'The last notification the push service took',
  `failures` tinyint(3) unsigned NOT NULL DEFAULT 0 COMMENT 'Failed sends in a row; deleted at 5',
  `test_wanted` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: the jobs service sends a test notification next',
  `test_asked_at` datetime DEFAULT NULL COMMENT 'The last test asked for (one a minute)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Push_subscriptions_endpoint` (`endpoint`),
  KEY `fk_Push_subscriptions_user_id` (`user_id`),
  CONSTRAINT `fk_Push_subscriptions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: each device''s subscription and its kind switches (rebuild migration 42)';

CREATE TABLE `Push_settings` (
  `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  `messages` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'A new device''s switch: new messages in your rooms',
  `mentions_threads` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'A new device''s switch: mentions and replies in your threads',
  `dusk` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'A new device''s switch: dusk in an hour',
  `dawn` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'A new device''s switch: dawn in an hour',
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When the choices last changed',
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_Push_settings_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: the kind switches a new device starts with (your last choices; rebuild migration 42)';

CREATE TABLE `Push_game_mutes` (
  `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  `game_id` int(4) unsigned NOT NULL COMMENT 'The muted game',
  `created_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was muted',
  PRIMARY KEY (`user_id`,`game_id`),
  KEY `fk_Push_game_mutes_game_id` (`game_id`),
  CONSTRAINT `fk_Push_game_mutes_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Push_game_mutes_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: games muted on every device (rebuild migration 42)';

CREATE TABLE `Push_room_state` (
  `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  `room_id` int(5) unsigned NOT NULL COMMENT 'The chat room',
  `notified_up_to` int(11) unsigned NOT NULL COMMENT 'The newest main-flow message we told them about; nothing more until they have read past it',
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When it last changed',
  PRIMARY KEY (`user_id`,`room_id`),
  KEY `fk_Push_room_state_message` (`notified_up_to`,`room_id`),
  CONSTRAINT `fk_Push_room_state_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Push_room_state_message` FOREIGN KEY (`notified_up_to`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: one new-messages notification per room until it is read (rebuild migration 42)';

CREATE TABLE `Push_reminders` (
  `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `day` int(11) NOT NULL COMMENT 'The game day',
  `phase` enum('day','night') NOT NULL COMMENT 'day: the dusk reminder; night: the dawn reminder',
  `sent_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was sent',
  PRIMARY KEY (`user_id`,`game_id`,`day`,`phase`),
  KEY `fk_Push_reminders_game_id` (`game_id`),
  CONSTRAINT `fk_Push_reminders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Push_reminders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: the deadline reminders sent, one per player, game, day and phase (rebuild migration 42)';

CREATE TABLE `Job_cursors` (
  `name` varchar(40) NOT NULL COMMENT 'The reader (''push'': the Web Push sender)',
  `position` bigint(20) unsigned NOT NULL COMMENT 'The last Live_events id handled',
  `updated_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3) COMMENT 'When the position last moved',
  PRIMARY KEY (`name`)
) COMMENT='The jobs service''s place in the live-event outbox, per reader (rebuild migration 42)';

--
-- Table structure for table `User_prefs`
-- (rebuild migration 38)
--

CREATE TABLE `User_prefs` (
  `user_id` int(10) unsigned NOT NULL COMMENT 'The player',
  `prefs` longtext NOT NULL COMMENT 'Their saved choices, as JSON',
  `updated_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3) COMMENT 'When they were last saved',
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_User_prefs_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_User_prefs_json` CHECK (JSON_VALID(`prefs`) AND JSON_TYPE(`prefs`) = 'OBJECT'),
  CONSTRAINT `chk_User_prefs_size` CHECK (OCTET_LENGTH(`prefs`) <= 65536)
) ENGINE=InnoDB COMMENT='Each player''s saved choices (layouts, filters, panels); rebuild migration 38';

--
-- Table structure for table `Users`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Users` (
  `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id; 306 is Cassandra',
  `name` varchar(50) NOT NULL DEFAULT '' COMMENT 'Their BGG user name',
  `password` varchar(255) NOT NULL DEFAULT 'none' COMMENT 'The password hash; ''none'': no password yet',
  `password_breached_at` datetime DEFAULT NULL COMMENT 'When a login found the password in a data breach or on the common-password list; NULL: not found. A new password clears it',
  `level` tinyint(3) unsigned NOT NULL DEFAULT 3 COMMENT '1 admin, 2 staff, 3 player, 0 blocked (User_levels)',
  `bgg_deleted_at` datetime DEFAULT NULL COMMENT 'When BGG first answered that this name has no account (deleted); the daily avatar job skips them. NULL: the account exists, as far as we know. A lookup that finds the name clears it',
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`),
  KEY `fk_Users_level` (`level`),
  CONSTRAINT `fk_Users_level` FOREIGN KEY (`level`) REFERENCES `User_levels` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Users_name_trimmed` CHECK (CHAR_LENGTH(`name`) > 0 AND `name` NOT REGEXP '^[[:space:]]|[[:space:]]$')
) COMMENT='Everyone with an account: their BGG name, password and level';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Temporary table structure for view `Users_game_ranks`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Users_game_ranks` (
  `user_id` tinyint NOT NULL,
  `name` tinyint NOT NULL,
  `games_played` tinyint NOT NULL,
  `rank` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Temporary table structure for view `Users_game_totals`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Users_game_totals` (
  `user_id` tinyint NOT NULL,
  `name` tinyint NOT NULL,
  `games_played` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Temporary table structure for view `Users_modded_ranks`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Users_modded_ranks` (
  `user_id` tinyint NOT NULL,
  `name` tinyint NOT NULL,
  `games_moderated` tinyint NOT NULL,
  `rank` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Temporary table structure for view `Users_modded_totals`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Users_modded_totals` (
  `user_id` tinyint NOT NULL,
  `name` tinyint NOT NULL,
  `games_moderated` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;


--
-- Temporary table structure for view `Users_series_result`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Users_series_result` (
  `series_id` tinyint NOT NULL,
  `user_id` tinyint NOT NULL,
  `side` tinyint NOT NULL,
  `winner` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;


--
-- Table structure for table `Vote_nicknames`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Vote_nicknames` (
  `id` int unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  `nickname` varchar(50) NOT NULL COMMENT 'Lower case; a vote may name the player by it',
  PRIMARY KEY (`id`),
  UNIQUE KEY `nickname` (`nickname`),
  KEY `fk_Vote_nicknames_user_id` (`user_id`),
  CONSTRAINT `fk_Vote_nicknames_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `chk_Vote_nicknames_nickname` CHECK (CHAR_LENGTH(`nickname`) > 0 AND `nickname` NOT REGEXP '^[[:space:]]|[[:space:]]$')
) COMMENT='Players'' nicknames for the vote scanner (was bin/short.txt); rebuild migration 26';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Votes`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Votes` (
  `id` int(11) NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  `article_id` int(11) NOT NULL COMMENT 'The BGG post it is in',
  `day` int(11) NOT NULL COMMENT 'The game day',
  `voter` int(10) unsigned NOT NULL COMMENT 'Who voted',
  `votee` int(10) unsigned DEFAULT NULL COMMENT 'Who the vote is for; NULL when it isn''t for a player (see misc)',
  `type` varchar(20) NOT NULL COMMENT 'vote or unvote',
  `misc` mediumtext COMMENT 'The vote''s text when it isn''t for a player (nightfall, No Kill, unknown:<text>)',
  `valid` tinyint(1) NOT NULL DEFAULT '1' COMMENT '1: it counts; 0: it doesn''t (an edited post, an unknown name, a vote the game doesn''t allow)',
  `edited` tinyint(1) NOT NULL COMMENT '1: the post was edited',
  PRIMARY KEY (`id`),
  KEY `valid` (`valid`),
  KEY `fk_Votes_article_id` (`article_id`),
  KEY `fk_Votes_game_id` (`game_id`),
  KEY `fk_Votes_votee` (`votee`),
  KEY `fk_Votes_voter` (`voter`),
  CONSTRAINT `fk_Votes_article_id` FOREIGN KEY (`article_id`) REFERENCES `Posts` (`article_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Votes_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Votes_votee` FOREIGN KEY (`votee`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Votes_voter` FOREIGN KEY (`voter`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Every vote action the vote scanner found in a game''s posts; trigger Votes_bi keeps Tally';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Wolfy_awards`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Wolfy_awards` (
  `id` int(2) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `award` varchar(50) NOT NULL COMMENT 'The award''s name',
  PRIMARY KEY (`id`)
) COMMENT='The Wolfy Award categories';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Wolfy_games`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Wolfy_games` (
  `award_id` int(2) unsigned NOT NULL COMMENT 'The award',
  `game_id` int(3) unsigned NOT NULL COMMENT 'The game',
  `year` int(4) NOT NULL COMMENT 'The year it was for',
  `award_post` int(10) NOT NULL COMMENT 'The BGG article announcing it',
  PRIMARY KEY (`award_id`,`game_id`,`year`),
  KEY `fk_Wolfy_games_game_id` (`game_id`),
  CONSTRAINT `fk_Wolfy_games_award_id` FOREIGN KEY (`award_id`) REFERENCES `Wolfy_awards` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Wolfy_games_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Wolfy Awards given to games';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Wolfy_players`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Wolfy_players` (
  `award_id` int(2) unsigned NOT NULL COMMENT 'The award',
  `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  `year` int(4) NOT NULL COMMENT 'The year it was for',
  `award_post` int(10) NOT NULL COMMENT 'The BGG article announcing it',
  PRIMARY KEY (`award_id`,`user_id`,`year`),
  KEY `fk_Wolfy_players_user_id` (`user_id`),
  CONSTRAINT `fk_Wolfy_players_award_id` FOREIGN KEY (`award_id`) REFERENCES `Wolfy_awards` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Wolfy_players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Wolfy Awards given to players';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Wotw`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Wotw` (
  `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `user_id` int(3) unsigned NOT NULL COMMENT 'The week''s wolf',
  `num` int(3) NOT NULL COMMENT 'The week''s number',
  `start_date` date DEFAULT NULL COMMENT 'The week''s first day',
  `thread_id` int(11) NOT NULL COMMENT 'Its BGG thread',
  PRIMARY KEY (`id`),
  KEY `fk_Wotw_user_id` (`user_id`),
  CONSTRAINT `fk_Wotw_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Wolf of the Week: one player each week';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Final view structure for view `Players_all`
--

/*!50001 DROP TABLE IF EXISTS `Players_all`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `Players_all` AS SELECT DISTINCT p.game_id AS game_id, p.user_id AS user_id, CASE WHEN EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number) THEN 'replaced' WHEN p.holder_number = 1 THEN 'player' ELSE 'replacement' END AS type, f.user_id AS original_id, s.player_alias AS player_alias, s.alias_color AS alias_color FROM Players p JOIN Seats s ON s.id = p.seat_id JOIN Players f ON f.seat_id = p.seat_id AND f.holder_number = 1 ORDER BY game_id, user_id */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;


--
-- Final view structure for view `Players_r`
--

/*!50001 DROP TABLE IF EXISTS `Players_r`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `Players_r` AS SELECT DISTINCT p.game_id AS game_id, p.user_id AS user_id, s.death_phase AS death_phase, s.death_day AS death_day, s.player_alias AS player_alias FROM Players p JOIN Seats s ON s.id = p.seat_id WHERE NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number) ORDER BY game_id, user_id */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Users_game_ranks`
--

/*!50001 DROP TABLE IF EXISTS `Users_game_ranks`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_game_ranks` AS select `t`.`user_id` AS `user_id`,`t`.`name` AS `name`,`t`.`games_played` AS `games_played`,rank() over ( order by `t`.`games_played` desc) AS `rank` from `Users_game_totals` `t` order by `t`.`games_played` desc,`t`.`name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Users_game_totals`
--

/*!50001 DROP TABLE IF EXISTS `Users_game_totals`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_game_totals` AS select `p`.`user_id` AS `user_id`,`u`.`name` AS `name`,count(distinct `p`.`game_id`) AS `games_played` from ((`Players` `p` join `Users` `u` on(`u`.`id` = `p`.`user_id`)) join `Games` `g` on(`g`.`id` = `p`.`game_id`)) where `g`.`number` <> 0 and `g`.`status` in ('In Progress','Finished') group by `p`.`user_id`,`u`.`name` order by count(distinct `p`.`game_id`) desc */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Users_modded_ranks`
--

/*!50001 DROP TABLE IF EXISTS `Users_modded_ranks`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_modded_ranks` AS select `t`.`user_id` AS `user_id`,`t`.`name` AS `name`,`t`.`games_moderated` AS `games_moderated`,rank() over ( order by `t`.`games_moderated` desc) AS `rank` from `Users_modded_totals` `t` order by `t`.`games_moderated` desc,`t`.`name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Users_modded_totals`
--

/*!50001 DROP TABLE IF EXISTS `Users_modded_totals`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_modded_totals` AS select `Moderators`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_moderated` from ((`Users` join `Moderators`) join `Games`) where `Moderators`.`user_id` <> 306 and `Games`.`number` <> 0 and `Users`.`id` = `Moderators`.`user_id` and `Moderators`.`game_id` = `Games`.`id` and `Games`.`status` in ('In Progress','Finished') group by `Users`.`name` order by count(0) desc */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Users_series_result`
--

/*!50001 DROP TABLE IF EXISTS `Users_series_result`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_series_result` AS SELECT g.series_id AS series_id, pa.user_id AS user_id, s.side AS side, g.winner AS winner FROM Players_all pa JOIN Games g ON g.id = pa.game_id JOIN Players f ON f.game_id = pa.game_id AND f.user_id = pa.original_id AND f.holder_number = 1 JOIN Seats s ON s.id = f.seat_id WHERE g.series_id IS NOT NULL AND g.status = 'Finished' */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2019-07-15 10:34:01
