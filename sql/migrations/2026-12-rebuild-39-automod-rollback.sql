-- Rollback of rebuild migration 39 (automod).
--
-- The old text columns of AM_roles, Games.automod_state and
-- automod_running come back from the Rebuild39_* tables; a role added since
-- gets its texts rebuilt from the new columns (role ids unpadded, as the
-- editor of rebuild migration 03 onwards would write them). Rule sets
-- saved in AM_template.ruleset, the log and the new seat columns are lost.
-- Run as root on the werewolf database, with the procedures that use the
-- new columns taken back first.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

-- AM_roles: the text columns.
ALTER TABLE `AM_roles`
  ADD COLUMN `n0_knows` varchar(50) NOT NULL DEFAULT 'none' AFTER `group_name`,
  ADD COLUMN `n0_view` varchar(100) NOT NULL DEFAULT 'none' AFTER `n0_knows`,
  ADD COLUMN `view_result` mediumtext DEFAULT NULL AFTER `n0_view`,
  ADD COLUMN `reveal_as` varchar(50) NOT NULL DEFAULT 'role' AFTER `view_result`,
  ADD COLUMN `promotion` varchar(50) NOT NULL DEFAULT 'none' AFTER `parity`,
  MODIFY COLUMN `action_desc` mediumtext DEFAULT NULL,
  MODIFY COLUMN `attribute` enum('','Brutal','Tough','Tinker','White Hat') DEFAULT NULL;

UPDATE AM_roles r JOIN Rebuild39_am_roles o ON o.id = r.id
   SET r.action_desc = o.action_desc, r.n0_knows = o.n0_knows, r.n0_view = o.n0_view,
       r.view_result = o.view_result, r.reveal_as = o.reveal_as, r.promotion = o.promotion,
       r.attribute = o.attribute;

UPDATE AM_roles r
   SET r.n0_knows = COALESCE((SELECT GROUP_CONCAT(l.role_id ORDER BY l.role_id) FROM AM_role_lists l
                               WHERE l.am_role_id = r.id AND l.list = 'n0_knows'), 'none'),
       r.n0_view = CASE r.n0_view_kind
                     WHEN 'random' THEN COALESCE((SELECT GROUP_CONCAT(CONCAT('''', l.role_id, '''') ORDER BY l.role_id) FROM AM_role_lists l
                                                   WHERE l.am_role_id = r.id AND l.list = 'n0_view_exclude'), 'none')
                     ELSE r.n0_view_kind END,
       r.view_result = IF(r.view_show IS NULL, NULL,
                          CONCAT(CONCAT_WS(' or ', IF(r.view_hits_all, 'all', NULL),
                                           (SELECT GROUP_CONCAT(l.role_id ORDER BY l.role_id SEPARATOR ' or ') FROM AM_role_lists l
                                             WHERE l.am_role_id = r.id AND l.list = 'view_hits')),
                                 ' as ',
                                 CASE r.view_show WHEN 'named' THEN r.view_show_role_id WHEN 'text' THEN r.view_show_text ELSE r.view_show END)),
       r.reveal_as = IF(r.reveal_kind = 'text', COALESCE(r.reveal_text, ''), r.reveal_kind),
       r.promotion = COALESCE((SELECT GROUP_CONCAT(l.role_id ORDER BY l.role_id) FROM AM_role_lists l
                                WHERE l.am_role_id = r.id AND l.list = 'promotion'), 'none'),
       r.attribute = COALESCE(r.attribute, '')
 WHERE r.id NOT IN (SELECT id FROM Rebuild39_am_roles);

ALTER TABLE `AM_roles`
  DROP FOREIGN KEY `fk_AM_roles_view_show_role_id`;
ALTER TABLE `AM_roles`
  DROP KEY `fk_AM_roles_view_show_role_id`,
  DROP COLUMN `n0_view_kind`,
  DROP COLUMN `view_hits_all`,
  DROP COLUMN `view_show`,
  DROP COLUMN `view_show_role_id`,
  DROP COLUMN `view_show_text`,
  DROP COLUMN `reveal_kind`,
  DROP COLUMN `reveal_text`,
  MODIFY COLUMN `attribute` enum('','Brutal','Tough','Tinker','White Hat') NOT NULL,
  MODIFY COLUMN `game_action` enum('none','alive','dead','all') NOT NULL DEFAULT 'none',
  MODIFY COLUMN `group_name` varchar(100) DEFAULT NULL,
  MODIFY COLUMN `a_hidden` tinyint(1) NOT NULL DEFAULT 0 COMMENT '0=false, 1=true',
  MODIFY COLUMN `parity` tinyint(1) NOT NULL DEFAULT 0 COMMENT '0=false,1=true',
  MODIFY COLUMN `promotion_parity` enum('yes','no') NOT NULL DEFAULT 'no' COMMENT 'Yes means keeps current parity status after promotion, does not gain promoted roles parity status.',
  MODIFY COLUMN `require_role` tinyint(4) NOT NULL DEFAULT 1,
  COMMENT = '';

DROP TABLE `AM_role_lists`;

-- AM_template.
ALTER TABLE `AM_template` MODIFY COLUMN `priest_type` enum('none','choose','lynch','daykill','all','passive') NOT NULL DEFAULT 'none';
UPDATE AM_template SET priest_type = 'lynch' WHERE priest_type = 'daykill';
ALTER TABLE `AM_template`
  MODIFY COLUMN `priest_type` enum('none','choose','lynch','all','passive') NOT NULL DEFAULT 'none' COMMENT 'if changed edit expand_priest_type in edit_functions.php',
  MODIFY COLUMN `num_player_sets` varchar(50) NOT NULL DEFAULT '0',
  MODIFY COLUMN `mode` enum('Edit','Test','Active') NOT NULL DEFAULT 'Edit',
  DROP COLUMN `ruleset`,
  COMMENT = '';

-- Games.
ALTER TABLE `Games`
  DROP FOREIGN KEY `fk_Games_automod_wait_action_id`;
ALTER TABLE `Games`
  DROP KEY `fk_Games_automod_wait_action_id`,
  DROP COLUMN `automod_wait_action_id`,
  MODIFY COLUMN `automod_state` varchar(50) DEFAULT NULL,
  MODIFY COLUMN `automod_timestamp` datetime DEFAULT NULL,
  MODIFY COLUMN `automod_weekend` tinyint(1) DEFAULT NULL,
  MODIFY COLUMN `automod_phase_change` datetime DEFAULT NULL,
  ADD COLUMN `automod_running` datetime DEFAULT NULL AFTER `automod_weekend`;
UPDATE Games g JOIN Rebuild39_games o ON o.id = g.id
   SET g.automod_state = o.automod_state, g.automod_running = o.automod_running;

-- Seats.
ALTER TABLE `Seats`
  DROP COLUMN `automod_attributes`,
  DROP COLUMN `signup_checked_at`;

DROP TABLE `AM_game_log`;
DROP TABLE `Rebuild39_am_roles`;
DROP TABLE `Rebuild39_games`;
SET @skip_triggers = NULL;
