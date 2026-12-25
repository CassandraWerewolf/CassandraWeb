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

-- Foreign keys (rebuild migration 16): every reference between tables has
-- one, named fk_<table>_<column>, ON DELETE RESTRICT and ON UPDATE RESTRICT.
-- FOREIGN_KEY_CHECKS=0 above lets a table name a parent defined further down.

--
-- Table structure for table `AM_roles`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `AM_roles` (
  `id` int(3) unsigned NOT NULL AUTO_INCREMENT,
  `template_id` int(10) unsigned NOT NULL,
  `role_id` int(2) unsigned NOT NULL,
  `side` enum('Good','Evil','Other') NOT NULL,
  `game_action` enum('none','alive','dead','all') NOT NULL DEFAULT 'none',
  `action_desc` mediumtext,
  `group_name` varchar(100) DEFAULT NULL,
  `n0_knows` varchar(50) NOT NULL DEFAULT 'none',
  `n0_view` varchar(100) NOT NULL DEFAULT 'none',
  `view_result` mediumtext,
  `reveal_as` varchar(50) NOT NULL DEFAULT 'role',
  `attribute` enum('','Brutal','Tough','Tinker','White Hat') NOT NULL,
  `a_hidden` tinyint(1) NOT NULL DEFAULT '0' COMMENT '0=false, 1=true',
  `parity` tinyint(1) NOT NULL DEFAULT '0' COMMENT '0=false,1=true',
  `promotion` varchar(50) NOT NULL DEFAULT 'none',
  `promotion_parity` enum('yes','no') NOT NULL DEFAULT 'no' COMMENT 'Yes means keeps current parity status after promotion, does not gain promoted roles parity status.',
  `require_role` tinyint(4) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  KEY `fk_AM_roles_role_id` (`role_id`),
  KEY `fk_AM_roles_template_id` (`template_id`),
  CONSTRAINT `fk_AM_roles_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_AM_roles_template_id` FOREIGN KEY (`template_id`) REFERENCES `AM_template` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `AM_template`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `AM_template` (
  `id` int(2) unsigned NOT NULL AUTO_INCREMENT,
  `owner_id` int(10) unsigned NOT NULL,
  `name` varchar(80) NOT NULL,
  `description` mediumtext NOT NULL,
  `num_players` int(2) NOT NULL,
  `num_player_sets` varchar(50) NOT NULL DEFAULT '0',
  `role_reveal` enum('yes','no') NOT NULL DEFAULT 'yes' COMMENT 'If changed edit "expand_role_reveal" in edit_functions.php',
  `random_n0` enum('yes','no') NOT NULL DEFAULT 'yes',
  `priest_type` enum('none','choose','lynch','all','passive') NOT NULL DEFAULT 'none' COMMENT 'if changed edit expand_priest_type in edit_functions.php',
  `random_tinker` tinyint(1) NOT NULL DEFAULT '0' COMMENT '0=false, 1=true',
  `random_whitehat` tinyint(1) NOT NULL DEFAULT '0' COMMENT '0=false, 1=true',
  `mode` enum('Edit','Test','Active') NOT NULL DEFAULT 'Edit',
  PRIMARY KEY (`id`),
  KEY `fk_AM_template_owner_id` (`owner_id`),
  CONSTRAINT `fk_AM_template_owner_id` FOREIGN KEY (`owner_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Auth_attempts`
-- (sign-up cooldown; see sql/migrations/2026-12-auth-attempts.sql)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Auth_attempts` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `kind` enum('signup','password_sent','login_fail') NOT NULL,
  `name` varchar(50) DEFAULT NULL,
  `ip` varbinary(16) DEFAULT NULL,
  `created` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `kind_name` (`kind`,`name`,`created`),
  KEY `kind_ip` (`kind`,`ip`,`created`),
  KEY `created` (`created`)
) ENGINE=InnoDB;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Auto_dusk`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Auto_dusk` (
  `game_id` int(10) unsigned NOT NULL,
  `mon` tinyint(1) NOT NULL DEFAULT '0',
  `tue` tinyint(1) NOT NULL DEFAULT '0',
  `wed` tinyint(1) NOT NULL DEFAULT '0',
  `thu` tinyint(1) NOT NULL DEFAULT '0',
  `fri` tinyint(1) NOT NULL DEFAULT '0',
  `sat` tinyint(1) NOT NULL DEFAULT '0',
  `sun` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`game_id`),
  CONSTRAINT `fk_Auto_dusk_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Bgg_actions`
-- (rebuild migration 30)
--

CREATE TABLE `Bgg_actions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `kind` enum('player_list','game_canceled','vote_counter_rules','thread_replacement_wanted','thread_replacement_withdrawn',
              'mail_player_joined','mail_player_left','mail_replacement_wanted','mail_replacement_withdrawn','password_geekmail',
              'thread_player_replaced','mail_player_replaced') NOT NULL
    COMMENT 'What to tell BGG; the jobs service writes the text when it sends',
  `game_id` int(10) unsigned DEFAULT NULL,
  `seat_id` int(10) unsigned DEFAULT NULL,
  `user_id` int(10) unsigned DEFAULT NULL COMMENT 'The player it is about (who joined, left or asks to be replaced; whose password)',
  `requested_by` int(10) unsigned DEFAULT NULL COMMENT 'Who did what caused it; NULL for the jobs service',
  `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3),
  `next_try_at` datetime(3) DEFAULT NULL COMMENT 'After a failure: not before this; NULL: now',
  `sending_at` datetime(3) DEFAULT NULL COMMENT 'Set just before the BGG call; with sent_at NULL the result is unknown and it is never resent by itself',
  `sent_at` datetime(3) DEFAULT NULL,
  `gave_up_at` datetime(3) DEFAULT NULL COMMENT 'Stopped after too many failures; kept for an admin to see',
  `attempts` smallint(5) unsigned NOT NULL DEFAULT 0,
  `last_error` varchar(500) DEFAULT NULL,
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

--
-- Table structure for table `Bio`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Bio` (
  `user_id` int(3) unsigned NOT NULL,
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
  CONSTRAINT `fk_Bio_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `CC_info`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `CC_info` (
  `game_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `claim_time` datetime NOT NULL DEFAULT current_timestamp(),
  `challenger_id` int(10) unsigned DEFAULT NULL,
  `type_error` enum('game','player') DEFAULT NULL,
  `desc_error` mediumtext,
  PRIMARY KEY (`game_id`),
  KEY `fk_CC_info_challenger_id` (`challenger_id`),
  KEY `fk_CC_info_user_id` (`user_id`),
  CONSTRAINT `fk_CC_info_challenger_id` FOREIGN KEY (`challenger_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_CC_info_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_CC_info_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `CC_players`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `CC_players` (
  `user_id` int(10) unsigned NOT NULL,
  `team` varchar(50) NOT NULL,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_CC_players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;


--
-- Table structure for table `Chat_messages`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Chat_messages` (
  `id` int(11) unsigned NOT NULL AUTO_INCREMENT,
  `room_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat it was posted from; NULL from a moderator, someone else or Cassandra',
  `client_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT 'Made by the app; a resend with the same id returns the first copy',
  `kind` enum('message','order','notice','broadcast') NOT NULL DEFAULT 'message',
  `message` mediumtext NOT NULL,
  `post_time` datetime NOT NULL DEFAULT current_timestamp(),
  `reply_to_id` int(10) unsigned DEFAULT NULL COMMENT 'A quoted message in the same room',
  `thread_root_id` int(10) unsigned DEFAULT NULL COMMENT 'The thread this reply belongs to; NULL in the main flow',
  `edited_at` datetime DEFAULT NULL,
  `hidden_by` int(10) unsigned DEFAULT NULL COMMENT 'The moderator who hid it',
  `hidden_at` datetime DEFAULT NULL,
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
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Chat_message_edits`
-- (earlier versions of edited messages; rebuild migration 21)
--

CREATE TABLE `Chat_message_edits` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `message_id` int(10) unsigned NOT NULL,
  `message` mediumtext NOT NULL COMMENT 'The text before this edit',
  `replaced_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `fk_Chat_message_edits_message_id` (`message_id`,`id`),
  CONSTRAINT `fk_Chat_message_edits_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Earlier versions of edited chat messages; rebuild migration 21';

--
-- Table structure for table `Chat_mentions`
-- (rebuild migration 21)
--

CREATE TABLE `Chat_mentions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `message_id` int(10) unsigned NOT NULL,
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
  `message_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL COMMENT 'Who reacted',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat they reacted from (shown under the room''s name for it); NULL from a moderator or someone else',
  `emoji` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'Compared byte for byte: emoji that a collation would call equal stay apart',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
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
  `user_id` int(10) unsigned NOT NULL,
  `room_id` int(10) unsigned NOT NULL,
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
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `game_id` int(4) unsigned NOT NULL,
  `name` varchar(100) NOT NULL,
  `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off',
  `max_post` int(11) DEFAULT NULL,
  `remaining_post` int(11) DEFAULT NULL,
  `created` datetime NOT NULL DEFAULT current_timestamp(),
  `monitor` int(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `Chat_room_game_id_idx` (`game_id`),
  CONSTRAINT `fk_Chat_rooms_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Chat_users`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Chat_users` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `room_id` int(5) unsigned NOT NULL,
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat this place belongs to (whoever holds it); NULL for a person''s own place',
  `user_id` int(3) unsigned DEFAULT NULL COMMENT 'The person this place belongs to; NULL for a seat''s place',
  `alias` varchar(50) DEFAULT NULL,
  `secret` enum('on','') DEFAULT NULL,
  `last_view` datetime NOT NULL DEFAULT current_timestamp(),
  `color` varchar(7) NOT NULL DEFAULT '#000000',
  `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off',
  `max_post` int(11) DEFAULT NULL,
  `remaining_post` int(11) DEFAULT NULL,
  `open` datetime NOT NULL DEFAULT current_timestamp(),
  `close` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Chat_users_room_seat` (`room_id`,`seat_id`),
  UNIQUE KEY `Chat_users_room_user` (`room_id`,`user_id`),
  KEY `fk_Chat_users_room_id` (`room_id`),
  KEY `fk_Chat_users_user_id` (`user_id`),
  KEY `fk_Chat_users_seat_id` (`seat_id`),
  CONSTRAINT `fk_Chat_users_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_users_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_users_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Chat_users_place` CHECK ((`seat_id` is null) <> (`user_id` is null))
) COMMENT='Chat room places: a seat''s (whoever holds it) or a person''s; rebuild migration 21';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Chat_thread_reads`
-- (rebuild migration 21)
--

CREATE TABLE `Chat_thread_reads` (
  `user_id` int(10) unsigned NOT NULL,
  `root_id` int(10) unsigned NOT NULL COMMENT 'The message that starts the thread',
  `room_id` int(10) unsigned NOT NULL,
  `is_root` tinyint(3) unsigned GENERATED ALWAYS AS (1) STORED COMMENT 'For the key to the root (it must be in the main flow)',
  `last_read_id` int(10) unsigned DEFAULT NULL COMMENT 'The newest reply read; NULL: none',
  `joined_at` datetime NOT NULL DEFAULT current_timestamp(),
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
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `game_id` int(4) unsigned NOT NULL,
  `name` varchar(100) NOT NULL,
  `travel_text` mediumtext,
  `template_id` int(5) unsigned DEFAULT NULL,
  `comment` mediumtext,
  `created` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `fk_Exits_game_id` (`game_id`),
  KEY `fk_Exits_template_id` (`template_id`),
  CONSTRAINT `fk_Exits_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Exits_template_id` FOREIGN KEY (`template_id`) REFERENCES `Item_templates` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Game_day_log`
-- (when each phase began; see sql/migrations/2026-12-game-day-log.sql)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Game_day_log` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `game_id` int(10) unsigned NOT NULL,
  `phase` enum('day','night') NOT NULL DEFAULT 'night',
  `day` int(11) NOT NULL DEFAULT '0',
  `change_time` datetime NOT NULL DEFAULT current_timestamp(),
  `article_id` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `game_phase_day` (`game_id`,`phase`,`day`),
  KEY `fk_Game_day_log_article_id` (`article_id`),
  CONSTRAINT `fk_Game_day_log_article_id` FOREIGN KEY (`article_id`) REFERENCES `Posts` (`article_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Game_day_log_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Game_orders`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Game_orders` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL COMMENT 'Who typed it',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat that gave the order (whoever holds it); NULL only for some old orders',
  `game_id` int(10) unsigned NOT NULL,
  `desc` varchar(100) NOT NULL,
  `target_id` int(10) unsigned DEFAULT NULL,
  `target_daykill` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'The target is today''s day kill victim (target_id is then NULL)',
  `user_text` varchar(1000) NOT NULL,
  `cancel` smallint(1) DEFAULT NULL,
  `day` int(2) NOT NULL,
  `last_updated` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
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
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(50) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Games`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Games` (
  `id` int(4) unsigned NOT NULL AUTO_INCREMENT,
  `number` int(4) DEFAULT NULL,
  `start_date` datetime DEFAULT NULL,
  `end_date` datetime DEFAULT NULL,
  `title` varchar(200) NOT NULL DEFAULT '',
  `status` enum('Finished','In Progress','Sign-up','Scheduled','Sub-Thread','Unknown','Canceled') NOT NULL DEFAULT 'In Progress',
  `winner` enum('','Evil','Good','Other') NOT NULL DEFAULT '',
  `thread_id` int(7) DEFAULT NULL,
  `parent_game_id` int(10) unsigned DEFAULT NULL,
  `description` mediumtext,
  `swf` enum('Yes','No') NOT NULL DEFAULT 'No' COMMENT 'Used to specify that the game starts when full',
  `aprox_length` int(11) DEFAULT NULL,
  `max_players` int(11) DEFAULT NULL,
  `player_list_id` int(11) DEFAULT NULL,
  `complex` enum('Newbie','Low','Medium','High','Extreme','Kima') NOT NULL DEFAULT 'Medium',
  `phase` enum('day','night') NOT NULL DEFAULT 'night',
  `day` int(11) NOT NULL DEFAULT '0',
  `game_order` enum('off','on') NOT NULL DEFAULT 'off',
  `auto_vt` enum('No','lhv','lhlv') NOT NULL DEFAULT 'No',
  `allow_nightfall` enum('Yes','No') NOT NULL DEFAULT 'Yes',
  `allow_nolynch` enum('Yes','No') NOT NULL DEFAULT 'Yes',
  `vote_by_alias` enum('No','Yes') NOT NULL DEFAULT 'No',
  `phys_by_alias` enum('No','Yes') NOT NULL DEFAULT 'No',
  `alias_display` enum('None','Private','Public') NOT NULL DEFAULT 'None',
  `updated_tally` tinyint(1) NOT NULL DEFAULT '0',
  `votes_scanned_to` int(11) DEFAULT NULL COMMENT 'The last post (Posts.article_id) the vote scanner has read; NULL: none yet',
  `posts_collected_at` datetime DEFAULT NULL COMMENT 'When the collector last fetched the thread. Running game: NULL = collect now. Stopped game: a time = collect one last time',
  `dawn_chat_reset` enum('No','Yes') NOT NULL DEFAULT 'No',
  `missing_hr` int(3) DEFAULT NULL COMMENT 'moderator will be notified if a player hasn''t posted in x amount of hours',
  `deadline_speed` enum('Standard','Fast') NOT NULL DEFAULT 'Standard' COMMENT 'If Standard then lynch_time and na_deadline should be set, if Fast then day_lenght and night_length should be set',
  `lynch_time` time DEFAULT NULL,
  `na_deadline` time DEFAULT NULL,
  `day_length` time DEFAULT NULL,
  `night_length` time DEFAULT NULL,
  `auto_deadline` time DEFAULT NULL COMMENT 'if this is set dawn and dusk will be automatically posted by cassy.  This time is the mimimum length that day should last on day1 and if there is a delay posting a deadline.',
  `automod_id` int(10) unsigned DEFAULT NULL,
  `automod_state` varchar(50) DEFAULT NULL,
  `automod_phase_change` datetime DEFAULT NULL,
  `automod_nextdeadline` datetime DEFAULT NULL COMMENT 'used by any game with auto dawn/dusk selected to indicate when the next one should be posted.',
  `automod_weekend` tinyint(1) DEFAULT NULL,
  `automod_running` datetime DEFAULT NULL,
  `automod_timestamp` datetime DEFAULT NULL,
  `phys_move_limit` tinyint(3) unsigned DEFAULT NULL,
  `phys_item_limit` tinyint(3) unsigned DEFAULT NULL,
  `phys_reset_moves` enum('none','dawn','dusk') NOT NULL DEFAULT 'none',
  `series_id` int(10) unsigned DEFAULT NULL,
  `stale_notice_at` datetime DEFAULT NULL,
  `full_since` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `thread_id` (`thread_id`),
  KEY `status_idx` (`status`),
  KEY `winner_idx` (`winner`),
  KEY `end_date_idx` (`end_date`),
  KEY `start_date_idx` (`start_date`),
  KEY `fk_Games_automod_id` (`automod_id`),
  KEY `fk_Games_parent_game_id` (`parent_game_id`),
  KEY `fk_Games_series_id` (`series_id`),
  CONSTRAINT `fk_Games_automod_id` FOREIGN KEY (`automod_id`) REFERENCES `AM_template` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Games_parent_game_id` FOREIGN KEY (`parent_game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Games_series_id` FOREIGN KEY (`series_id`) REFERENCES `Game_series` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Item_orders`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Item_orders` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(5) unsigned NOT NULL,
  `game_id` int(5) unsigned NOT NULL,
  `item_id` int(5) unsigned NOT NULL,
  `target_id` int(5) unsigned NOT NULL,
  `target_type` enum('user','loc') NOT NULL,
  `status` enum('active','canceled','processed') NOT NULL DEFAULT 'active',
  `last_updated` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `game_id` (`game_id`),
  KEY `fk_Item_orders_item_id` (`item_id`),
  KEY `fk_Item_orders_user_id` (`user_id`),
  CONSTRAINT `fk_Item_orders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Item_orders_item_id` FOREIGN KEY (`item_id`) REFERENCES `Items` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Item_orders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Item_templates`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Item_templates` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `game_id` int(4) unsigned NOT NULL,
  `name` varchar(100) NOT NULL,
  `description` mediumtext,
  `visibility` enum('obvious','hide','conceal','invis') NOT NULL DEFAULT 'conceal',
  `mobility` enum('fixed','heavy','mobile','nonphys') NOT NULL DEFAULT 'nonphys',
  `room_id` int(10) unsigned DEFAULT NULL,
  `room_alias` varchar(50) DEFAULT NULL,
  `room_color` varchar(7) DEFAULT '#000000',
  PRIMARY KEY (`id`),
  KEY `game_id` (`game_id`),
  KEY `fk_Item_templates_room_id` (`room_id`),
  CONSTRAINT `fk_Item_templates_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Item_templates_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Items`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Items` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `template_id` int(5) unsigned DEFAULT NULL,
  `game_id` int(4) unsigned NOT NULL,
  `name` varchar(100) NOT NULL,
  `owner_ref_id` int(5) unsigned DEFAULT NULL,
  `owner_type` enum('user','loc') NOT NULL DEFAULT 'user',
  `description` mediumtext,
  `visibility` enum('obvious','hide','conceal','invis') NOT NULL DEFAULT 'conceal',
  `mobility` enum('fixed','heavy','mobile','nonphys') NOT NULL DEFAULT 'nonphys',
  `room_id` int(10) unsigned DEFAULT NULL,
  `room_alias` varchar(50) DEFAULT NULL,
  `room_color` varchar(7) DEFAULT '#000000',
  `created` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `fk_Items_game_id` (`game_id`),
  KEY `fk_Items_room_id` (`room_id`),
  KEY `fk_Items_template_id` (`template_id`),
  CONSTRAINT `fk_Items_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Items_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Items_template_id` FOREIGN KEY (`template_id`) REFERENCES `Item_templates` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Live_events`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Live_events` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `kind` enum('message','edit','reaction','hide','read','thread_read','order','order_lock','game') NOT NULL
    COMMENT 'message: a new chat line (orders'' lines too); edit, reaction, hide: a line changed; read, thread_read: user_id''s read pointer; order, order_lock: a seat''s orders; game: a public game page changed',
  `game_id` int unsigned DEFAULT NULL,
  `room_id` int unsigned DEFAULT NULL,
  `root_id` int unsigned DEFAULT NULL COMMENT 'The thread''s first message, for a line in a thread',
  `message_id` int unsigned DEFAULT NULL,
  `order_id` int unsigned DEFAULT NULL,
  `seat_id` int unsigned DEFAULT NULL,
  `user_id` int unsigned DEFAULT NULL COMMENT 'Whose read pointer (read, thread_read); NULL otherwise',
  `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  KEY `created_at` (`created_at`),
  KEY `fk_Live_events_game_id` (`game_id`),
  KEY `fk_Live_events_room_id` (`room_id`),
  KEY `fk_Live_events_root_id` (`root_id`),
  KEY `fk_Live_events_message_id` (`message_id`),
  KEY `fk_Live_events_order_id` (`order_id`),
  KEY `fk_Live_events_seat_id` (`seat_id`),
  KEY `fk_Live_events_user_id` (`user_id`),
  CONSTRAINT `fk_Live_events_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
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
  `loc_from_id` int(5) unsigned NOT NULL,
  `loc_to_id` int(5) unsigned NOT NULL,
  `exit_id` int(5) unsigned NOT NULL,
  PRIMARY KEY (`loc_from_id`,`exit_id`),
  KEY `exit_id` (`exit_id`),
  KEY `fk_Loc_exits_loc_to_id` (`loc_to_id`),
  CONSTRAINT `fk_Loc_exits_exit_id` FOREIGN KEY (`exit_id`) REFERENCES `Exits` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Loc_exits_loc_from_id` FOREIGN KEY (`loc_from_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Loc_exits_loc_to_id` FOREIGN KEY (`loc_to_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Locations`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Locations` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `game_id` int(4) unsigned NOT NULL,
  `name` varchar(60) NOT NULL,
  `description` mediumtext,
  `comment` mediumtext,
  `subgame_id` int(4) unsigned DEFAULT NULL,
  `room_id` int(5) unsigned DEFAULT NULL,
  `created` datetime NOT NULL DEFAULT current_timestamp(),
  `lock` enum('Off','On','Secure') NOT NULL DEFAULT 'Off',
  `visibility` enum('None','Search','Full') NOT NULL DEFAULT 'Full',
  PRIMARY KEY (`id`),
  KEY `fk_Locations_game_id` (`game_id`),
  KEY `fk_Locations_room_id` (`room_id`),
  KEY `fk_Locations_subgame_id` (`subgame_id`),
  CONSTRAINT `fk_Locations_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Locations_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Locations_subgame_id` FOREIGN KEY (`subgame_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Misc_users`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Misc_users` (
  `user_id` int(3) unsigned NOT NULL,
  `google_calendar` mediumtext,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_Misc_users_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Moderators`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Moderators` (
  `user_id` int(3) unsigned NOT NULL DEFAULT '0',
  `game_id` int(4) unsigned NOT NULL DEFAULT '0',
  `comment` mediumtext,
  PRIMARY KEY (`user_id`,`game_id`),
  KEY `game_id_idx` (`game_id`),
  CONSTRAINT `fk_Moderators_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Moderators_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Temporary table structure for view `Moderators_active`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Moderators_active` (
  `name` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Table structure for table `Move_orders`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Move_orders` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(4) unsigned NOT NULL,
  `game_id` int(4) unsigned NOT NULL,
  `exit_id` int(5) unsigned NOT NULL,
  `status` enum('active','canceled','processed') NOT NULL DEFAULT 'active',
  `last_updated` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `game_id` (`game_id`),
  KEY `fk_Move_orders_exit_id` (`exit_id`),
  KEY `fk_Move_orders_user_id` (`user_id`),
  CONSTRAINT `fk_Move_orders_exit_id` FOREIGN KEY (`exit_id`) REFERENCES `Exits` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Move_orders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Move_orders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Physics_processing`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Physics_processing` (
  `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  `game_id` int(4) unsigned NOT NULL,
  `type` enum('item','movement') NOT NULL,
  `frequency` enum('7daily','5daily','hourly','2hourly','30mins','15mins','immediate') NOT NULL,
  `minute` tinyint(2) unsigned NOT NULL,
  `hour` tinyint(2) unsigned DEFAULT NULL,
  `last_run` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_Physics_processing_game_id` (`game_id`),
  CONSTRAINT `fk_Physics_processing_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Players`
-- (who holds each seat; rebuild migration 21)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Players` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `seat_id` int(10) unsigned NOT NULL,
  `game_id` int(10) unsigned NOT NULL COMMENT 'The seat''s game (fk_Players_seat keeps them equal)',
  `user_id` int(10) unsigned NOT NULL,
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
-- Temporary table structure for view `Players_active`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Players_active` (
  `name` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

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
-- Temporary table structure for view `Players_result`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Players_result` (
  `game_id` tinyint NOT NULL,
  `user_id` tinyint NOT NULL,
  `original_id` tinyint NOT NULL,
  `result` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Table structure for table `Posts`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Posts` (
  `article_id` int(10) NOT NULL DEFAULT '0',
  `game_id` int(4) unsigned NOT NULL DEFAULT '0',
  `user_id` int(3) unsigned NOT NULL DEFAULT '0',
  `time_stamp` datetime NOT NULL,
  `text` mediumtext NOT NULL,
  `num_edits` int(3) NOT NULL DEFAULT '0',
  PRIMARY KEY (`article_id`),
  KEY `group_user_idx` (`game_id`,`user_id`),
  KEY `fk_Posts_user_id` (`user_id`),
  CONSTRAINT `fk_Posts_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Posts_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Remember_tokens`
-- (login tokens; see sql/migrations/2026-12-remember-tokens.sql)
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Remember_tokens` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `selector` binary(8) NOT NULL,
  `validator_hash` binary(32) NOT NULL,
  `persistent` tinyint(1) NOT NULL DEFAULT 0,
  `expires` datetime NOT NULL,
  `created` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `selector` (`selector`),
  KEY `user_id` (`user_id`),
  KEY `expires` (`expires`),
  CONSTRAINT `fk_Remember_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Roles`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Roles` (
  `id` int(2) unsigned NOT NULL AUTO_INCREMENT,
  `type` varchar(50) NOT NULL DEFAULT '',
  PRIMARY KEY (`id`)
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Schema_procedures`
-- (the procedure deploy step's record; rebuild migration 20)
--

CREATE TABLE `Schema_procedures` (
  `name` varchar(64) NOT NULL,
  `kind` enum('PROCEDURE','FUNCTION') NOT NULL,
  `path` varchar(255) NOT NULL,
  `sha256` binary(32) NOT NULL,
  `deployed_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`name`),
  UNIQUE KEY `path` (`path`)
) COMMENT='Routines installed from sql/procedures/; rebuild migration 20';

--
-- Table structure for table `Seat_vote_moves`
-- (rebuild migration 31)
--

CREATE TABLE `Seat_vote_moves` (
  `holder_id` int(10) unsigned NOT NULL COMMENT 'The Players row (the new holder) whose handover moved it',
  `table_name` enum('Votes','Tally') NOT NULL,
  `row_id` int(11) NOT NULL COMMENT 'Votes.id or Tally.id',
  `side` enum('voter','votee') NOT NULL COMMENT 'Which column moved',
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
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `game_id` int(4) unsigned NOT NULL DEFAULT '0',
  `role_name` varchar(100) DEFAULT NULL,
  `role_id` int(2) unsigned NOT NULL DEFAULT '1',
  `side` enum('Good','Evil','Other') DEFAULT NULL,
  `result_override` enum('Won','Lost') DEFAULT NULL,
  `game_action` enum('none','alive','dead','all') NOT NULL DEFAULT 'none',
  `ga_desc` mediumtext,
  `ga_text` enum('','on') NOT NULL DEFAULT '',
  `ga_group` varchar(50) DEFAULT NULL,
  `ga_lock` smallint(1) DEFAULT NULL,
  `mod_comment` mediumtext,
  `update_time` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `death_phase` enum('','Alive','Day','Night') DEFAULT NULL,
  `death_day` smallint(2) DEFAULT NULL,
  `need_replace` tinyint(1) DEFAULT NULL,
  `automod_role_id` int(10) unsigned DEFAULT NULL,
  `automod_promoted_id` int(10) unsigned DEFAULT NULL,
  `need_to_confirm` tinyint(4) DEFAULT NULL,
  `tough_lives` tinyint(1) NOT NULL DEFAULT '0',
  `player_alias` varchar(50) DEFAULT NULL,
  `alias_color` varchar(7) NOT NULL DEFAULT '#000000',
  `loc_id` int(5) unsigned DEFAULT NULL,
  `modchat_id` int(5) unsigned DEFAULT NULL,
  `phys_move_limit` smallint(4) unsigned DEFAULT NULL,
  `phys_item_limit` int(4) unsigned DEFAULT NULL,
  `phys_moves` smallint(5) unsigned NOT NULL DEFAULT '0',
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
  CONSTRAINT `fk_Seats_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The places in a game (rebuild migration 21; was Players). Who holds each: Players';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Social_sites`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Social_sites` (
  `id` smallint(4) unsigned NOT NULL AUTO_INCREMENT,
  `site_name` varchar(200) NOT NULL,
  `url` varchar(200) DEFAULT NULL,
  `category` enum('Chatting','Gaming','Social Media','Personal','Other') NOT NULL,
  `link` varchar(200) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `site_name` (`site_name`)
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Social_users`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Social_users` (
  `site_id` smallint(4) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `user_info` varchar(200) NOT NULL,
  PRIMARY KEY (`site_id`,`user_id`),
  KEY `fk_Social_users_user_id` (`user_id`),
  CONSTRAINT `fk_Social_users_site_id` FOREIGN KEY (`site_id`) REFERENCES `Social_sites` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Social_users_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Stat_results`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Stat_results` (
  `stat_id` smallint(5) unsigned NOT NULL COMMENT 'The stat''s number (the old Stats.id; procedure stat_<id>)',
  `title` varchar(100) NOT NULL,
  `columns_json` longtext NOT NULL COMMENT 'The columns in order: key, label, kind (player, game, int, decimal, percent, date, text)' CHECK (json_valid(`columns_json`)),
  `row_count` int(10) unsigned NOT NULL DEFAULT 0,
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
  `stat_id` smallint(5) unsigned NOT NULL,
  `pos` int(10) unsigned NOT NULL COMMENT '1 for the first row',
  `data` longtext NOT NULL COMMENT 'One row: a JSON object keyed by the stat''s column keys' CHECK (json_valid(`data`)),
  PRIMARY KEY (`stat_id`,`pos`),
  CONSTRAINT `fk_Stat_rows_stat_id` FOREIGN KEY (`stat_id`) REFERENCES `Stat_results` (`stat_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Each Fun Statistic''s rows in order (rebuild migration 28)';
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Stats`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Stats` (
  `id` int(3) unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(100) NOT NULL DEFAULT 'Untitled',
  `sql` mediumtext NOT NULL,
  PRIMARY KEY (`id`)
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Tally`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Tally` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `game_id` int(10) unsigned NOT NULL,
  `day` int(11) NOT NULL,
  `votee` int(10) unsigned DEFAULT NULL,
  `voter` int(10) unsigned NOT NULL,
  `vote_article` int(11) NOT NULL,
  `vote_count` int(11) NOT NULL,
  `unvote` tinyint(1) NOT NULL DEFAULT '0',
  `unvote_article` int(11) DEFAULT NULL,
  `nightfall` tinyint(1) NOT NULL DEFAULT '0',
  `nightfall_article` int(11) DEFAULT NULL,
  `misc` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `game_id` (`game_id`,`day`),
  KEY `fk_Tally_votee` (`votee`),
  KEY `fk_Tally_voter` (`voter`),
  CONSTRAINT `fk_Tally_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Tally_votee` FOREIGN KEY (`votee`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Tally_voter` FOREIGN KEY (`voter`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Temporary table structure for view `Tally_display_inverted`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Tally_display_inverted` (
  `game_id` tinyint NOT NULL,
  `day` tinyint NOT NULL,
  `voter` tinyint NOT NULL,
  `total` tinyint NOT NULL,
  `votes_bgg` tinyint NOT NULL,
  `votes_html` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Temporary table structure for view `Tally_display_lhlv`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Tally_display_lhlv` (
  `game_id` tinyint NOT NULL,
  `day` tinyint NOT NULL,
  `votee` tinyint NOT NULL,
  `total` tinyint NOT NULL,
  `votes_bgg` tinyint NOT NULL,
  `votes_html` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Temporary table structure for view `Tally_display_lhv`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Tally_display_lhv` (
  `game_id` tinyint NOT NULL,
  `day` tinyint NOT NULL,
  `votee` tinyint NOT NULL,
  `total` tinyint NOT NULL,
  `votes_bgg` tinyint NOT NULL,
  `votes_html` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Temporary table structure for view `Tally_votes`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Tally_votes` (
  `game_id` tinyint NOT NULL,
  `day` tinyint NOT NULL,
  `voter` tinyint NOT NULL,
  `votee` tinyint NOT NULL,
  `vote_count` tinyint NOT NULL,
  `unvoted` tinyint NOT NULL,
  `nightfall` tinyint NOT NULL,
  `vote_article` tinyint NOT NULL,
  `unvote_article` tinyint NOT NULL,
  `nightfall_article` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Table structure for table `Timezones`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Timezones` (
  `zone` varchar(1) NOT NULL,
  `GMT` int(11) NOT NULL,
  `description` varchar(75) NOT NULL DEFAULT '',
  PRIMARY KEY (`zone`),
  UNIQUE KEY `GMT` (`GMT`)
);
/*!40101 SET character_set_client = @saved_cs_client */;


--
-- Table structure for table `User_levels`
-- (the names of Users.level; rebuild migration 17. Its rows are part of the
-- structure, so they are here rather than in the data dump.)
--

CREATE TABLE `User_levels` (
  `id` tinyint(3) unsigned NOT NULL,
  `name` varchar(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) COMMENT='User levels (Users.level); rebuild migration 17';
INSERT INTO `User_levels` (`id`, `name`) VALUES (0,'Blocked'),(1,'Admin'),(2,'Staff'),(3,'Player');

--
-- Table structure for table `Users`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Users` (
  `id` int(3) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(50) NOT NULL DEFAULT '',
  `password` varchar(255) NOT NULL DEFAULT 'none',
  `level` tinyint(3) unsigned NOT NULL DEFAULT 3,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`),
  KEY `fk_Users_level` (`level`),
  CONSTRAINT `fk_Users_level` FOREIGN KEY (`level`) REFERENCES `User_levels` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Users_name_trimmed` CHECK (CHAR_LENGTH(`name`) > 0 AND `name` NOT REGEXP '^[[:space:]]|[[:space:]]$')
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Temporary table structure for view `Users_game_all`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Users_game_all` (
  `game_id` tinyint NOT NULL,
  `user_id` tinyint NOT NULL,
  `type` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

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
-- Temporary table structure for view `Users_result_count`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Users_result_count` (
  `user_id` tinyint NOT NULL,
  `result` tinyint NOT NULL,
  `count` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Temporary table structure for view `Users_result_side_count`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Users_result_side_count` (
  `user_id` tinyint NOT NULL,
  `result` tinyint NOT NULL,
  `side` tinyint NOT NULL,
  `count` tinyint NOT NULL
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
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(3) unsigned NOT NULL,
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
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `game_id` int(10) unsigned NOT NULL,
  `article_id` int(11) NOT NULL,
  `day` int(11) NOT NULL,
  `voter` int(10) unsigned NOT NULL,
  `votee` int(10) unsigned DEFAULT NULL,
  `type` varchar(20) NOT NULL,
  `misc` mediumtext,
  `valid` tinyint(1) NOT NULL DEFAULT '1',
  `edited` tinyint(1) NOT NULL,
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
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Temporary table structure for view `Votes_log`
--

SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE TABLE `Votes_log` (
  `game_id` tinyint NOT NULL,
  `article_id` tinyint NOT NULL,
  `day` tinyint NOT NULL,
  `voter` tinyint NOT NULL,
  `type` tinyint NOT NULL,
  `votee` tinyint NOT NULL,
  `misc` tinyint NOT NULL,
  `time_stamp` tinyint NOT NULL,
  `valid` tinyint NOT NULL,
  `edited` tinyint NOT NULL
) ENGINE=MyISAM */;
SET character_set_client = @saved_cs_client;

--
-- Table structure for table `Wolfy_awards`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Wolfy_awards` (
  `id` int(2) unsigned NOT NULL AUTO_INCREMENT,
  `award` varchar(50) NOT NULL,
  PRIMARY KEY (`id`)
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Wolfy_games`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Wolfy_games` (
  `award_id` int(2) unsigned NOT NULL,
  `game_id` int(3) unsigned NOT NULL,
  `year` int(4) NOT NULL,
  `award_post` int(10) NOT NULL,
  PRIMARY KEY (`award_id`,`game_id`,`year`),
  KEY `fk_Wolfy_games_game_id` (`game_id`),
  CONSTRAINT `fk_Wolfy_games_award_id` FOREIGN KEY (`award_id`) REFERENCES `Wolfy_awards` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Wolfy_games_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Wolfy_players`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Wolfy_players` (
  `award_id` int(2) unsigned NOT NULL,
  `user_id` int(3) unsigned NOT NULL,
  `year` int(4) NOT NULL,
  `award_post` int(10) NOT NULL,
  PRIMARY KEY (`award_id`,`user_id`,`year`),
  KEY `fk_Wolfy_players_user_id` (`user_id`),
  CONSTRAINT `fk_Wolfy_players_award_id` FOREIGN KEY (`award_id`) REFERENCES `Wolfy_awards` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Wolfy_players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `Wotw`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `Wotw` (
  `id` int(3) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(3) unsigned NOT NULL,
  `num` int(3) NOT NULL,
  `start_date` date DEFAULT NULL,
  `thread_id` int(11) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_Wotw_user_id` (`user_id`),
  CONSTRAINT `fk_Wotw_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Final view structure for view `Moderators_active`
--

/*!50001 DROP TABLE IF EXISTS `Moderators_active`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Moderators_active` AS select `Users`.`name` AS `name` from `Users` where exists(select NULL AS `NULL` from `Moderators` where `Moderators`.`user_id` = `Users`.`id` and exists(select NULL AS `NULL` from `Games` where `Moderators`.`game_id` = `Games`.`id` and `Games`.`status` = 'In Progress' limit 1) limit 1) order by `Users`.`name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Players_active`
--

/*!50001 DROP TABLE IF EXISTS `Players_active`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Players_active` AS select `Users`.`name` AS `name` from `Users` where exists(select NULL AS `NULL` from `Players_all` where `Players_all`.`user_id` = `Users`.`id` and exists(select NULL AS `NULL` from `Games` where `Players_all`.`game_id` = `Games`.`id` and `Games`.`status` = 'In Progress' limit 1) limit 1) order by `Users`.`name` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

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
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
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
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Players_r` AS SELECT DISTINCT p.game_id AS game_id, p.user_id AS user_id, s.death_phase AS death_phase, s.death_day AS death_day, s.player_alias AS player_alias FROM Players p JOIN Seats s ON s.id = p.seat_id WHERE NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number) ORDER BY game_id, user_id */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Players_result`
--

/*!50001 DROP TABLE IF EXISTS `Players_result`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Players_result` AS SELECT g.id AS game_id, pa.user_id AS user_id, pa.original_id AS original_id, CASE WHEN s.result_override IS NOT NULL THEN s.result_override WHEN g.winner = '' OR s.side = '' OR s.side IS NULL THEN 'Unknown' WHEN g.winner = 'Other' THEN 'Other' WHEN g.winner = s.side THEN 'Won' ELSE 'Lost' END AS result FROM Games g JOIN Players_all pa ON pa.game_id = g.id JOIN Players f ON f.game_id = pa.game_id AND f.user_id = pa.original_id AND f.holder_number = 1 JOIN Seats s ON s.id = f.seat_id JOIN Users u ON u.id = pa.user_id WHERE g.number IS NOT NULL AND g.number <> 0 ORDER BY g.id, pa.user_id */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Tally_display_inverted`
--

/*!50001 DROP TABLE IF EXISTS `Tally_display_inverted`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Tally_display_inverted` AS select `Tally_votes`.`game_id` AS `game_id`,`Tally_votes`.`day` AS `day`,`Tally_votes`.`voter` AS `voter`,count(0) AS `total`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('[-]',concat(`Tally_votes`.`votee`,'(',`Tally_votes`.`vote_count`,')'),'[/-]'),concat(`Tally_votes`.`votee`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_bgg`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('<strike>',concat(`Tally_votes`.`votee`,'(',`Tally_votes`.`vote_count`,')'),'</strike>'),concat(`Tally_votes`.`votee`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_html` from `Tally_votes` group by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`voter` order by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`voter` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Tally_display_lhlv`
--

/*!50001 DROP TABLE IF EXISTS `Tally_display_lhlv`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Tally_display_lhlv` AS select `Tally_votes`.`game_id` AS `game_id`,`Tally_votes`.`day` AS `day`,`Tally_votes`.`votee` AS `votee`,sum(if(`Tally_votes`.`unvoted` = 'Yes',0,1)) AS `total`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('[-]',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'[/-]'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_bgg`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('<strike>',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'</strike>'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_html` from `Tally_votes` group by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`votee` order by `Tally_votes`.`game_id`,`Tally_votes`.`day`,if(`Tally_votes`.`votee` = 'nightfall',NULL,1) desc,sum(if(`Tally_votes`.`unvoted` = 'Yes',0,1)) desc,max(if(`Tally_votes`.`unvoted` = 'Yes',NULL,`Tally_votes`.`vote_count`)) */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Tally_display_lhv`
--

/*!50001 DROP TABLE IF EXISTS `Tally_display_lhv`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Tally_display_lhv` AS select `Tally_votes`.`game_id` AS `game_id`,`Tally_votes`.`day` AS `day`,`Tally_votes`.`votee` AS `votee`,sum(if(`Tally_votes`.`unvoted` = 'Yes',0,1)) AS `total`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('[-]',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'[/-]'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_bgg`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('<strike>',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'</strike>'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_html` from `Tally_votes` group by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`votee` order by `Tally_votes`.`game_id`,`Tally_votes`.`day`,if(`Tally_votes`.`votee` = 'nightfall',NULL,1) desc,sum(if(`Tally_votes`.`unvoted` = 'Yes',0,1)) desc,min(if(`Tally_votes`.`unvoted` = 'Yes',NULL,`Tally_votes`.`vote_count`)) */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Tally_votes`
--

/*!50001 DROP TABLE IF EXISTS `Tally_votes`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Tally_votes` AS (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`u2`.`name` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,'No','Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,'No','Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from ((`Tally` join `Users` `u1`) join `Users` `u2`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` = `u2`.`id`) union (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`Tally`.`misc` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,'No','Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,'No','Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from (`Tally` join `Users` `u1`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` is null) order by `game_id`,`day`,`vote_count` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Users_game_all`
--

/*!50001 DROP TABLE IF EXISTS `Users_game_all`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_game_all` AS SELECT p.game_id AS game_id, p.user_id AS user_id, IF(p.holder_number = 1, 'player', 'replacement') AS type FROM Players p UNION SELECT m.game_id, m.user_id, 'moderator' FROM Moderators m ORDER BY game_id, user_id */;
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
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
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
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_game_totals` AS select `Players_all`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_played` from ((`Users` join `Players_all`) join `Games`) where `Games`.`number` <> 0 and `Users`.`id` = `Players_all`.`user_id` and `Players_all`.`game_id` = `Games`.`id` and `Games`.`status` in ('In Progress','Finished') group by `Users`.`name` order by count(0) desc */;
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
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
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
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_modded_totals` AS select `Moderators`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_moderated` from ((`Users` join `Moderators`) join `Games`) where `Moderators`.`user_id` <> 306 and `Games`.`number` <> 0 and `Users`.`id` = `Moderators`.`user_id` and `Moderators`.`game_id` = `Games`.`id` and `Games`.`status` in ('In Progress','Finished') group by `Users`.`name` order by count(0) desc */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Users_result_count`
--

/*!50001 DROP TABLE IF EXISTS `Users_result_count`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_result_count` AS (select `Players_result`.`user_id` AS `user_id`,`Players_result`.`result` AS `result`,count(0) AS `count` from `Players_result` group by `Players_result`.`user_id`,`Players_result`.`result`) union (select `Players_result`.`user_id` AS `user_id`,'Total' AS `result`,count(0) AS `count` from `Players_result` where `Players_result`.`result` = 'Won' or `Players_result`.`result` = 'Lost' group by `Players_result`.`user_id`) order by `user_id`,`result` = 'Unknown',`result` = 'Other',`result` = 'Lost',`result` = 'Won' */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;

--
-- Final view structure for view `Users_result_side_count`
--

/*!50001 DROP TABLE IF EXISTS `Users_result_side_count`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_result_side_count` AS (SELECT pr.user_id AS user_id, pr.result AS result, s.side AS side, COUNT(0) AS count FROM Players_result pr JOIN Players f ON f.game_id = pr.game_id AND f.user_id = pr.original_id AND f.holder_number = 1 JOIN Seats s ON s.id = f.seat_id WHERE pr.result <> 'Unknown' GROUP BY pr.result, s.side, pr.user_id) UNION (SELECT pr.user_id, 'Total', s.side, COUNT(0) FROM Players_result pr JOIN Players f ON f.game_id = pr.game_id AND f.user_id = pr.original_id AND f.holder_number = 1 JOIN Seats s ON s.id = f.seat_id WHERE pr.result <> 'Unknown' AND (pr.result = 'Won' OR pr.result = 'Lost') GROUP BY s.side, pr.user_id) ORDER BY user_id, side, result = 'Unknown', result = 'Other', result = 'Lost', result = 'Won' */;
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
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Users_series_result` AS SELECT g.series_id AS series_id, pa.user_id AS user_id, s.side AS side, g.winner AS winner FROM Players_all pa JOIN Games g ON g.id = pa.game_id JOIN Players f ON f.game_id = pa.game_id AND f.user_id = pa.original_id AND f.holder_number = 1 JOIN Seats s ON s.id = f.seat_id WHERE g.series_id IS NOT NULL AND g.status = 'Finished' */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;


--
-- Final view structure for view `Votes_log`
--

/*!50001 DROP TABLE IF EXISTS `Votes_log`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_uca1400_ai_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`dbuser`@`%` SQL SECURITY DEFINER */
/*!50001 VIEW `Votes_log` AS select `Votes`.`game_id` AS `game_id`,`Votes`.`article_id` AS `article_id`,`Votes`.`day` AS `day`,`u1`.`name` AS `voter`,`Votes`.`type` AS `type`,`u2`.`name` AS `votee`,`Votes`.`misc` AS `misc`,`Posts`.`time_stamp` AS `time_stamp`,if(`Votes`.`valid` = 1,'Yes','No') AS `valid`,if(`Votes`.`edited` = 1,'Yes','No') AS `edited` from ((`Posts` join `Users` `u1`) join (`Votes` left join `Users` `u2` on(`Votes`.`votee` = `u2`.`id`))) where `Votes`.`voter` = `u1`.`id` and `Votes`.`article_id` = `Posts`.`article_id` order by `Votes`.`day`,`Votes`.`article_id`,`Votes`.`type` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2019-07-15 10:34:01
