-- Rebuild migration 09: columns that record when a row was made default to now.
--
-- A time column is never NULL, or refused, just because an insert left it out.
-- The columns fall into three groups:
--
--   When the row was made: default now (this migration).
--     Auth_attempts.created, CC_info.claim_time, Chat_messages.post_time,
--     Chat_rooms.created, Chat_users.open, Chat_users.last_view,
--     Exits.created, Items.created, Locations.created,
--     Game_day_log.change_time, Remember_tokens.created, and
--     Players.update_time (also on update, as before).
--     Already so: Replacements.replaced_at and the three last_updated columns.
--   An event that hasn't happened yet: no default, NULL means "not yet"
--     (unchanged). Games.start_date, end_date, stale_notice_at, full_since and
--     the automod times, Chat_users.close, Physics_processing.last_run,
--     Post_collect_slots.last_dumped.
--   A value only the code can know: required, no default (unchanged).
--     Posts.time_stamp (BGG's post time), Remember_tokens.expires.
--
-- Times are US Central (TZ America/Chicago, "BGG time"), like every time the
-- site stores, so now() matches what the code writes.
--
-- Old rows:
--   - Chat_rooms.created: the 11 rooms without one (two finished games, no
--     messages) get their game's start, as migration 04 did for their members;
--     the column then becomes required.
--   - Chat_users.open: 4 members of room 19830 (game 1385, 2010) held a zero
--     date with a time ('0000-00-00 19:29:59'), which migration 04's "= 0"
--     test missed. They get the same value 04 gave the others: the room's
--     creation time, here the game's start.
--   - Players.update_time (637 NULL) and Replacements.replaced_at (3,262 NULL)
--     stay NULL: the real times are unknown. Every new row gets one.
-- Rebuild_timestamp_fixes keeps every changed value, for the rollback.
--
-- Rollback: 2026-12-rebuild-09-timestamp-defaults-rollback.sql. Run as root,
-- with the site stopped, after migration 08.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';  -- a bad value fails loudly here

-- 1. Note every value that changes, before anything changes.
CREATE TABLE Rebuild_timestamp_fixes (
  id        int unsigned NOT NULL AUTO_INCREMENT,
  tbl       varchar(30) NOT NULL,
  col       varchar(30) NOT NULL,
  k1        int unsigned NOT NULL COMMENT 'Chat_rooms.id, or Chat_users.user_id',
  k2        int unsigned DEFAULT NULL COMMENT 'Chat_users.room_id',
  old_value varchar(30) DEFAULT NULL COMMENT 'NULL for NULL',
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 09: time values it filled in, for the rollback';
INSERT INTO Rebuild_timestamp_fixes (tbl, col, k1, k2, old_value)
  SELECT 'Chat_rooms', 'created', id, NULL, NULL FROM Chat_rooms WHERE created IS NULL
  UNION ALL
  SELECT 'Chat_users', 'open', user_id, room_id, CAST(open AS CHAR) FROM Chat_users
   WHERE YEAR(open) = 0 OR MONTH(open) = 0 OR DAYOFMONTH(open) = 0;

-- 2. Fill them in.
UPDATE Chat_rooms r JOIN Games g ON g.id = r.game_id
   SET r.created = g.start_date
 WHERE r.created IS NULL;
UPDATE Chat_users u
  JOIN Chat_rooms r ON r.id = u.room_id
  JOIN Rebuild_timestamp_fixes f ON f.tbl = 'Chat_users' AND f.k1 = u.user_id AND f.k2 = u.room_id
   SET u.open = r.created;

-- 3. The defaults. Changing only a default doesn't copy the table.
ALTER TABLE Chat_rooms MODIFY created datetime NOT NULL DEFAULT current_timestamp();  -- fails if a room is still without one
ALTER TABLE Players MODIFY update_time timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp();
ALTER TABLE Auth_attempts   ALTER COLUMN created     SET DEFAULT current_timestamp(), ALGORITHM=INSTANT;
ALTER TABLE CC_info         ALTER COLUMN claim_time  SET DEFAULT current_timestamp(), ALGORITHM=INSTANT;
ALTER TABLE Chat_messages   ALTER COLUMN post_time   SET DEFAULT current_timestamp(), ALGORITHM=INSTANT;
ALTER TABLE Chat_users      ALTER COLUMN open        SET DEFAULT current_timestamp(),
                            ALTER COLUMN last_view   SET DEFAULT current_timestamp(), ALGORITHM=INSTANT;
ALTER TABLE Exits           ALTER COLUMN created     SET DEFAULT current_timestamp(), ALGORITHM=INSTANT;
ALTER TABLE Items           ALTER COLUMN created     SET DEFAULT current_timestamp(), ALGORITHM=INSTANT;
ALTER TABLE Locations       ALTER COLUMN created     SET DEFAULT current_timestamp(), ALGORITHM=INSTANT;
ALTER TABLE Game_day_log    ALTER COLUMN change_time SET DEFAULT current_timestamp(), ALGORITHM=INSTANT;
ALTER TABLE Remember_tokens ALTER COLUMN created     SET DEFAULT current_timestamp(), ALGORITHM=INSTANT;

-- 4. Check.
SELECT tbl, col, COUNT(*) AS `values filled in` FROM Rebuild_timestamp_fixes GROUP BY tbl, col ORDER BY tbl, col;
SELECT (SELECT COUNT(*) FROM Chat_rooms WHERE created IS NULL)
     + (SELECT COUNT(*) FROM Chat_users WHERE YEAR(open) = 0 OR MONTH(open) = 0 OR DAYOFMONTH(open) = 0
                                           OR YEAR(last_view) = 0 OR MONTH(last_view) = 0 OR DAYOFMONTH(last_view) = 0)
       AS `missing or zero times left (want 0)`,
       (SELECT COUNT(*) FROM information_schema.columns
         WHERE table_schema = DATABASE() AND column_default LIKE 'current_timestamp%'
           AND table_name NOT LIKE 'Rebuild%') AS `columns defaulting to now (want 16)`;
