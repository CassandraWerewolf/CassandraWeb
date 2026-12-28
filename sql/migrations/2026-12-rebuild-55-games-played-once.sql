-- Rebuild migration 55: games played counts each game once.
--
-- Users_game_totals counted rows of the Players_all view, which has one row
-- per seat a person held. Someone who played their own seat and also came in
-- as a replacement for another seat in the same game (141 cases on
-- production's data, 100 people) had that game counted twice. Todd decided
-- (2026-12-28) that games played means games: the view now counts distinct
-- games straight from Players. Everything built on it follows:
-- Users_game_ranks, the ranks page (ranks_played), a player's page
-- (player_summary) and Fun Statistics 6, 19, 20 and 28.
--
-- It is also about 13 times faster: Players_all works out, for every row,
-- whether the seat was taken over, then sorts and removes duplicates; these
-- counts need only who was in which game. (VM, real data: 21 ms instead of
-- 283 ms.) Players_all itself is unchanged.
--
-- Run as root, any time: the old and new code read the view the same way.
-- Running it again changes nothing. Rollback:
-- 2026-12-rebuild-55-games-played-once-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER VIEW `Users_game_totals` AS
select p.user_id AS user_id, u.name AS name, count(distinct p.game_id) AS games_played
  from Players p
  join Users u on u.id = p.user_id
  join Games g on g.id = p.game_id
 where g.number <> 0 and g.status in ('In Progress','Finished')
 group by p.user_id, u.name
 order by count(distinct p.game_id) desc;
