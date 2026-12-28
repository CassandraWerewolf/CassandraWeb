-- seat_handover_undo: a moderator takes back the latest handover of a seat
-- (put the wrong person in, or it fell through).
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id/seats/:seat/holders/latest (inventory:
--   werewolf/edit_game.php d_replace)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_seat_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; seat_not_found;
--   no_replacement (the seat has only its first holder, who is never
--   removed this way)
--
-- The latest holder's row goes and the seat's votes and tally rows move back
-- to the holder before them: exactly what the handover moved, and what they
-- cast or drew on this seat since (seat_votes_move). Chat lines they typed
-- keep them as the typist. The seat's replacement request isn't restored.
-- A vote of their other (dead) seat that the handover closed opens again,
-- unless they have another open vote that day by then (rebuild migration 34).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `seat_handover_undo`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_seat_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator takes back the latest handover of a seat (put the wrong person in, or it fell through).'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_last_id int unsigned;
  DECLARE v_last_number int unsigned DEFAULT NULL;
  DECLARE v_prev_user int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF NOT EXISTS (SELECT 1 FROM Seats WHERE id = p_seat_id AND game_id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_not_found';
  END IF;
  SET v_last_number = (SELECT MAX(holder_number) FROM Players WHERE seat_id = p_seat_id);
  IF v_last_number IS NULL OR v_last_number < 2 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'no_replacement';
  END IF;
  SET v_last_id = (SELECT id FROM Players WHERE seat_id = p_seat_id AND holder_number = v_last_number);
  SET v_prev_user = (SELECT user_id FROM Players WHERE seat_id = p_seat_id AND holder_number < v_last_number
                      ORDER BY holder_number DESC LIMIT 1);
  -- The votes the handover closed (rebuild migration 34): open again, unless
  -- the player has since got another open vote that day.
  DROP TEMPORARY TABLE IF EXISTS handover_closed;
  CREATE TEMPORARY TABLE handover_closed (id int NOT NULL PRIMARY KEY);
  INSERT INTO handover_closed (id)
    SELECT row_id FROM Seat_vote_moves WHERE holder_id = v_last_id AND table_name = 'Tally' AND side = 'closed';
  CALL seat_votes_move(p_game_id, p_seat_id, v_last_id, v_prev_user, NULL);
  DELETE FROM handover_closed
   WHERE id IN (SELECT t.id FROM Tally t JOIN Tally o ON o.game_id = t.game_id AND o.day = t.day AND o.voter = t.voter
                 WHERE o.unvote = 0 AND o.nightfall = 0 AND o.id <> t.id);
  UPDATE Tally t JOIN handover_closed c ON c.id = t.id SET t.unvote = 0 WHERE t.unvote = 1 AND t.unvote_article IS NULL;
  DROP TEMPORARY TABLE handover_closed;
  DELETE FROM Players WHERE id = v_last_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
