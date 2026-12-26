-- Rebuild migration 39: automod's tables for the TypeScript port (Todd,
-- 2026-12-25; docs/rebuild/automod-plan.md, section 5).
--
-- AM_roles kept its rules as text the old Perl compared as text: role ids,
-- some zero-padded, in comma lists ('02','05'), in "02 or 21 as 02", and
-- the owner's own words in the same column. Since rebuild migration 03
-- dropped ZEROFILL, nothing matched them any more. They become:
--   AM_role_lists   one row per role id in a list (N0 knows, N0 view
--                   exclusions, view hits, promotion), with foreign keys;
--   n0_view_kind    none, user_choice or random (the list is the exclusions);
--   view_hits_all, view_show, view_show_role_id, view_show_text
--                   what a view hits and what a hit shows (NULL view_show:
--                   no view);
--   reveal_kind, reveal_text   what a death reveals.
-- action_desc becomes an enum (95 empty strings become NULL), attribute
-- loses its '' (1,076 roles: NULL).
-- On the VM's data (2026-12-25) seven view settings had no hit list or
-- nothing to show; they become "no view". All are in templates in Edit mode
-- and no game used them: roles 204, 365, 830 (no hit list) and 768, 1107,
-- 2042, 2043 (" as " followed by nothing). 130 empty-string view settings
-- meant "no view" already.
--
-- AM_template: the rule set moves into the table (`ruleset`; the files are
-- loaded at rollout by `npm run automod:rulesets`), and priest type
-- 'lynch' is called 'daykill' (4 templates).
--
-- Games: automod_state becomes the port's state enum (every automod game on
-- the VM is Finished: 'finished'); automod_wait_action_id is the outbox post
-- a step waits for; automod_running is dropped (Todd, 2026-12-25: the jobs
-- service runs once and its rounds never overlap; 2 Finished games had it
-- set).
--
-- Seats: automod_attributes (what the engine acts on; it used to search the
-- moderator comment for the word) and signup_checked_at (when the player
-- signed up or last said they're still coming).
--
-- AM_game_log: what automod did in a game and why, for the admin page (it
-- replaces the zCassyDebug chat rooms).
--
-- The originals are kept in Rebuild39_am_roles and Rebuild39_games for the
-- rollback (drop them at cutover).
--
-- Run as root on the werewolf database after migration 36. Migrations 38
-- (classic) and 40 (the jobs agent's outbox texts) touch other tables and
-- columns, so the three may run in any order.
-- Rollback: 2026-12-rebuild-39-automod-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

CREATE TABLE `Rebuild39_am_roles` (
  `id` int(10) unsigned NOT NULL,
  `action_desc` mediumtext DEFAULT NULL,
  `n0_knows` varchar(50) NOT NULL,
  `n0_view` varchar(100) NOT NULL,
  `view_result` mediumtext DEFAULT NULL,
  `reveal_as` varchar(50) NOT NULL,
  `promotion` varchar(50) NOT NULL,
  `attribute` enum('','Brutal','Tough','Tinker','White Hat') NOT NULL,
  PRIMARY KEY (`id`)
) COMMENT='AM_roles text columns before rebuild migration 39, for its rollback; drop at cutover';
INSERT INTO Rebuild39_am_roles (id, action_desc, n0_knows, n0_view, view_result, reveal_as, promotion, attribute)
SELECT id, action_desc, n0_knows, n0_view, view_result, reveal_as, promotion, attribute FROM AM_roles;

CREATE TABLE `Rebuild39_games` (
  `id` int(10) unsigned NOT NULL,
  `automod_state` varchar(50) DEFAULT NULL,
  `automod_running` datetime DEFAULT NULL,
  PRIMARY KEY (`id`)
) COMMENT='Games.automod_state and automod_running before rebuild migration 39, for its rollback; drop at cutover';
INSERT INTO Rebuild39_games (id, automod_state, automod_running)
SELECT id, automod_state, automod_running FROM Games WHERE automod_state IS NOT NULL OR automod_running IS NOT NULL;

-- ---------------------------------------------------------------- AM_roles

CREATE TABLE `AM_role_lists` (
  `am_role_id` int(10) unsigned NOT NULL COMMENT 'The template role the list belongs to',
  `list` enum('n0_knows','n0_view_exclude','view_hits','promotion') NOT NULL
    COMMENT 'n0_knows: learns at the start who holds these roles; n0_view_exclude: a random N0 view never falls on these; view_hits: a view of these is a hit; promotion: takes over the role of a dead player of these',
  `role_id` int(10) unsigned NOT NULL COMMENT 'A role (Roles.id) in the list',
  PRIMARY KEY (`am_role_id`, `list`, `role_id`),
  KEY `fk_AM_role_lists_role_id` (`role_id`),
  CONSTRAINT `fk_AM_role_lists_am_role_id` FOREIGN KEY (`am_role_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_AM_role_lists_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The role lists of an automod template role, one row per role (rebuild migration 39)';

-- Each list's items: the text without quotes and spaces, split at commas
-- (" or " in a view's hit list); numbers only ('none', 'all' and empty
-- items are not roles).
INSERT IGNORE INTO AM_role_lists (am_role_id, list, role_id)
SELECT x.id, x.list, CAST(j.item AS UNSIGNED)
  FROM (SELECT r.id, 'n0_knows' AS list, REPLACE(r.n0_knows, ' ', '') AS v FROM AM_roles r
        UNION ALL
        SELECT r.id, 'n0_view_exclude', REPLACE(REPLACE(r.n0_view, '''', ''), ' ', '') FROM AM_roles r
         WHERE r.n0_view NOT IN ('none', 'user_choice', 'random')
        UNION ALL
        SELECT r.id, 'view_hits', REPLACE(REPLACE(TRIM(SUBSTRING_INDEX(r.view_result, ' as ', 1)), ' or ', ','), ' ', '') FROM AM_roles r
         WHERE LOCATE(' as ', r.view_result) > 0
           AND TRIM(SUBSTRING(r.view_result, LOCATE(' as ', r.view_result) + 4)) <> ''
        UNION ALL
        SELECT r.id, 'promotion', REPLACE(r.promotion, ' ', '') FROM AM_roles r) x,
       JSON_TABLE(CONCAT('["', REPLACE(x.v, ',', '","'), '"]'), '$[*]' COLUMNS (item varchar(100) PATH '$')) j
 WHERE j.item REGEXP '^[0-9]+$';

ALTER TABLE `AM_roles`
  ADD COLUMN `n0_view_kind` enum('none','user_choice','random') NOT NULL DEFAULT 'none'
    COMMENT 'Night 0 view: none; user_choice (an ordinary View order on night 0); random (a random player, not of the roles in AM_role_lists n0_view_exclude nor a Tinker, when the template has random N0 views)' AFTER `group_name`,
  ADD COLUMN `view_hits_all` tinyint(1) NOT NULL DEFAULT 0
    COMMENT '1: a view of any player is a hit; else the roles in AM_role_lists view_hits' AFTER `n0_view_kind`,
  ADD COLUMN `view_show` enum('role','side','named','text') DEFAULT NULL
    COMMENT 'What a view shows: role (the role, or "can not determine"), side (likewise), named (is / is not view_show_role_id), text (is / is not view_show_text); NULL: no view' AFTER `view_hits_all`,
  ADD COLUMN `view_show_role_id` int(10) unsigned DEFAULT NULL COMMENT 'view_show named: the role a hit is shown as' AFTER `view_show`,
  ADD COLUMN `view_show_text` varchar(100) DEFAULT NULL COMMENT 'view_show text: the owner''s words for a hit' AFTER `view_show_role_id`,
  ADD COLUMN `reveal_kind` enum('none','role','side','both','text') NOT NULL DEFAULT 'role'
    COMMENT 'What the thread is told at this role''s death, when the template reveals: nothing, the role, the side, both, or reveal_text' AFTER `view_show_text`,
  ADD COLUMN `reveal_text` varchar(50) DEFAULT NULL COMMENT 'reveal_kind text: the owner''s words ("X was …")' AFTER `reveal_kind`,
  MODIFY COLUMN `attribute` enum('','Brutal','Tough','Tinker','White Hat') DEFAULT NULL;

UPDATE AM_roles r
   SET r.n0_view_kind = CASE WHEN r.n0_view IN ('none', 'user_choice') THEN r.n0_view ELSE 'random' END,
       r.view_hits_all = COALESCE(LOCATE(' as ', r.view_result) > 0
                          AND CONCAT(',', REPLACE(REPLACE(TRIM(SUBSTRING_INDEX(r.view_result, ' as ', 1)), ' or ', ','), ' ', ''), ',') LIKE '%,all,%', 0),
       r.reveal_kind = CASE WHEN r.reveal_as IN ('none', 'role', 'side', 'both') THEN r.reveal_as ELSE 'text' END,
       r.reveal_text = CASE WHEN r.reveal_as IN ('none', 'role', 'side', 'both') THEN NULL ELSE r.reveal_as END,
       r.action_desc = NULLIF(r.action_desc, ''),
       r.attribute = NULLIF(r.attribute, '');

-- A view: its hit list (roles or all) and what a hit shows. No hit list, or
-- nothing after " as ": no view.
UPDATE AM_roles r
   SET r.view_show = CASE
         WHEN NOT (r.view_hits_all OR EXISTS (SELECT 1 FROM AM_role_lists l WHERE l.am_role_id = r.id AND l.list = 'view_hits')) THEN NULL
         WHEN TRIM(SUBSTRING(r.view_result, LOCATE(' as ', r.view_result) + 4)) IN ('role', 'side') THEN TRIM(SUBSTRING(r.view_result, LOCATE(' as ', r.view_result) + 4))
         WHEN TRIM(SUBSTRING(r.view_result, LOCATE(' as ', r.view_result) + 4)) REGEXP '^[0-9]+$' THEN 'named'
         ELSE 'text' END
 WHERE LOCATE(' as ', r.view_result) > 0 AND TRIM(SUBSTRING(r.view_result, LOCATE(' as ', r.view_result) + 4)) <> '';
UPDATE AM_roles r
   SET r.view_show_role_id = IF(r.view_show = 'named', CAST(TRIM(SUBSTRING(r.view_result, LOCATE(' as ', r.view_result) + 4)) AS UNSIGNED), NULL),
       r.view_show_text = IF(r.view_show = 'text', TRIM(SUBSTRING(r.view_result, LOCATE(' as ', r.view_result) + 4)), NULL);
UPDATE AM_roles r SET r.view_hits_all = 0 WHERE r.view_show IS NULL;
DELETE l FROM AM_role_lists l JOIN AM_roles r ON r.id = l.am_role_id WHERE l.list = 'view_hits' AND r.view_show IS NULL;

ALTER TABLE `AM_roles`
  DROP COLUMN `n0_knows`,
  DROP COLUMN `n0_view`,
  DROP COLUMN `view_result`,
  DROP COLUMN `reveal_as`,
  DROP COLUMN `promotion`,
  MODIFY COLUMN `action_desc` enum('Kill','View','Guard','Protect','Block') DEFAULT NULL
    COMMENT 'The role''s action (Seats.ga_desc): Kill (with its group), View, Guard (bodyguard), Protect (martyr), Block (witch); NULL: none',
  MODIFY COLUMN `attribute` enum('Brutal','Tough','Tinker','White Hat') DEFAULT NULL
    COMMENT 'Brutal: takes a player with them at death; Tough: survives one kill; Tinker: views reversed; White Hat: revealed even when the template doesn''t reveal; NULL: none',
  MODIFY COLUMN `a_hidden` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: the player isn''t told of the attribute',
  MODIFY COLUMN `parity` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: counts with the wolves for parity',
  MODIFY COLUMN `promotion_parity` enum('yes','no') NOT NULL DEFAULT 'no' COMMENT 'yes: a promoted player keeps their own parity count; no: takes the new role''s',
  MODIFY COLUMN `require_role` tinyint(4) NOT NULL DEFAULT 1 COMMENT 'The player set (1, 2, …; AM_template.num_player_sets) the role is drawn from',
  MODIFY COLUMN `game_action` enum('none','alive','dead','all') NOT NULL DEFAULT 'none' COMMENT 'Who the action may target (Seats.game_action)',
  MODIFY COLUMN `group_name` varchar(100) DEFAULT NULL COMMENT 'The order group and chat room shared with the same group''s roles; NULL: none',
  ADD KEY `fk_AM_roles_view_show_role_id` (`view_show_role_id`),
  ADD CONSTRAINT `fk_AM_roles_view_show_role_id` FOREIGN KEY (`view_show_role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  COMMENT = 'The roles of an automod template; lists in AM_role_lists (rebuild migration 39)';

-- ---------------------------------------------------------------- AM_template

ALTER TABLE `AM_template` MODIFY COLUMN `priest_type` enum('none','choose','lynch','daykill','all','passive') NOT NULL DEFAULT 'none';
UPDATE AM_template SET priest_type = 'daykill' WHERE priest_type = 'lynch';
ALTER TABLE `AM_template`
  MODIFY COLUMN `priest_type` enum('none','choose','daykill','all','passive') NOT NULL DEFAULT 'none'
    COMMENT 'none; choose (the priest views a dead player); daykill (gets the day kill victims'' views); all (also the night kill victims''); passive (roles are revealed while a priest lives)',
  MODIFY COLUMN `num_player_sets` varchar(50) NOT NULL DEFAULT '0' COMMENT 'How many roles are drawn from each player set, comma-separated ("7,1,1"); they add up to num_players',
  MODIFY COLUMN `mode` enum('Edit','Test','Active') NOT NULL DEFAULT 'Edit' COMMENT 'Edit: being changed; Test: its owner (and admins) may start games; Active: anyone may',
  ADD COLUMN `ruleset` mediumtext NOT NULL DEFAULT '' COMMENT 'The rules post (BBCode) Cassandra puts at the head of each game; <daykill> (or <lynch>), <night> and <tiebreaker> are filled in' AFTER `description`,
  COMMENT = 'Automod templates: the rules Cassandra moderates a game by (rebuild migration 39)';

-- ---------------------------------------------------------------- Games

UPDATE Games SET automod_state = IF(automod_id IS NULL, NULL, IF(status = 'Sign-up', 'signup', 'finished'));
ALTER TABLE `Games`
  DROP COLUMN `automod_running`,
  MODIFY COLUMN `automod_state` enum('signup','night0','night','dawn_wait','day','dusk_wait','daykill_wait','finished') DEFAULT NULL
    COMMENT 'Where automod is in the game (docs/rebuild/automod-plan.md); NULL: not an automod game',
  MODIFY COLUMN `automod_timestamp` datetime DEFAULT NULL COMMENT 'Automod: when the game was made, then each dawn (activity checks, empty sign-ups)',
  MODIFY COLUMN `automod_weekend` tinyint(1) DEFAULT NULL COMMENT 'Automod: 1 runs over weekends; NULL: no deadline falls on Saturday or Sunday (US Central)',
  MODIFY COLUMN `automod_phase_change` datetime DEFAULT NULL COMMENT 'Automod: when the current phase began (Fast games time their deadlines from it)',
  ADD COLUMN `automod_wait_action_id` int(10) unsigned DEFAULT NULL
    COMMENT 'Automod: the outbox post (Bgg_actions) the game waits for: sent, and read by the vote scanner' AFTER `automod_state`,
  ADD KEY `fk_Games_automod_wait_action_id` (`automod_wait_action_id`),
  ADD CONSTRAINT `fk_Games_automod_wait_action_id` FOREIGN KEY (`automod_wait_action_id`) REFERENCES `Bgg_actions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------- Seats

ALTER TABLE `Seats`
  ADD COLUMN `automod_attributes` set('Brutal','Tough','Tinker','White Hat') DEFAULT NULL
    COMMENT 'Automod: the attributes the seat''s role carries (its template role''s, plus a random Tinker or White Hat)' AFTER `automod_promoted_id`,
  ADD COLUMN `signup_checked_at` datetime DEFAULT NULL
    COMMENT 'When the player signed up or last confirmed they''re still coming (automod asks after 7 days)' AFTER `need_to_confirm`;

-- ---------------------------------------------------------------- AM_game_log

CREATE TABLE `AM_game_log` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `game_id` int(10) unsigned NOT NULL,
  `logged_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) COMMENT 'When (US Central)',
  `step` varchar(30) NOT NULL COMMENT 'The engine step that wrote it (start, dawn, dusk, daykill, …)',
  `message` varchar(1000) NOT NULL COMMENT 'What automod did and why',
  PRIMARY KEY (`id`),
  KEY `AM_game_log_game` (`game_id`, `id`),
  CONSTRAINT `fk_AM_game_log_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='What automod did in each game, for the admin page (rebuild migration 39; replaces the zCassyDebug rooms)';

SET @skip_triggers = NULL;
