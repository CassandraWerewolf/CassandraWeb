-- physics_item_delete: delete an item (its holder loses its room first).
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id/physics/items/:item (inventory:
--   werewolf/configure_physics_functions.php delete_item)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_item_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   item_not_found; item_has_orders (players' item orders name it)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_item_delete`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_item_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Delete an item (its holder loses its room first).'
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);
  IF NOT EXISTS (SELECT 1 FROM Items WHERE id = p_item_id AND game_id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'item_not_found';
  END IF;
  IF EXISTS (SELECT 1 FROM Item_orders WHERE item_id = p_item_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'item_has_orders';
  END IF;
  CALL physics_item_give(p_game_id, p_item_id, NULL, NULL, NULL);
  DELETE FROM Items WHERE id = p_item_id;
  COMMIT;
END
