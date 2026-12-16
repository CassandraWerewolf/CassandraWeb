-- Game_day_log: when each phase of a game began, for the mobile chat's Day/Night labels.
--
-- The table has been in the schema since 2008 but nothing wrote to it. From this
-- change on, one row per game, phase and day:
--   - the post collector (bin/insert_votes_db.pl) logs a dawn or dusk with the
--     time the moderator posted it, and article_id names that post;
--   - a phase set by hand on the game page logs the time of the edit, with no
--     article_id (werewolf/php/game_day_log.php).
-- The first time logged for a phase is kept, so a replayed thread adds nothing.
-- change_time is US Central, like Posts.time_stamp (the database runs in
-- America/Chicago). The unique key also serves lookups by game.
--
-- Safe to run before the deploy: the old code never reads or writes this table.
-- To undo: ALTER TABLE Game_day_log DROP INDEX game_phase_day, DROP COLUMN article_id;

ALTER TABLE Game_day_log
  ADD COLUMN article_id INT NULL AFTER change_time,
  ADD UNIQUE KEY game_phase_day (game_id, phase, day);
