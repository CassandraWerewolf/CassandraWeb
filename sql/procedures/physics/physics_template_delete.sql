-- physics_template_delete: delete an item template with every item made
-- from it (their holders lose the items' rooms); exits it was the key of
-- need no key afterwards, as on the old page.
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id/physics/templates/:tpl (inventory:
--   werewolf/configure_physics_functions.php delete_item_temp)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_template_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   template_not_found; item_has_orders (players' item orders name one of
--   its items)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_template_delete`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_template_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Delete an item template with every item made from it (their holders lose the items'' rooms); exits it was the key of need no key afterwards, as on the old page.'
BEGIN
  DECLARE v_item int unsigned;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_items CURSOR FOR SELECT i.id FROM Items i WHERE i.template_id = p_template_id ORDER BY i.id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);
  IF NOT EXISTS (SELECT 1 FROM Item_templates WHERE id = p_template_id AND game_id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'template_not_found';
  END IF;
  IF EXISTS (SELECT 1 FROM Item_orders o JOIN Items i ON i.id = o.item_id WHERE i.template_id = p_template_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'item_has_orders';
  END IF;
  OPEN c_items;
  each_item: LOOP
    SET v_done = 0;
    FETCH c_items INTO v_item;
    IF v_done THEN LEAVE each_item; END IF;
    CALL physics_item_give(p_game_id, v_item, NULL, NULL, NULL);
  END LOOP;
  CLOSE c_items;
  DELETE FROM Items WHERE template_id = p_template_id;
  UPDATE Exits SET template_id = NULL WHERE template_id = p_template_id;
  DELETE FROM Item_templates WHERE id = p_template_id;
  COMMIT;
END
