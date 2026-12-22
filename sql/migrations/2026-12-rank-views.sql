-- Faster player and moderator ranks.
--
-- Users_game_ranks and Users_modded_ranks worked out each person's rank by
-- comparing them with every other person (a self-join), about 3 million
-- comparisons for the player list. RANK() sorts the list once instead. The
-- results are the same: rank = 1 + the number of people with a higher
-- total, so ties share a rank and the next rank is skipped (1, 2, 2, 4).
-- Checked 2026-12-22 against the real data in the dev VM: every row
-- identical; the full player list went from 455 ms to 82 ms.
--
-- Same view names and columns, so it is safe before or after any code
-- deploy. Run as root (the views stay owned by `dbuser`@`%`).
-- To undo: 2026-12-rank-views-rollback.sql

SET NAMES utf8mb3 COLLATE utf8mb3_general_ci;
SET SESSION sql_mode = '';

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_ranks` AS
select `t`.`user_id` AS `user_id`, `t`.`name` AS `name`, `t`.`games_played` AS `games_played`,
       rank() over (order by `t`.`games_played` desc) AS `rank`
  from `Users_game_totals` `t`
 order by `t`.`games_played` desc, `t`.`name`;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_modded_ranks` AS
select `t`.`user_id` AS `user_id`, `t`.`name` AS `name`, `t`.`games_moderated` AS `games_moderated`,
       rank() over (order by `t`.`games_moderated` desc) AS `rank`
  from `Users_modded_totals` `t`
 order by `t`.`games_moderated` desc, `t`.`name`;
