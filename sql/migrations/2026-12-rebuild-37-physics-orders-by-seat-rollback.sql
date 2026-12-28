-- Rollback of rebuild migration 37: physics orders lose their seat, kind and
-- outcome, and get their old targets back from Rebuild37_item_orders. An
-- item order given since has no old target: a pickup or drop gets the
-- sender (pickup) or the location the seat stands in now (drop; 0 when
-- none), a pass the target seat's holder now (0 when none). Run as root,
-- with the jobs service stopped.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

ALTER TABLE Item_orders
  ADD COLUMN `target_id` int(5) unsigned NOT NULL DEFAULT 0 AFTER `item_id`,
  ADD COLUMN `target_type` enum('user','loc') NOT NULL DEFAULT 'user' AFTER `target_id`;
UPDATE Item_orders o JOIN Rebuild37_item_orders r ON r.id = o.id
   SET o.target_id = r.target_id, o.target_type = r.target_type, o.last_updated = o.last_updated;
UPDATE Item_orders o
   SET o.target_type = IF(o.kind = 'drop', 'loc', 'user'),
       o.target_id = CASE o.kind
         WHEN 'pickup' THEN o.user_id
         WHEN 'drop' THEN COALESCE((SELECT s.loc_id FROM Seats s WHERE s.id = o.seat_id), 0)
         ELSE COALESCE((SELECT p.user_id FROM Players p WHERE p.seat_id = o.target_seat_id
                         AND NOT EXISTS (SELECT 1 FROM Players q WHERE q.seat_id = p.seat_id AND q.holder_number > p.holder_number)), 0)
       END,
       o.last_updated = o.last_updated
 WHERE NOT EXISTS (SELECT 1 FROM Rebuild37_item_orders r WHERE r.id = o.id);

ALTER TABLE Item_orders
  DROP CONSTRAINT `chk_Item_orders_target`,
  DROP FOREIGN KEY `fk_Item_orders_seat`,
  DROP FOREIGN KEY `fk_Item_orders_target_seat`;
ALTER TABLE Item_orders
  DROP KEY `fk_Item_orders_seat`,
  DROP KEY `fk_Item_orders_target_seat`,
  DROP KEY `Item_orders_game_status`,
  DROP COLUMN `seat_id`,
  DROP COLUMN `kind`,
  DROP COLUMN `target_seat_id`,
  DROP COLUMN `outcome`,
  ALTER COLUMN `target_id` DROP DEFAULT,
  ALTER COLUMN `target_type` DROP DEFAULT,
  COMMENT = '';

ALTER TABLE Move_orders DROP FOREIGN KEY `fk_Move_orders_seat`;
ALTER TABLE Move_orders
  DROP KEY `fk_Move_orders_seat`,
  DROP KEY `Move_orders_game_status`,
  DROP COLUMN `seat_id`,
  DROP COLUMN `outcome`,
  COMMENT = '';

DROP TABLE Rebuild37_item_orders;
SELECT (SELECT COUNT(*) FROM Move_orders) AS move_orders, (SELECT COUNT(*) FROM Item_orders) AS item_orders;
