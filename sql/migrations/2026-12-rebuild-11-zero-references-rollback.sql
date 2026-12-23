-- Undo 2026-12-rebuild-11-zero-references.sql: the 0 references back, the
-- deleted rows back, Tally_votes with `votee = 0`, and Items.template_id
-- required again.
--
-- Run as root, with the site stopped, while the Rebuild_zero_* tables exist.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

UPDATE Votes v       JOIN Rebuild_zero_refs z ON z.tbl = 'Votes'       AND z.k1 = v.id SET v.votee = 0;
UPDATE Tally t       JOIN Rebuild_zero_refs z ON z.tbl = 'Tally'       AND z.k1 = t.id SET t.votee = 0;
UPDATE Game_orders o JOIN Rebuild_zero_refs z ON z.tbl = 'Game_orders' AND z.k1 = o.id SET o.target_id = 0, o.last_updated = o.last_updated;
UPDATE Players p     JOIN Rebuild_zero_refs z ON z.tbl = 'Players'     AND z.k1 = p.user_id AND z.k2 = p.game_id SET p.modchat_id = 0, p.update_time = p.update_time;
UPDATE Items i       JOIN Rebuild_zero_refs z ON z.tbl = 'Items'       AND z.k1 = i.id SET i.template_id = 0;
ALTER TABLE Items MODIFY template_id int(5) unsigned NOT NULL;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_votes` AS (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`u2`.`name` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,'No','Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,'No','Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from ((`Tally` join `Users` `u1`) join `Users` `u2`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` = `u2`.`id`) union (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`Tally`.`misc` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,'No','Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,'No','Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from (`Tally` join `Users` `u1`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` = 0) order by `game_id`,`day`,`vote_count`;

INSERT INTO Moderators    SELECT * FROM Rebuild_zero_deleted_moderators;
INSERT INTO Chat_messages SELECT * FROM Rebuild_zero_deleted_chat_messages;
INSERT INTO Social_users  SELECT * FROM Rebuild_zero_deleted_social_users;
INSERT INTO Replacements  SELECT * FROM Rebuild_zero_deleted_replacements;
INSERT INTO Wotw          SELECT * FROM Rebuild_zero_deleted_wotw;

DROP TABLE Rebuild_zero_refs, Rebuild_zero_deleted_moderators, Rebuild_zero_deleted_chat_messages,
           Rebuild_zero_deleted_social_users, Rebuild_zero_deleted_replacements, Rebuild_zero_deleted_wotw;
