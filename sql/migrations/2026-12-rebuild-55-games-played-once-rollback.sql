-- Rollback of rebuild migration 55: games played counts one per seat again
-- (rows of Players_all), as before 2026-12-28.
--
-- Run as root. Running it again changes nothing.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER VIEW `Users_game_totals` AS
select `Players_all`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_played` from ((`Users` join `Players_all`) join `Games`) where `Games`.`number` <> 0 and `Users`.`id` = `Players_all`.`user_id` and `Players_all`.`game_id` = `Games`.`id` and `Games`.`status` in ('In Progress','Finished') group by `Users`.`name` order by count(0) desc;
