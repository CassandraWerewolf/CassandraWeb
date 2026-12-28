-- admin_nickname_delete: remove a vote nickname. Votes already counted stay.
--
-- Access: admin
-- Called by: DELETE /api/admin/vote-nicknames/:id (server/src/api/routes/admin.ts)
--   (inventory: bin/short.txt)
-- Parameters: p_id: the nickname's id
-- Returns: nothing
-- Errors: nickname_not_found
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `admin_nickname_delete`(
  IN p_id int unsigned
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Remove a vote nickname. Votes already counted stay.'
BEGIN
  DELETE FROM Vote_nicknames WHERE id = p_id;
  IF ROW_COUNT() = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'nickname_not_found';
  END IF;
END
