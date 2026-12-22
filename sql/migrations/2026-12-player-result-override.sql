-- Issue #14, part 1: let a moderator record a win or a loss for one player,
-- whatever their team and the game's winner.
--
-- Players.result_override is empty (NULL) for every existing row, and then
-- the result comes from the team rule exactly as before. 'Won' or 'Lost'
-- replaces it. The override sits on the seat (the Players row), so everyone
-- who held the seat through replacements gets it, as with the team (side).
--
-- Run once, after a backup, as root (it recreates a view owned by
-- `dbuser`@`%`, as it is now). Safe for the site's code from before this
-- change: every INSERT into Players names its columns, and nothing reads
-- the new one yet.
-- To undo: 2026-12-player-result-override-rollback.sql

-- The view keeps the settings it was created with.
SET NAMES utf8mb3 COLLATE utf8mb3_general_ci;
SET SESSION sql_mode = '';

-- 1. The override.
ALTER TABLE Players
  ADD COLUMN result_override ENUM('Won','Lost') NULL DEFAULT NULL AFTER side;

-- 2. Players_result: a set override wins; otherwise the old rule
--    (Unknown if the winner or the team isn't set, Other if the game's
--    winner is Other, then Won or Lost by team).
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_result` AS
select g.id AS game_id, pa.user_id AS user_id, pa.original_id AS original_id,
       case
         when p.result_override is not null then p.result_override
         when g.winner = _latin1'' or p.side = _latin1'' or p.side is null then _latin1'Unknown'
         when g.winner = _latin1'Other' then _latin1'Other'
         when g.winner = p.side then _latin1'Won'
         else _latin1'Lost'
       end AS result
  from Games g
  join Players_all pa on pa.game_id = g.id
  join Players p on p.game_id = pa.game_id and p.user_id = pa.original_id
  join Users u on u.id = pa.user_id
 where g.number is not null and g.number <> 0
 order by g.id, pa.user_id;
