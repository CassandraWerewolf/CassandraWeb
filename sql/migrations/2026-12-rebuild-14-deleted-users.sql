-- Rebuild migration 14: references to users who no longer exist.
--
-- Orphan batch 3 of the foreign-key work, approved by Todd 2026-12-23. Nine
-- user ids are referenced but have no Users row. None of them has a post or a
-- vote: like Snaak (user 475, 261 seats, no posts), their posts were most
-- likely gone from BGG when the threads were collected again after the old
-- crash, and these nine lost their Users rows too.
--
--   Replacements, re-linked to the user who actually played the seat:
--     game 185  CapAp replaced by 476 (Day 1) → dbmurph22 (79), who posted 17
--               times from Day 3 to the end without a seat; CapAp never posted.
--     game 2210 precis_neumann replaced by 1679 (Day 3) → Ziilch (1326), whose
--               2 posts came after precis_neumann's last, without a seat.
--   Placeholders, so old games keep their seats and moderators: a Users row
--   with the old id, named "Deleted player <id>", level 0 (login answers
--   "blocked") and password 'none' (never matches).
--     4627  12 seats (2009-2014)
--     1988  1 seat (game 3133)
--     2857  moderated 3 games; 11 mod-chat messages
--   The existing shared "Deleted Player" (1916) can't stand in: it already
--   sits in game 3188 next to 4627, and it would merge different people.
--   Game_orders.target_id cleared for 4 orders aimed at 1729, 1731 and 1735,
--     who have no seats in those games.
--   Bio deleted for the 5 deleted accounts (1729, 1731, 1732, 1735, 2857).
--   "Deleted Player" (1916) goes from level 3 to level 0: no one should log
--     in as it.
--
-- Rebuild_user_fixes keeps every changed value and Rebuild_user_gone_bio the
-- deleted profiles, for the rollback.
--
-- Rollback: 2026-12-rebuild-14-deleted-users-rollback.sql. Run as root, with
-- the site stopped, after migration 13.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

-- 1. Note every value that changes.
CREATE TABLE Rebuild_user_fixes (
  id        int unsigned NOT NULL AUTO_INCREMENT,
  tbl       varchar(30) NOT NULL,
  col       varchar(30) NOT NULL,
  k1        int unsigned NOT NULL COMMENT 'the row''s id (Users, Replacements, Game_orders)',
  old_value varchar(30) DEFAULT NULL COMMENT 'NULL: the row was added',
  new_value varchar(30) DEFAULT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 14: user references it changed or added, for the rollback';

-- Replacements: only the two rows described, and only while their user is missing.
INSERT INTO Rebuild_user_fixes (tbl, col, k1, old_value, new_value)
  SELECT 'Replacements', 'replace_id', r.id, r.replace_id, x.new_id
    FROM Replacements r
    JOIN (SELECT 185 AS game_id, 476 AS old_id, 79 AS new_id UNION ALL SELECT 2210, 1679, 1326) x
      ON x.game_id = r.game_id AND x.old_id = r.replace_id
   WHERE NOT EXISTS (SELECT 1 FROM Users u WHERE u.id = r.replace_id)
     AND EXISTS (SELECT 1 FROM Users u WHERE u.id = x.new_id)
     AND NOT EXISTS (SELECT 1 FROM Players p WHERE p.game_id = r.game_id AND p.user_id = x.new_id);
-- Placeholders: only ids that are missing and still referenced.
INSERT INTO Rebuild_user_fixes (tbl, col, k1, old_value, new_value)
  SELECT 'Users', 'id', x.id, NULL, CONCAT('Deleted player ', x.id)
    FROM (SELECT 4627 AS id UNION ALL SELECT 1988 UNION ALL SELECT 2857) x
   WHERE NOT EXISTS (SELECT 1 FROM Users u WHERE u.id = x.id)
     AND (EXISTS (SELECT 1 FROM Players p WHERE p.user_id = x.id) OR EXISTS (SELECT 1 FROM Moderators m WHERE m.user_id = x.id));
INSERT INTO Rebuild_user_fixes (tbl, col, k1, old_value, new_value)
  SELECT 'Game_orders', 'target_id', o.id, o.target_id, NULL FROM Game_orders o
   WHERE o.target_id IN (1729, 1731, 1735) AND NOT EXISTS (SELECT 1 FROM Users u WHERE u.id = o.target_id);
INSERT INTO Rebuild_user_fixes (tbl, col, k1, old_value, new_value)
  SELECT 'Users', 'level', id, level, '0' FROM Users WHERE id = 1916 AND name = 'Deleted Player' AND level <> '0';
CREATE TABLE Rebuild_user_gone_bio LIKE Bio;
INSERT INTO Rebuild_user_gone_bio SELECT * FROM Bio b
 WHERE b.user_id IN (1729, 1731, 1732, 1735, 2857) AND NOT EXISTS (SELECT 1 FROM Users u WHERE u.id = b.user_id);

-- 2. Apply. Game_orders.last_updated changes on every update, so it keeps its
-- value explicitly.
UPDATE Replacements r JOIN Rebuild_user_fixes f ON f.tbl = 'Replacements' AND f.k1 = r.id
   SET r.replace_id = f.new_value;
INSERT INTO Users (id, name, password, level)
  SELECT k1, new_value, 'none', '0' FROM Rebuild_user_fixes WHERE tbl = 'Users' AND col = 'id';
UPDATE Game_orders o JOIN Rebuild_user_fixes f ON f.tbl = 'Game_orders' AND f.k1 = o.id
   SET o.target_id = NULL, o.last_updated = o.last_updated;
UPDATE Users u JOIN Rebuild_user_fixes f ON f.tbl = 'Users' AND f.col = 'level' AND f.k1 = u.id
   SET u.level = '0';
DELETE b FROM Bio b JOIN Rebuild_user_gone_bio g ON g.user_id = b.user_id;

-- 3. Check.
SELECT tbl, col, COUNT(*) AS `changed` FROM Rebuild_user_fixes GROUP BY tbl, col ORDER BY tbl, col;
SELECT (SELECT COUNT(*) FROM Rebuild_user_gone_bio) AS `profiles deleted`,
       (SELECT COUNT(*) FROM (
                  SELECT user_id u FROM Bio UNION ALL SELECT user_id FROM Chat_messages UNION ALL SELECT user_id FROM Chat_users
        UNION ALL SELECT target_id FROM Game_orders WHERE target_id IS NOT NULL UNION ALL SELECT user_id FROM Game_orders
        UNION ALL SELECT user_id FROM Moderators UNION ALL SELECT user_id FROM Players
        UNION ALL SELECT user_id FROM Replacements UNION ALL SELECT replace_id FROM Replacements
        UNION ALL SELECT user_id FROM Posts UNION ALL SELECT voter FROM Votes UNION ALL SELECT votee FROM Votes WHERE votee IS NOT NULL
        UNION ALL SELECT voter FROM Tally UNION ALL SELECT votee FROM Tally WHERE votee IS NOT NULL
        UNION ALL SELECT user_id FROM Remember_tokens UNION ALL SELECT user_id FROM Social_users
        UNION ALL SELECT user_id FROM Item_orders UNION ALL SELECT user_id FROM Move_orders UNION ALL SELECT user_id FROM Wotw
        UNION ALL SELECT user_id FROM Wolfy_players UNION ALL SELECT owner_id FROM AM_template UNION ALL SELECT user_id FROM Misc_users
        UNION ALL SELECT user_id FROM CC_info UNION ALL SELECT user_id FROM CC_players) r
         WHERE NOT EXISTS (SELECT 1 FROM Users x WHERE x.id = r.u)) AS `references to missing users left (want 0)`;
