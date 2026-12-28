-- Rebuild migration 04: replace zero dates ('0000-00-00 …') with real times
-- or NULL, and drop the zero-date defaults.
--
-- What a zero date meant, column by column, and what it becomes:
--   Chat_users.open       "sees the whole room": the room's creation time
--                         (no message is older than its room, so the same
--                         posts show), or for the 11 rooms with no creation
--                         time (finished games, no messages) the game's start.
--   Chat_users.last_view  "never viewed, all unread": the new open time, which
--                         leaves the same posts unread.
--   Chat_users.close      "window closed from the start" (one row, finished
--                         game): the new open time, so it stays closed. NULL
--                         would mean the window is open.
--   Chat_rooms.created    unknown: NULL.
--   Games.start_date      no date (mostly sub-threads): NULL.
--   Games.end_date        not ended (mostly sign-ups): NULL.
--   Games.automod_phase_change  no phase change recorded: NULL.
--   Players.update_time   never updated (only automod reads it): NULL.
--   Bio.b_date            not given: NULL (also one year-only date, which
--                         shows no age today either).
--   Wotw.start_date       unknown (weeks 0 and 283): NULL.
-- Columns that now hold NULL become nullable. Games.start_date and
-- Players.update_time default to NULL; Posts.time_stamp keeps NOT NULL and
-- loses its zero default (the post collector always sets it).
--
-- Every changed row's key and old value go into Rebuild_zero_dates, so the
-- rollback (2026-12-rebuild-04-zero-dates-rollback.sql) puts back exactly
-- those values; keep that table until the rollback is no longer needed.
--
-- Run as root, with the site stopped.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = '';

CREATE TABLE Rebuild_zero_dates (
  id        int unsigned NOT NULL AUTO_INCREMENT,
  tbl       varchar(64) NOT NULL,
  col       varchar(64) NOT NULL,
  k1        int unsigned NOT NULL COMMENT 'first primary-key column',
  k2        int unsigned DEFAULT NULL COMMENT 'second primary-key column, if any',
  old_value varchar(19) NOT NULL COMMENT 'the value before, as text',
  PRIMARY KEY (id),
  KEY tbl_col (tbl, col, k1, k2)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 04: rows whose zero date was replaced, for the rollback';

-- 1. Note every row that changes, before anything changes.
INSERT INTO Rebuild_zero_dates (tbl, col, k1, k2, old_value)
  SELECT 'Chat_users', 'open', user_id, room_id, CAST(open AS CHAR) FROM Chat_users WHERE open = 0
  UNION ALL SELECT 'Chat_users', 'last_view', user_id, room_id, CAST(last_view AS CHAR) FROM Chat_users WHERE last_view = 0
  UNION ALL SELECT 'Chat_users', 'close', user_id, room_id, CAST(close AS CHAR) FROM Chat_users WHERE close = 0
  UNION ALL SELECT 'Chat_rooms', 'created', id, NULL, CAST(created AS CHAR) FROM Chat_rooms WHERE created = 0
  UNION ALL SELECT 'Games', 'start_date', id, NULL, CAST(start_date AS CHAR) FROM Games WHERE start_date = 0
  UNION ALL SELECT 'Games', 'end_date', id, NULL, CAST(end_date AS CHAR) FROM Games WHERE end_date = 0
  UNION ALL SELECT 'Games', 'automod_phase_change', id, NULL, CAST(automod_phase_change AS CHAR) FROM Games WHERE automod_phase_change = 0
  UNION ALL SELECT 'Players', 'update_time', user_id, game_id, CAST(update_time AS CHAR) FROM Players WHERE update_time = 0
  UNION ALL SELECT 'Bio', 'b_date', user_id, NULL, CAST(b_date AS CHAR) FROM Bio WHERE MONTH(b_date) = 0 OR DAYOFMONTH(b_date) = 0
  UNION ALL SELECT 'Wotw', 'start_date', id, NULL, CAST(start_date AS CHAR) FROM Wotw WHERE start_date = 0;

-- 2. Columns that will hold NULL become nullable; zero defaults go.
ALTER TABLE Chat_rooms MODIFY created datetime DEFAULT NULL;
ALTER TABLE Games
  MODIFY start_date datetime DEFAULT NULL,
  MODIFY automod_phase_change datetime DEFAULT NULL;
ALTER TABLE Players MODIFY update_time timestamp NULL DEFAULT NULL ON UPDATE current_timestamp();
ALTER TABLE Wotw MODIFY start_date date DEFAULT NULL;
ALTER TABLE Posts ALTER COLUMN time_stamp DROP DEFAULT;

-- 3. Chat windows: real times. open first; last_view and close follow it.
UPDATE Chat_users u
  JOIN Chat_rooms r ON r.id = u.room_id
  JOIN Games g ON g.id = r.game_id
   SET u.open = COALESCE(NULLIF(r.created, 0), g.start_date)
 WHERE u.open = 0;
UPDATE Chat_users SET last_view = open WHERE last_view = 0;
UPDATE Chat_users SET close = open WHERE close = 0;

-- 4. The rest: NULL.
UPDATE Chat_rooms SET created = NULL WHERE created = 0;
UPDATE Games SET start_date = NULL WHERE start_date = 0;
UPDATE Games SET end_date = NULL WHERE end_date = 0;
UPDATE Games SET automod_phase_change = NULL WHERE automod_phase_change = 0;
UPDATE Players SET update_time = NULL WHERE update_time = 0;
UPDATE Bio SET b_date = NULL WHERE MONTH(b_date) = 0 OR DAYOFMONTH(b_date) = 0;
UPDATE Wotw SET start_date = NULL WHERE start_date = 0;

-- 5. Summary, and a check that no zero date is left.
SELECT tbl, col, COUNT(*) AS `rows changed` FROM Rebuild_zero_dates GROUP BY tbl, col ORDER BY tbl, col;
SELECT
  (SELECT COUNT(*) FROM Chat_users WHERE open = 0 OR last_view = 0 OR close = 0 OR open IS NULL OR last_view IS NULL)
  + (SELECT COUNT(*) FROM Chat_rooms WHERE created = 0)
  + (SELECT COUNT(*) FROM Games WHERE start_date = 0 OR end_date = 0 OR automod_phase_change = 0)
  + (SELECT COUNT(*) FROM Players WHERE update_time = 0)
  + (SELECT COUNT(*) FROM Bio WHERE MONTH(b_date) = 0 OR DAYOFMONTH(b_date) = 0)
  + (SELECT COUNT(*) FROM Wotw WHERE start_date = 0) AS `zero dates left (want 0)`;
