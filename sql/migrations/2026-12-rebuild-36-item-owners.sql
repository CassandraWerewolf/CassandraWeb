-- Rebuild migration 36: physics items are owned by a seat, a person or a
-- location (step 5.7; Todd, 2026-12-25).
--
-- Items.owner_type ('user' or 'loc') and owner_ref_id (a user id or a
-- location id) had no foreign key. They become three columns, each with
-- its key, and at most one is set:
--   seat_id  a seat of the game: the player's item goes with the seat, so a
--            replacement takes it over (as chat places and orders do);
--   user_id  a person with no seat in the game (moderators and others);
--   loc_id   a location of the game.
-- None set: nobody holds it.
--
-- The old values: an item of a person who held one seat in the game goes to
-- that seat; of a person with two or more, to the seat they hold now and
-- that is alive, else the one they hold now, else their latest; of a person
-- with no seat, to the person. Location owners carry over. On the VM's
-- data (2026-12-25) 1,145 items had owner 0 (the old code's "nobody") and
-- 79 a location deleted long ago (delete_loc left them behind): they hold
-- no owner now. Item room
-- colours get the #rrggbb check of migration 33. The originals
-- are kept in Rebuild36_items for the rollback (drop it at cutover).
--
-- Run as root on the werewolf database after migration 35.
-- Rollback: 2026-12-rebuild-36-item-owners-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

CREATE TABLE `Rebuild36_items` (
  `id` int(5) unsigned NOT NULL,
  `owner_ref_id` int(5) unsigned DEFAULT NULL,
  `owner_type` enum('user','loc') NOT NULL,
  PRIMARY KEY (`id`)
) COMMENT='Items owners before rebuild migration 36, for its rollback; drop at cutover';
INSERT INTO Rebuild36_items (id, owner_ref_id, owner_type) SELECT id, owner_ref_id, owner_type FROM Items;

ALTER TABLE `Items`
  ADD COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'Held by this seat (its holder now)' AFTER `name`,
  ADD COLUMN `user_id` int(10) unsigned DEFAULT NULL COMMENT 'Held by this person, who has no seat in the game' AFTER `seat_id`,
  ADD COLUMN `loc_id` int(5) unsigned DEFAULT NULL COMMENT 'Lying in this location' AFTER `user_id`;

-- Locations.
UPDATE Items i JOIN Locations l ON l.id = i.owner_ref_id AND l.game_id = i.game_id
   SET i.loc_id = l.id
 WHERE i.owner_type = 'loc';

-- People with a seat: the seat they hold now and is alive, else the one
-- they hold now, else their latest.
UPDATE Items i
   SET i.seat_id = (
     SELECT p.seat_id
       FROM Players p JOIN Seats s ON s.id = p.seat_id
      WHERE p.game_id = i.game_id AND p.user_id = i.owner_ref_id
      ORDER BY NOT EXISTS (SELECT 1 FROM Players q WHERE q.seat_id = p.seat_id AND q.holder_number > p.holder_number) DESC,
               (s.death_phase IS NULL OR s.death_phase NOT IN ('Day', 'Night')) DESC,
               p.holder_number DESC, p.seat_id DESC
      LIMIT 1)
 WHERE i.owner_type = 'user' AND i.owner_ref_id IS NOT NULL;

-- People with no seat in the game.
UPDATE Items i JOIN Users u ON u.id = i.owner_ref_id
   SET i.user_id = u.id
 WHERE i.owner_type = 'user' AND i.seat_id IS NULL;

ALTER TABLE `Items`
  DROP COLUMN `owner_ref_id`,
  DROP COLUMN `owner_type`,
  ADD KEY `fk_Items_seat_id` (`seat_id`),
  ADD KEY `fk_Items_user_id` (`user_id`),
  ADD KEY `fk_Items_loc_id` (`loc_id`),
  ADD CONSTRAINT `fk_Items_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Items_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Items_loc_id` FOREIGN KEY (`loc_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `chk_Items_one_owner` CHECK ((`seat_id` IS NOT NULL) + (`user_id` IS NOT NULL) + (`loc_id` IS NOT NULL) <= 1);

-- Item room colours follow the rule of migration 33 (all are #rrggbb on
-- the VM's data already).
ALTER TABLE `Items` ADD CONSTRAINT `chk_Items_room_color` CHECK (`room_color` IS NULL OR CAST(`room_color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$');
ALTER TABLE `Item_templates` ADD CONSTRAINT `chk_Item_templates_room_color` CHECK (`room_color` IS NULL OR CAST(`room_color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$');

SET @skip_triggers = NULL;

SELECT (SELECT COUNT(*) FROM Items WHERE seat_id IS NOT NULL) AS `seat owners`,
       (SELECT COUNT(*) FROM Items WHERE user_id IS NOT NULL) AS `person owners`,
       (SELECT COUNT(*) FROM Items WHERE loc_id IS NOT NULL) AS `location owners`,
       (SELECT COUNT(*) FROM Items WHERE seat_id IS NULL AND user_id IS NULL AND loc_id IS NULL) AS `no owner`,
       (SELECT COUNT(*) FROM Items i JOIN Rebuild36_items o ON o.id = i.id
         WHERE i.seat_id IS NULL AND i.user_id IS NULL AND i.loc_id IS NULL
           AND ((o.owner_type = 'user' AND EXISTS (SELECT 1 FROM Users u WHERE u.id = o.owner_ref_id))
             OR (o.owner_type = 'loc' AND EXISTS (SELECT 1 FROM Locations l WHERE l.id = o.owner_ref_id AND l.game_id = i.game_id)))) AS `owner lost (want 0)`;
