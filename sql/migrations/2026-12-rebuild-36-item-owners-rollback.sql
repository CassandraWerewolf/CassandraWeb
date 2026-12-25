-- Rollback of rebuild migration 36.
--
-- The old owner columns come back from Rebuild36_items; an item added since
-- gets its owner from the new columns (a seat's item goes to the seat's
-- holder now). Run as root on the werewolf database, with the procedures
-- that use the new columns taken back first.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

ALTER TABLE `Items`
  ADD COLUMN `owner_ref_id` int(5) unsigned DEFAULT NULL AFTER `name`,
  ADD COLUMN `owner_type` enum('user','loc') NOT NULL DEFAULT 'user' AFTER `owner_ref_id`;

UPDATE Items i JOIN Rebuild36_items o ON o.id = i.id
   SET i.owner_ref_id = o.owner_ref_id, i.owner_type = o.owner_type;
UPDATE Items i
   SET i.owner_type = IF(i.loc_id IS NOT NULL, 'loc', 'user'),
       i.owner_ref_id = COALESCE(i.loc_id, i.user_id,
         (SELECT p.user_id FROM Players p WHERE p.seat_id = i.seat_id ORDER BY p.holder_number DESC LIMIT 1))
 WHERE i.id NOT IN (SELECT id FROM Rebuild36_items);

ALTER TABLE `Item_templates` DROP CONSTRAINT `chk_Item_templates_room_color`;
ALTER TABLE `Items`
  DROP CONSTRAINT `chk_Items_room_color`,
  DROP CONSTRAINT `chk_Items_one_owner`,
  DROP FOREIGN KEY `fk_Items_seat_id`,
  DROP FOREIGN KEY `fk_Items_user_id`,
  DROP FOREIGN KEY `fk_Items_loc_id`;
ALTER TABLE `Items`
  DROP KEY `fk_Items_seat_id`,
  DROP KEY `fk_Items_user_id`,
  DROP KEY `fk_Items_loc_id`,
  DROP COLUMN `seat_id`,
  DROP COLUMN `user_id`,
  DROP COLUMN `loc_id`;

DROP TABLE `Rebuild36_items`;
SET @skip_triggers = NULL;
