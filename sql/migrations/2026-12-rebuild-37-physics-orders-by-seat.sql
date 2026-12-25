-- Rebuild migration 37: physics move and item orders belong to seats, say
-- what kind they are, and record what came of them (phase 6, physics order
-- processing; Todd, 2026-12-25).
--
-- Move_orders.seat_id and Item_orders.seat_id: the seat that gave the order,
-- as Game_orders (migration 23). A replacement sees and can cancel what the
-- seat ordered. user_id stays who sent it. The old page kept the seat's
-- first holder in user_id (it turned whoever sent the order into the
-- signer, Players_all.original_id), so an old order gets the seat whose
-- first holder that person was; else the one seat the person held in the
-- game; else none (old data only: new orders always have a seat).
--
-- Item_orders.kind and target_seat_id replace target_id and target_type:
--   pickup  the item lying where the seat stands (old: target 'user', the
--           sender themself);
--   pass    to another seat (old: target 'user', someone else), by the same
--           rule as above;
--   drop    where the seat stands when the order runs (old: target 'loc';
--           the stored location was never read).
-- The old targets are kept in Rebuild37_item_orders for the rollback (drop
-- it at cutover).
--
-- outcome (both tables): what came of a processed order: done, or why it
-- was refused (src/physics/orders.ts lists them). NULL while active, when
-- canceled, and for every old order.
--
-- last_updated changes on every UPDATE (ON UPDATE CURRENT_TIMESTAMP): each
-- UPDATE here keeps it as it was.
--
-- Run as root on the werewolf database after migration 36.
-- Rollback: 2026-12-rebuild-37-physics-orders-by-seat-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

CREATE TABLE `Rebuild37_item_orders` (
  `id` int(5) unsigned NOT NULL,
  `target_id` int(5) unsigned NOT NULL,
  `target_type` enum('user','loc') NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 37: Item_orders targets before kind and target_seat_id, for the rollback';
INSERT INTO `Rebuild37_item_orders` (id, target_id, target_type) SELECT id, target_id, target_type FROM Item_orders;

-- 1. The columns.
ALTER TABLE Move_orders
  ADD COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat that gave the order (whoever holds it); NULL only for some old orders' AFTER `user_id`,
  ADD COLUMN `outcome` enum('done','no_seat','dead','nowhere','no_exit','no_key','too_heavy','exhausted') DEFAULT NULL
    COMMENT 'What came of it once processed: done, or why not (NULL: active, canceled, or old)' AFTER `status`,
  ADD KEY `Move_orders_game_status` (`game_id`, `status`),
  ADD KEY `fk_Move_orders_seat` (`seat_id`, `game_id`),
  ADD CONSTRAINT `fk_Move_orders_seat` FOREIGN KEY (`seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE Item_orders
  ADD COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat that gave the order (whoever holds it); NULL only for some old orders' AFTER `user_id`,
  ADD COLUMN `kind` enum('pickup','pass','drop') DEFAULT NULL AFTER `item_id`,
  ADD COLUMN `target_seat_id` int(10) unsigned DEFAULT NULL COMMENT 'pass: the seat it goes to; NULL only for some old orders' AFTER `kind`,
  ADD COLUMN `outcome` enum('done','no_seat','dead','nowhere','not_here','hidden','fixed','not_held','target_gone','apart','too_many') DEFAULT NULL
    COMMENT 'What came of it once processed: done, or why not (NULL: active, canceled, or old)' AFTER `status`,
  ADD KEY `Item_orders_game_status` (`game_id`, `status`),
  ADD KEY `fk_Item_orders_seat` (`seat_id`, `game_id`),
  ADD KEY `fk_Item_orders_target_seat` (`target_seat_id`, `game_id`),
  ADD CONSTRAINT `fk_Item_orders_seat` FOREIGN KEY (`seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Item_orders_target_seat` FOREIGN KEY (`target_seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 2. Each person's seat in a game, by the rule above.
CREATE TABLE `mig37_seat_of` (
  `game_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `seat_id` int unsigned DEFAULT NULL,
  PRIMARY KEY (`game_id`, `user_id`)
);
INSERT INTO `mig37_seat_of` (game_id, user_id)
SELECT game_id, user_id FROM Move_orders
UNION SELECT game_id, user_id FROM Item_orders
UNION SELECT game_id, target_id FROM Item_orders WHERE target_type = 'user';
UPDATE `mig37_seat_of` m
   SET m.seat_id = (SELECT MIN(p.seat_id) FROM Players p
                     WHERE p.game_id = m.game_id AND p.user_id = m.user_id AND p.holder_number = 1);
UPDATE `mig37_seat_of` m
   SET m.seat_id = (SELECT MIN(p.seat_id) FROM Players p WHERE p.game_id = m.game_id AND p.user_id = m.user_id)
 WHERE m.seat_id IS NULL
   AND (SELECT COUNT(DISTINCT p.seat_id) FROM Players p WHERE p.game_id = m.game_id AND p.user_id = m.user_id) = 1;

-- 3. Fill them in.
UPDATE Move_orders o JOIN `mig37_seat_of` m ON m.game_id = o.game_id AND m.user_id = o.user_id
   SET o.seat_id = m.seat_id, o.last_updated = o.last_updated;
UPDATE Item_orders o JOIN `mig37_seat_of` m ON m.game_id = o.game_id AND m.user_id = o.user_id
   SET o.seat_id = m.seat_id, o.last_updated = o.last_updated;
UPDATE Item_orders o
   SET o.kind = CASE WHEN o.target_type = 'loc' THEN 'drop' WHEN o.target_id = o.user_id THEN 'pickup' ELSE 'pass' END,
       o.last_updated = o.last_updated;
UPDATE Item_orders o JOIN `mig37_seat_of` m ON m.game_id = o.game_id AND m.user_id = o.target_id
   SET o.target_seat_id = m.seat_id, o.last_updated = o.last_updated
 WHERE o.kind = 'pass';

-- 4. The old targets go; kind is required.
ALTER TABLE Item_orders
  MODIFY `kind` enum('pickup','pass','drop') NOT NULL,
  DROP COLUMN `target_id`,
  DROP COLUMN `target_type`,
  ADD CONSTRAINT `chk_Item_orders_target` CHECK (`kind` = 'pass' OR `target_seat_id` IS NULL),
  COMMENT = 'Physics item orders (rebuild migration 37: by seat, with kind and outcome)';
ALTER TABLE Move_orders COMMENT = 'Physics move orders (rebuild migration 37: by seat, with outcome)';

-- 5. Check, and tidy up.
SELECT 'Move_orders' AS orders, COUNT(*) AS total, SUM(seat_id IS NOT NULL) AS `with a seat`, SUM(seat_id IS NULL) AS `no seat (old)`,
       SUM(status = 'active') AS active
  FROM Move_orders
UNION ALL
SELECT 'Item_orders', COUNT(*), SUM(seat_id IS NOT NULL), SUM(seat_id IS NULL), SUM(status = 'active') FROM Item_orders;
SELECT kind, COUNT(*) AS orders, SUM(kind = 'pass' AND target_seat_id IS NULL) AS `pass with no seat (old)` FROM Item_orders GROUP BY kind;
DROP TABLE `mig37_seat_of`;
ANALYZE TABLE Move_orders, Item_orders;
