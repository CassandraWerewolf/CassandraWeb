-- Rebuild migration 11: 0 used as "none" becomes NULL, and rows that point at
-- nothing (0) with nothing to repair them from are deleted.
--
-- A reference that means "none" must be NULL before it can have a foreign
-- key: 0 points at a row that doesn't exist. Approved by Todd 2026-12-23.
--
-- 0 → NULL:
--   Votes.votee (7,944) and Tally.votee (837)  a vote for something that isn't
--       a player ("nightfall", "no day kill"; the text is in misc) or "unvote
--       all". The tally functions already read NULL like 0 (IF(votee, …));
--       the view Tally_votes found these rows with `votee = 0` and now uses
--       `votee is null` (no user has id 0, so its first half never matched).
--   Game_orders.target_id (17)  an order without a target; NULL already meant
--       that for 36,679 orders.
--   Players.modchat_id (35)  no mod chat; NULL already meant that for 26,511.
--   Items.template_id (86)  corpses, which have no template; the column
--       becomes nullable.
--
-- Deleted (no game, player or site to attach them to):
--   Moderators with game 0 (28)  create_a_game.php added the creator as
--       moderator of "game 0" whenever inserting the game failed.
--   Chat_messages in room 0 (517)  Cassandra's physics notices (2016-2026)
--       sent to players without a mod chat; no one could see them, and they
--       don't record their game or player.
--   Social_users with site 0 (2)  there is no site 0; the pages never showed
--       them.
--   Replacements id 1 and Wotw id 267  every field 0 or empty.
--
-- Rebuild_zero_refs lists each row whose 0 became NULL, and the
-- Rebuild_zero_deleted_* tables keep the deleted rows, for the rollback.
--
-- Rollback: 2026-12-rebuild-11-zero-references-rollback.sql. Run as root,
-- with the site stopped, after migration 10.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';  -- a bad value fails loudly here

-- 1. Note every row that changes, before anything changes.
CREATE TABLE Rebuild_zero_refs (
  tbl varchar(30) NOT NULL,
  col varchar(30) NOT NULL,
  k1  int unsigned NOT NULL COMMENT 'the row''s id (Players: user_id)',
  k2  int unsigned NOT NULL DEFAULT 0 COMMENT 'Players: game_id',
  PRIMARY KEY (tbl, col, k1, k2)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 11: rows whose 0 reference became NULL, for the rollback';
INSERT INTO Rebuild_zero_refs (tbl, col, k1, k2)
            SELECT 'Votes',       'votee',       id,      0       FROM Votes       WHERE votee = 0
  UNION ALL SELECT 'Tally',       'votee',       id,      0       FROM Tally       WHERE votee = 0
  UNION ALL SELECT 'Game_orders', 'target_id',   id,      0       FROM Game_orders WHERE target_id = 0
  UNION ALL SELECT 'Players',     'modchat_id',  user_id, game_id FROM Players     WHERE modchat_id = 0
  UNION ALL SELECT 'Items',       'template_id', id,      0       FROM Items       WHERE template_id = 0;
CREATE TABLE Rebuild_zero_deleted_moderators    LIKE Moderators;
CREATE TABLE Rebuild_zero_deleted_chat_messages LIKE Chat_messages;
CREATE TABLE Rebuild_zero_deleted_social_users  LIKE Social_users;
CREATE TABLE Rebuild_zero_deleted_replacements  LIKE Replacements;
CREATE TABLE Rebuild_zero_deleted_wotw          LIKE Wotw;
INSERT INTO Rebuild_zero_deleted_moderators    SELECT * FROM Moderators    WHERE game_id = 0;
INSERT INTO Rebuild_zero_deleted_chat_messages SELECT * FROM Chat_messages WHERE room_id = 0;
INSERT INTO Rebuild_zero_deleted_social_users  SELECT * FROM Social_users  WHERE site_id = 0;
INSERT INTO Rebuild_zero_deleted_replacements  SELECT * FROM Replacements  WHERE id = 1 AND user_id = 0 AND game_id = 0 AND replace_id = 0;
INSERT INTO Rebuild_zero_deleted_wotw          SELECT * FROM Wotw          WHERE id = 267 AND user_id = 0;

-- 2. 0 → NULL. Players.update_time and Game_orders.last_updated change on
-- every update, so those keep their value explicitly.
ALTER TABLE Items MODIFY template_id int(5) unsigned DEFAULT NULL;
UPDATE Votes SET votee = NULL WHERE votee = 0;
UPDATE Tally SET votee = NULL WHERE votee = 0;
UPDATE Game_orders SET target_id = NULL, last_updated = last_updated WHERE target_id = 0;
UPDATE Players SET modchat_id = NULL, update_time = update_time WHERE modchat_id = 0;
UPDATE Items SET template_id = NULL WHERE template_id = 0;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_votes` AS (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`u2`.`name` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,'No','Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,'No','Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from ((`Tally` join `Users` `u1`) join `Users` `u2`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` = `u2`.`id`) union (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`Tally`.`misc` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,'No','Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,'No','Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from (`Tally` join `Users` `u1`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` is null) order by `game_id`,`day`,`vote_count`;

-- 3. The deletions.
DELETE m FROM Moderators m    JOIN Rebuild_zero_deleted_moderators    d ON d.user_id = m.user_id AND d.game_id = m.game_id;
DELETE c FROM Chat_messages c JOIN Rebuild_zero_deleted_chat_messages d ON d.id = c.id;
DELETE s FROM Social_users s  JOIN Rebuild_zero_deleted_social_users  d ON d.site_id = s.site_id AND d.user_id = s.user_id;
DELETE r FROM Replacements r  JOIN Rebuild_zero_deleted_replacements  d ON d.id = r.id;
DELETE w FROM Wotw w          JOIN Rebuild_zero_deleted_wotw          d ON d.id = w.id;

-- 4. Check.
SELECT tbl, col, COUNT(*) AS `0 → NULL` FROM Rebuild_zero_refs GROUP BY tbl, col ORDER BY tbl, col;
SELECT (SELECT COUNT(*) FROM Rebuild_zero_deleted_moderators) AS `moderators deleted`,
       (SELECT COUNT(*) FROM Rebuild_zero_deleted_chat_messages) AS `messages deleted`,
       (SELECT COUNT(*) FROM Rebuild_zero_deleted_social_users) AS `social rows deleted`,
       (SELECT COUNT(*) FROM Rebuild_zero_deleted_replacements) + (SELECT COUNT(*) FROM Rebuild_zero_deleted_wotw) AS `empty rows deleted`;
SELECT (SELECT COUNT(*) FROM Votes WHERE votee = 0) + (SELECT COUNT(*) FROM Tally WHERE votee = 0)
     + (SELECT COUNT(*) FROM Game_orders WHERE target_id = 0) + (SELECT COUNT(*) FROM Players WHERE modchat_id = 0)
     + (SELECT COUNT(*) FROM Items WHERE template_id = 0) + (SELECT COUNT(*) FROM Moderators WHERE game_id = 0)
     + (SELECT COUNT(*) FROM Chat_messages WHERE room_id = 0) + (SELECT COUNT(*) FROM Social_users WHERE site_id = 0)
     + (SELECT COUNT(*) FROM Replacements WHERE user_id = 0 OR game_id = 0 OR replace_id = 0)
     + (SELECT COUNT(*) FROM Wotw WHERE user_id = 0) AS `zero references left (want 0)`;
