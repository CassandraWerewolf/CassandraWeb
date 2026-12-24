-- Rollback of rebuild migration 23: orders lose their seat and the day kill
-- flag. An order targeting the day kill victim goes back to target NULL (as
-- migration 11 left it; the foreign key to Users refuses 0), so this also
-- loses the flag on orders given since.
ALTER TABLE Game_orders
  DROP CONSTRAINT `chk_Game_orders_target`,
  DROP FOREIGN KEY `fk_Game_orders_seat`;
ALTER TABLE Game_orders
  DROP KEY `fk_Game_orders_seat`,
  DROP KEY `Game_orders_game_day_seat`,
  DROP COLUMN `seat_id`,
  DROP COLUMN `target_daykill`,
  MODIFY `user_id` int(10) unsigned NOT NULL;
SELECT COUNT(*) AS orders FROM Game_orders;
