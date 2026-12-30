-- game_set_guests: the game's guests, as a whole list: people the moderators
-- let into chat rooms without a seat, such as a mentor (issue #68).
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/guests (server/src/api/routes/game.ts)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_user_ids (a JSON
--   array of user ids, 0 to 20; empty: no guests)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; bad_user (an id that
--   isn't a user); bad_guest (one of the game's moderators, a former one
--   (perm_was_moderator), or someone who holds or held one of its seats)
--
-- Adding a guest puts them in no room: the moderators do that on the chat
-- setup page. A guest taken off the list loses every place of theirs in the
-- game's rooms, as "Remove" there does: their messages stay, under the alias
-- and color they had (chat_place_delete). The people whose
-- view of those rooms changes are told through the live outbox first, as
-- chat_place_remove does.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_guests`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_user_ids longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game''s guests, as a whole list: people the moderators let into chat rooms without a seat, such as a mentor (issue #68).'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_place int unsigned;
  DECLARE v_room int unsigned;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_place = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS new_guests;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  DROP TEMPORARY TABLE IF EXISTS new_guests;
  CREATE TEMPORARY TABLE new_guests (user_id int unsigned PRIMARY KEY);
  INSERT INTO new_guests (user_id)
    SELECT DISTINCT j.id FROM JSON_TABLE(p_user_ids, '$[*]' COLUMNS (id int unsigned PATH '$')) j WHERE j.id IS NOT NULL;
  IF EXISTS (SELECT 1 FROM new_guests n LEFT JOIN Users u ON u.id = n.user_id WHERE u.id IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_user';
  END IF;
  IF EXISTS (SELECT 1 FROM new_guests n
              WHERE EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = p_game_id AND m.user_id = n.user_id)
                 OR perm_was_moderator(n.user_id, p_game_id)
                 OR EXISTS (SELECT 1 FROM Players p WHERE p.game_id = p_game_id AND p.user_id = n.user_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_guest';
  END IF;

  -- The places of guests taken off the list, one at a time: tell, then remove.
  place_loop: LOOP
    SET v_place = NULL;
    SELECT cu.id, cu.room_id INTO v_place, v_room
      FROM Guests gu
      JOIN Chat_rooms r ON r.game_id = gu.game_id
      JOIN Chat_users cu ON cu.room_id = r.id AND cu.user_id = gu.user_id
     WHERE gu.game_id = p_game_id AND gu.user_id NOT IN (SELECT user_id FROM new_guests)
     ORDER BY cu.id LIMIT 1;
    IF v_place IS NULL THEN
      LEAVE place_loop;
    END IF;
    CALL chat_setup_notify(p_game_id, v_room, v_place, 1);
    CALL chat_place_delete(v_place);
  END LOOP;

  DELETE FROM Guests WHERE game_id = p_game_id AND user_id NOT IN (SELECT user_id FROM new_guests);
  INSERT INTO Guests (game_id, user_id)
    SELECT p_game_id, n.user_id FROM new_guests n
     WHERE NOT EXISTS (SELECT 1 FROM Guests gu WHERE gu.game_id = p_game_id AND gu.user_id = n.user_id);
  DROP TEMPORARY TABLE new_guests;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
