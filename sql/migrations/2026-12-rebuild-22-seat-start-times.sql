-- Rebuild migration 22: when each player took their seat (Todd, 2026-12-24:
-- "There should be a timestamp recorded when someone replaces in. That should
-- help determine who is active in a seat.").
--
-- Players.started_at now defaults to the moment the row is written, so every
-- new holder is stamped however they are added (sign-up, seat_handover, a hand
-- edit): who held a seat at time T is the latest holder who started by T.
--
-- Old holders: the old site never recorded replacement times (Replacements.
-- replaced_at was NULL in every row). Todd: "old rows can be set to the time of
-- the first post or chat line from each player after replacing." "After
-- replacing" is read as: after the previous holder's last game post or chat
-- line in the game (a replacement comes in once that player has gone quiet).
-- So a replacement's own earlier posts don't count: "I can sub" during
-- sign-up, or the posts of a seat they held before (a dead player let back
-- in). Only activity during the game counts (up to a day after its end date),
-- so post-game chatter moves nothing. No such activity: stays NULL. First holders (who signed up) stay NULL:
-- nothing records when they joined.
--
-- Run as root on the werewolf database after migration 21. Rollback:
-- 2026-12-rebuild-22-seat-start-times-rollback.sql (clears every started_at,
-- including stamps written since).

-- 1. Each old replacement, the holder before them, and (for the check below)
--    whether they held another seat in the game or this one before.
CREATE TABLE `mig22_holders` (
  `id` int unsigned NOT NULL PRIMARY KEY,
  `game_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `prev_user_id` int unsigned NOT NULL,
  `ambiguous` tinyint(1) NOT NULL,
  `game_end` datetime NOT NULL,
  `after_time` datetime NOT NULL DEFAULT '1000-01-01 00:00:00',
  `started` datetime DEFAULT NULL
);
INSERT INTO `mig22_holders` (id, game_id, user_id, prev_user_id, game_end, ambiguous)
SELECT p.id, p.game_id, p.user_id, prev.user_id,
       COALESCE((SELECT g.end_date + INTERVAL 1 DAY FROM Games g WHERE g.id = p.game_id), '9999-12-31 23:59:59'),
       EXISTS (SELECT 1 FROM Players o WHERE o.game_id = p.game_id AND o.user_id = p.user_id AND o.seat_id <> p.seat_id)
       OR EXISTS (SELECT 1 FROM Players o WHERE o.seat_id = p.seat_id AND o.user_id = p.user_id AND o.holder_number < p.holder_number)
  FROM Players p
  JOIN Players prev ON prev.seat_id = p.seat_id AND prev.holder_number = p.holder_number - 1
 WHERE p.holder_number > 1 AND p.started_at IS NULL;

-- 2. Only activity after the previous holder's last post or line in the game counts.
UPDATE `mig22_holders` h
   SET h.after_time = GREATEST(
         COALESCE((SELECT MAX(po.time_stamp) FROM Posts po
                    WHERE po.game_id = h.game_id AND po.user_id = h.prev_user_id AND po.time_stamp <= h.game_end), '1000-01-01 00:00:00'),
         COALESCE((SELECT MAX(m.post_time) FROM Chat_messages m JOIN Chat_rooms r ON r.id = m.room_id
                    WHERE r.game_id = h.game_id AND m.user_id = h.prev_user_id AND m.post_time <= h.game_end), '1000-01-01 00:00:00'));

-- 3. The first post or chat line after that.
UPDATE `mig22_holders` h
   SET h.started = NULLIF(LEAST(
         COALESCE((SELECT MIN(po.time_stamp) FROM Posts po
                    WHERE po.game_id = h.game_id AND po.user_id = h.user_id AND po.time_stamp > h.after_time AND po.time_stamp <= h.game_end), '9999-12-31 23:59:59'),
         COALESCE((SELECT MIN(m.post_time) FROM Chat_messages m JOIN Chat_rooms r ON r.id = m.room_id
                    WHERE r.game_id = h.game_id AND m.user_id = h.user_id AND m.post_time > h.after_time AND m.post_time <= h.game_end), '9999-12-31 23:59:59')),
         '9999-12-31 23:59:59');

UPDATE Players p JOIN `mig22_holders` h ON h.id = p.id SET p.started_at = h.started;

-- 4. Stamp every new holder from now on.
ALTER TABLE Players
  MODIFY `started_at` datetime(6) DEFAULT current_timestamp(6) COMMENT 'When they took the seat; stamped when the row is written. Old replacements: their first post or chat line in the game after taking it (rebuild migration 22); NULL for old first holders and replacements with neither';

-- 5. Check, and tidy up.
SELECT COUNT(*) AS `old replacements`,
       SUM(started IS NOT NULL) AS `given a time`,
       SUM(ambiguous) AS `held another seat or this one before`,
       SUM(ambiguous AND started IS NOT NULL) AS `of those, given a time`,
       SUM(started IS NULL) AS `no post or chat line (left NULL)`
  FROM `mig22_holders`;
DROP TABLE `mig22_holders`;
