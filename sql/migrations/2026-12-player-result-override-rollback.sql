-- Undo 2026-12-player-result-override.sql: put back the Players_result
-- view as it was before it (taken from the live database, 2026-12-21) and
-- drop Players.result_override.
--
-- Run as root. Any win or loss a moderator recorded with the override is
-- lost; those players go back to the team rule.

SET NAMES utf8mb3 COLLATE utf8mb3_general_ci;
SET SESSION sql_mode = '';

-- 1. The view first, so it no longer names the column.
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_result` AS
select `g`.`id` AS `game_id`,`pa`.`user_id` AS `user_id`,`pa`.`original_id` AS `original_id`,if(`g`.`winner` = _latin1'' or `p`.`side` = _latin1'' or `p`.`side` is null,_latin1'Unknown',if(`g`.`winner` = _latin1'Other',_latin1'Other',if(`g`.`winner` = `p`.`side`,_latin1'Won',_latin1'Lost'))) AS `result` from (((`Games` `g` join `Players_all` `pa`) join `Players` `p`) join `Users` `u`) where `g`.`id` = `pa`.`game_id` and `pa`.`game_id` = `p`.`game_id` and `pa`.`original_id` = `p`.`user_id` and `g`.`number` is not null and `g`.`number` <> 0 and `u`.`id` = `pa`.`user_id` order by `g`.`id`,`pa`.`user_id`;

-- 2. The column.
ALTER TABLE Players DROP COLUMN result_override;
