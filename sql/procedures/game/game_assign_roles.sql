-- game_assign_roles: hands out a list of roles to the game's seats, one each.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/roles/assign (inventory:
--   werewolf/assign_roles.php)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_roles: a JSON array
--   of {name, hidden}, already shuffled by Node (crypto.randomInt), as many as
--   the game has seats
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; role_count (not one role
--   per seat); bad_seat_value (a name empty or over 100 characters)
--
-- The first role goes to the lowest seat id, and so on: with the list
-- shuffled, every seat is equally likely to get every role. As the old page:
-- a role's name goes into the seat's role name, or, for a hidden role, is
-- added at the end of the moderator's comment and the role name stays.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_assign_roles`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_roles longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Hands out a list of roles to the game''s seats, one each.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS new_roles;
    DROP TEMPORARY TABLE IF EXISTS seat_order;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF JSON_VALID(p_roles) = 0 OR JSON_TYPE(p_roles) <> 'ARRAY' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_seat_value';
  END IF;
  DROP TEMPORARY TABLE IF EXISTS new_roles;
  CREATE TEMPORARY TABLE new_roles AS
    SELECT j.pos, j.name, COALESCE(j.hidden, 0) AS hidden
      FROM JSON_TABLE(p_roles, '$[*]' COLUMNS (
             pos FOR ORDINALITY,
             name longtext PATH '$.name',
             hidden tinyint PATH '$.hidden')) j;
  IF EXISTS (SELECT 1 FROM new_roles WHERE name IS NULL OR CHAR_LENGTH(name) = 0 OR CHAR_LENGTH(name) > 100) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_seat_value';
  END IF;
  IF (SELECT COUNT(*) FROM new_roles) <> (SELECT COUNT(*) FROM Seats WHERE game_id = p_game_id)
     OR (SELECT COUNT(*) FROM new_roles) = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'role_count';
  END IF;
  DROP TEMPORARY TABLE IF EXISTS seat_order;
  CREATE TEMPORARY TABLE seat_order AS
    SELECT id AS seat_id, ROW_NUMBER() OVER (ORDER BY id) AS pos FROM Seats WHERE game_id = p_game_id;
  UPDATE Seats s
    JOIN seat_order o ON o.seat_id = s.id
    JOIN new_roles r ON r.pos = o.pos
     SET s.mod_comment = IF(r.hidden, CONCAT_WS(' ', NULLIF(s.mod_comment, ''), r.name), s.mod_comment),
         s.role_name = IF(r.hidden, s.role_name, r.name);
  DROP TEMPORARY TABLE new_roles;
  DROP TEMPORARY TABLE seat_order;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
