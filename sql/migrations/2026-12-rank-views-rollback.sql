-- Undo 2026-12-rank-views.sql: put back the self-join rank views as they
-- were before it (taken from werewolf_schema.sql). Run as root.

SET NAMES utf8mb3 COLLATE utf8mb3_general_ci;
SET SESSION sql_mode = '';

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_ranks` AS select `a`.`user_id` AS `user_id`,`a`.`name` AS `name`,`a`.`games_played` AS `games_played`,count(`b`.`games_played`) AS `rank` from (`Users_game_totals` `a` join `Users_game_totals` `b`) where ((`a`.`games_played` < `b`.`games_played`) or ((`a`.`games_played` = `b`.`games_played`) and (`a`.`user_id` = `b`.`user_id`))) group by `a`.`user_id`,`a`.`name`,`a`.`games_played` order by `a`.`games_played` desc,`a`.`name`;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_modded_ranks` AS select `a`.`user_id` AS `user_id`,`a`.`name` AS `name`,`a`.`games_moderated` AS `games_moderated`,count(`b`.`games_moderated`) AS `rank` from (`Users_modded_totals` `a` join `Users_modded_totals` `b`) where ((`a`.`games_moderated` < `b`.`games_moderated`) or ((`a`.`games_moderated` = `b`.`games_moderated`) and (`a`.`user_id` = `b`.`user_id`))) group by `a`.`user_id`,`a`.`name`,`a`.`games_moderated` order by `a`.`games_moderated` desc,`a`.`name`;
