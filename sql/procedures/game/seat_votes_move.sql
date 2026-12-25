-- seat_votes_move: on a handover (or its undo), the seat's votes and tally
-- rows go from one holder to the other: the votes they cast and the votes
-- cast on them.
--
-- Access: none
-- Called by: seat_handover, seat_handover_undo, inside their transactions
--   (inventory: the Replacements_ai trigger, which did this on every
--   replacement)
-- Parameters: p_game_id, p_seat_id; p_from_holder_id: the Players row of the
--   holder leaving (their row on this seat); p_to_user_id: who takes the
--   rows; p_record_holder_id: the new holder's Players row, to record what
--   moved (seat_handover), or NULL (seat_handover_undo, which then forgets
--   the from-holder's record)
-- Returns: nothing
-- Errors: none
--
-- Votes and the tally are kept by person. The seat's rows of the leaving
-- holder are:
--   - the rows their own handover moved to them (Seat_vote_moves), and
--   - if they have no other seat in the game: all their other rows in it,
--     as the old trigger did;
--   - if they have (or had) another seat in the game (a dead player who came
--     back into a second seat): only rows from posts made while they held
--     this seat (from their start on it until they took a later seat), so the
--     other seat's rows stay theirs. Where their start isn't known (old
--     holders), all their rows, as before.
-- Only rows still showing the leaving holder move.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `seat_votes_move`(
    IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_from_holder_id int unsigned,
    IN p_to_user_id int unsigned, IN p_record_holder_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'On a handover (or its undo), the seat''s votes and tally rows go from one holder to the other: the votes they cast and the votes cast on them.'
BEGIN
  DECLARE v_from int unsigned;
  DECLARE v_since datetime(6);
  DECLARE v_until datetime(6) DEFAULT NULL;
  DECLARE v_all tinyint;

  SELECT user_id, started_at INTO v_from, v_since FROM Players WHERE id = p_from_holder_id;
  SET v_all = v_since IS NULL
              OR NOT EXISTS (SELECT 1 FROM Players WHERE game_id = p_game_id AND user_id = v_from AND seat_id <> p_seat_id);
  IF NOT v_all THEN
    SET v_until = (SELECT MIN(started_at) FROM Players
                    WHERE game_id = p_game_id AND user_id = v_from AND seat_id <> p_seat_id AND started_at > v_since);
  END IF;

  DROP TEMPORARY TABLE IF EXISTS vote_moves;
  CREATE TEMPORARY TABLE vote_moves (
    table_name enum('Votes','Tally') NOT NULL,
    row_id int NOT NULL,
    side enum('voter','votee') NOT NULL,
    PRIMARY KEY (table_name, row_id, side)
  );
  INSERT INTO vote_moves (table_name, row_id, side)
    SELECT m.table_name, m.row_id, m.side FROM Seat_vote_moves m WHERE m.holder_id = p_from_holder_id AND m.side IN ('voter', 'votee')
    UNION
    SELECT 'Votes', v.id, 'voter' FROM Votes v LEFT JOIN Posts p ON p.article_id = v.article_id
     WHERE v.game_id = p_game_id AND v.voter = v_from
       AND (v_all OR (p.time_stamp >= v_since AND (v_until IS NULL OR p.time_stamp < v_until)))
    UNION
    SELECT 'Votes', v.id, 'votee' FROM Votes v LEFT JOIN Posts p ON p.article_id = v.article_id
     WHERE v.game_id = p_game_id AND v.votee = v_from
       AND (v_all OR (p.time_stamp >= v_since AND (v_until IS NULL OR p.time_stamp < v_until)))
    UNION
    SELECT 'Tally', t.id, 'voter' FROM Tally t LEFT JOIN Posts p ON p.article_id = t.vote_article
     WHERE t.game_id = p_game_id AND t.voter = v_from
       AND (v_all OR (p.time_stamp >= v_since AND (v_until IS NULL OR p.time_stamp < v_until)))
    UNION
    SELECT 'Tally', t.id, 'votee' FROM Tally t LEFT JOIN Posts p ON p.article_id = t.vote_article
     WHERE t.game_id = p_game_id AND t.votee = v_from
       AND (v_all OR (p.time_stamp >= v_since AND (v_until IS NULL OR p.time_stamp < v_until)));

  UPDATE Votes v JOIN vote_moves m ON m.table_name = 'Votes' AND m.row_id = v.id AND m.side = 'voter'
     SET v.voter = p_to_user_id WHERE v.game_id = p_game_id AND v.voter = v_from;
  UPDATE Votes v JOIN vote_moves m ON m.table_name = 'Votes' AND m.row_id = v.id AND m.side = 'votee'
     SET v.votee = p_to_user_id WHERE v.game_id = p_game_id AND v.votee = v_from;
  UPDATE Tally t JOIN vote_moves m ON m.table_name = 'Tally' AND m.row_id = t.id AND m.side = 'voter'
     SET t.voter = p_to_user_id WHERE t.game_id = p_game_id AND t.voter = v_from;
  UPDATE Tally t JOIN vote_moves m ON m.table_name = 'Tally' AND m.row_id = t.id AND m.side = 'votee'
     SET t.votee = p_to_user_id WHERE t.game_id = p_game_id AND t.votee = v_from;

  IF p_record_holder_id IS NOT NULL THEN
    INSERT INTO Seat_vote_moves (holder_id, table_name, row_id, side)
      SELECT p_record_holder_id, m.table_name, m.row_id, m.side FROM vote_moves m
       WHERE (m.table_name = 'Votes' AND m.side = 'voter' AND EXISTS (SELECT 1 FROM Votes v WHERE v.id = m.row_id AND v.voter = p_to_user_id))
          OR (m.table_name = 'Votes' AND m.side = 'votee' AND EXISTS (SELECT 1 FROM Votes v WHERE v.id = m.row_id AND v.votee = p_to_user_id))
          OR (m.table_name = 'Tally' AND m.side = 'voter' AND EXISTS (SELECT 1 FROM Tally t WHERE t.id = m.row_id AND t.voter = p_to_user_id))
          OR (m.table_name = 'Tally' AND m.side = 'votee' AND EXISTS (SELECT 1 FROM Tally t WHERE t.id = m.row_id AND t.votee = p_to_user_id));
  ELSE
    DELETE FROM Seat_vote_moves WHERE holder_id = p_from_holder_id;
  END IF;
  DROP TEMPORARY TABLE vote_moves;
END
