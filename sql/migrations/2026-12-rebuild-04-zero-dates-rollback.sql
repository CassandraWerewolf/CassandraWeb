-- Undo 2026-12-rebuild-04-zero-dates.sql: put back every value it replaced
-- (the zero dates and the one year-only birthday, from Rebuild_zero_dates),
-- then the old column definitions and zero defaults.
--
-- Run as root, with the site stopped, and only while Rebuild_zero_dates still
-- exists. Rows the site wrote since the migration keep their values; a NULL
-- written since then into a column that goes back to NOT NULL becomes a zero
-- date (non-strict mode, as the old site runs).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = '';

-- 1. The old values. Explicitly setting Players.update_time stops its
--    ON UPDATE from replacing it.
UPDATE Chat_users u JOIN Rebuild_zero_dates z
    ON z.tbl = 'Chat_users' AND z.col = 'open' AND z.k1 = u.user_id AND z.k2 = u.room_id
   SET u.open = z.old_value;
UPDATE Chat_users u JOIN Rebuild_zero_dates z
    ON z.tbl = 'Chat_users' AND z.col = 'last_view' AND z.k1 = u.user_id AND z.k2 = u.room_id
   SET u.last_view = z.old_value;
UPDATE Chat_users u JOIN Rebuild_zero_dates z
    ON z.tbl = 'Chat_users' AND z.col = 'close' AND z.k1 = u.user_id AND z.k2 = u.room_id
   SET u.close = z.old_value;
UPDATE Chat_rooms t JOIN Rebuild_zero_dates z
    ON z.tbl = 'Chat_rooms' AND z.col = 'created' AND z.k1 = t.id
   SET t.created = z.old_value;
UPDATE Games t JOIN Rebuild_zero_dates z
    ON z.tbl = 'Games' AND z.col = 'start_date' AND z.k1 = t.id
   SET t.start_date = z.old_value;
UPDATE Games t JOIN Rebuild_zero_dates z
    ON z.tbl = 'Games' AND z.col = 'end_date' AND z.k1 = t.id
   SET t.end_date = z.old_value;
UPDATE Games t JOIN Rebuild_zero_dates z
    ON z.tbl = 'Games' AND z.col = 'automod_phase_change' AND z.k1 = t.id
   SET t.automod_phase_change = z.old_value;
UPDATE Players t JOIN Rebuild_zero_dates z
    ON z.tbl = 'Players' AND z.col = 'update_time' AND z.k1 = t.user_id AND z.k2 = t.game_id
   SET t.update_time = z.old_value;
UPDATE Bio t JOIN Rebuild_zero_dates z
    ON z.tbl = 'Bio' AND z.col = 'b_date' AND z.k1 = t.user_id
   SET t.b_date = z.old_value;
UPDATE Wotw t JOIN Rebuild_zero_dates z
    ON z.tbl = 'Wotw' AND z.col = 'start_date' AND z.k1 = t.id
   SET t.start_date = z.old_value;

-- 2. The old definitions.
ALTER TABLE Chat_rooms MODIFY created datetime NOT NULL;
ALTER TABLE Games
  MODIFY start_date datetime NOT NULL DEFAULT '0000-00-00 00:00:00',
  MODIFY automod_phase_change datetime NOT NULL;
ALTER TABLE Players MODIFY update_time timestamp NOT NULL DEFAULT '0000-00-00 00:00:00' ON UPDATE current_timestamp();
ALTER TABLE Wotw MODIFY start_date date NOT NULL;
ALTER TABLE Posts ALTER COLUMN time_stamp SET DEFAULT '0000-00-00 00:00:00';

-- 3. The log is no longer needed.
DROP TABLE Rebuild_zero_dates;
