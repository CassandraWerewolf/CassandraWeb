-- game_set_moderators: the game's moderators, as a whole list.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/moderators (inventory: werewolf/edit_game.php
--   s_moderator)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_user_ids (a JSON
--   array of user ids, 1 to 20)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; moderator_required (an
--   empty list); bad_user (an id that isn't a user); guest_cant_join (one of
--   the game's guests: take them off that list first)
--
-- Moderators who stay keep their comment on the game; new ones are added to
-- every chat room of the game by the Moderators_ai trigger, as before. Those
-- removed keep any chat places they had (as the old page), and are recorded
-- in Former_moderators: they can't become the game's guests or players
-- (Todd, 2026-12-30; perm_was_moderator). Naming one again makes them a
-- moderator and clears that. A sub-thread's moderators are its own.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_moderators`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_user_ids longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game''s moderators, as a whole list.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_count int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS new_moderators;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  DROP TEMPORARY TABLE IF EXISTS new_moderators;
  CREATE TEMPORARY TABLE new_moderators (user_id int unsigned PRIMARY KEY);
  INSERT INTO new_moderators (user_id)
    SELECT DISTINCT j.id FROM JSON_TABLE(p_user_ids, '$[*]' COLUMNS (id int unsigned PATH '$')) j WHERE j.id IS NOT NULL;
  SELECT COUNT(*) INTO v_count FROM new_moderators;
  IF v_count = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'moderator_required';
  END IF;
  IF EXISTS (SELECT 1 FROM new_moderators n LEFT JOIN Users u ON u.id = n.user_id WHERE u.id IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_user';
  END IF;
  IF EXISTS (SELECT 1 FROM new_moderators n WHERE perm_is_guest(n.user_id, p_game_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'guest_cant_join';
  END IF;
  -- Those taken off are remembered, so they can't come back as a guest or a
  -- player (perm_was_moderator); those named again are moderators, not former.
  INSERT INTO Former_moderators (game_id, user_id)
    SELECT p_game_id, m.user_id FROM Moderators m
     WHERE m.game_id = p_game_id AND m.user_id NOT IN (SELECT user_id FROM new_moderators)
       AND NOT EXISTS (SELECT 1 FROM Former_moderators fm WHERE fm.game_id = p_game_id AND fm.user_id = m.user_id);
  DELETE FROM Former_moderators WHERE game_id = p_game_id AND user_id IN (SELECT user_id FROM new_moderators);
  DELETE FROM Moderators WHERE game_id = p_game_id AND user_id NOT IN (SELECT user_id FROM new_moderators);
  INSERT INTO Moderators (user_id, game_id)
    SELECT n.user_id, p_game_id FROM new_moderators n
     WHERE NOT EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = p_game_id AND m.user_id = n.user_id);
  DROP TEMPORARY TABLE new_moderators;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
