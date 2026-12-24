-- Rebuild migration 23: game orders belong to seats, and "Today's day kill
-- victim" gets a real value (step 4.5d; Todd, 2026-12-24).
--
-- Game_orders.seat_id: the seat that gave the order. Orders follow the seat,
-- as chat places do: a replacement sees and can cancel what the seat ordered
-- today. user_id stays who typed it, never rewritten.
--   - an order whose person held one seat in the game: that seat;
--   - held two (a dead player let back in): the holding that had started by
--     the order's time (first holders count from the start), the latest one;
--     none, or a holding whose start isn't known: left NULL;
--   - held none (orders in sub-thread games by the parent's players, a few
--     by moderators or removed players): left NULL. Old data only: new
--     orders always have a seat.
--
-- Game_orders.target_daykill: the order targets "Today's day kill victim".
-- The old code stored that as target 0; rebuild migration 11 read 0 as "no
-- target" and set those 17 orders to NULL, recording them in
-- Rebuild_zero_refs, so they are marked again here.
--
-- Game_orders.last_updated changes on every UPDATE (ON UPDATE
-- CURRENT_TIMESTAMP): each UPDATE here keeps it as it was.
--
-- Run as root on the werewolf database after migration 22. Rollback:
-- 2026-12-rebuild-23-orders-by-seat-rollback.sql.

ALTER TABLE Game_orders
  ADD COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat that gave the order (whoever holds it); NULL only for some old orders' AFTER `user_id`,
  ADD COLUMN `target_daykill` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'The target is today''s day kill victim (target_id is then NULL)' AFTER `target_id`,
  MODIFY `user_id` int(10) unsigned NOT NULL COMMENT 'Who typed it',
  ADD KEY `Game_orders_game_day_seat` (`game_id`, `day`, `seat_id`),
  ADD KEY `fk_Game_orders_seat` (`seat_id`, `game_id`),
  ADD CONSTRAINT `fk_Game_orders_seat` FOREIGN KEY (`seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `chk_Game_orders_target` CHECK (NOT (`target_daykill` AND `target_id` IS NOT NULL));

-- 1. One seat in the game.
UPDATE Game_orders o
  JOIN (SELECT user_id, game_id, MIN(seat_id) AS seat_id FROM Players GROUP BY user_id, game_id HAVING COUNT(DISTINCT seat_id) = 1) p
    ON p.user_id = o.user_id AND p.game_id = o.game_id
   SET o.seat_id = p.seat_id, o.last_updated = o.last_updated;

-- 2. Two or more: the latest holding started by the order's time, when every
--    holding's start is known (first holders: from the start).
CREATE TABLE `mig23_two` (
  `id` int unsigned NOT NULL PRIMARY KEY,
  `seat_id` int unsigned DEFAULT NULL
);
INSERT INTO `mig23_two` (id, seat_id)
SELECT o.id,
       (SELECT p.seat_id FROM Players p
         WHERE p.user_id = o.user_id AND p.game_id = o.game_id
           AND COALESCE(p.started_at, IF(p.holder_number = 1, '1000-01-01', NULL)) <= o.last_updated
         ORDER BY COALESCE(p.started_at, '1000-01-01') DESC, p.holder_number DESC
         LIMIT 1)
  FROM Game_orders o
 WHERE o.seat_id IS NULL
   AND (SELECT COUNT(DISTINCT p.seat_id) FROM Players p WHERE p.user_id = o.user_id AND p.game_id = o.game_id) > 1
   AND NOT EXISTS (SELECT 1 FROM Players p WHERE p.user_id = o.user_id AND p.game_id = o.game_id
                    AND p.holder_number > 1 AND p.started_at IS NULL);
UPDATE Game_orders o JOIN `mig23_two` t ON t.id = o.id
   SET o.seat_id = t.seat_id, o.last_updated = o.last_updated
 WHERE t.seat_id IS NOT NULL;

-- 3. The day kill victim, from migration 11's record.
UPDATE Game_orders o JOIN Rebuild_zero_refs z ON z.tbl = 'Game_orders' AND z.col = 'target_id' AND z.k1 = o.id
   SET o.target_daykill = 1, o.last_updated = o.last_updated
 WHERE o.target_id IS NULL;

-- 4. Check, and tidy up.
SELECT COUNT(*) AS orders,
       SUM(seat_id IS NOT NULL) AS `with a seat`,
       SUM(seat_id IS NULL) AS `no seat (old)`,
       (SELECT COUNT(*) FROM `mig23_two`) AS `person held two seats`,
       (SELECT COUNT(*) FROM `mig23_two` WHERE seat_id IS NOT NULL) AS `of those, given one`,
       SUM(target_daykill) AS `day kill victim (want 17)`
  FROM Game_orders;
DROP TABLE `mig23_two`;
ANALYZE TABLE Game_orders;
