-- seat_handover: someone takes over a seat: a player steps into a seat that
-- asks for a replacement, or a moderator puts someone in.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/seats/:seat/replace (p_self = 1: you step
--   in) and POST /api/games/:id/seats/:seat/holders (p_self = 0: a moderator
--   names the player and the day or night) (inventory: werewolf/replace.php
--   I_replace; werewolf/edit_game.php s_player with rep_id; the
--   Replacements_ai trigger, which this replaces)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_seat_id;
--   p_new_user_id (ignored when p_self: it's you); p_period ('Day' or
--   'Night') and p_number (ignored when p_self: the game's phase and day
--   now); p_self
-- Returns: one row: holder_number (the new holder's)
-- Errors:
--   game_not_found; game_canceled
--   p_self: not_allowed (blocked); not_in_progress; seat_not_found;
--     no_longer_needed (the seat doesn't ask for a replacement any more: of
--     two players racing, the second gets this)
--   moderator: not_editor; game_not_started (Sign-up: add and remove
--     players instead); bad_user; bad_period; seat_not_found
--   both: already_holds_seat; player_blocked; moderator_cant_join (a
--     moderator of the game, or a former one: perm_was_moderator);
--     guest_cant_join (one of the game's guests); already_in_game (holds a
--     living seat in the game)
--
-- A new Players row (the next holder number, started now). The seat's votes
-- and tally rows move from the previous holder to the new one, as the old
-- trigger did, and what moved is recorded for an undo (seat_votes_move).
-- The request is cleared. Chat needs nothing: places belong to the seat;
-- the new holder starts with everything unread. A player whose own seat is dead may come into a second
-- seat (Todd, 2026-12-24); in chat their living seat's place wins.
-- If that dead seat still has an open vote that day, the handover closes it,
-- as an unvote would (Todd, 2026-12-24; rebuild migration 34): one person
-- never has two open votes, which would stop the game's vote scan.
-- Stepping in yourself also records, as the old page, a thread reply asking
-- players to revote and a GeekMail to the moderators (BGG outbox). A
-- moderator's handover records neither (the old page didn't).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `seat_handover`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_seat_id int unsigned,
    IN p_new_user_id int unsigned, IN p_period varchar(10), IN p_number int, IN p_self tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Someone takes over a seat: a player steps into a seat that asks for a replacement, or a moderator puts someone in.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE v_new int unsigned;
  DECLARE v_period varchar(10);
  DECLARE v_number int;
  DECLARE v_prev int unsigned;
  DECLARE v_prev_holder_id int unsigned;
  DECLARE v_holder_number int unsigned;
  DECLARE v_holder_id int unsigned;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  IF p_self THEN
    SELECT status INTO v_status FROM Games WHERE id = p_game_id FOR UPDATE;
    IF v_status IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
    END IF;
    IF v_status = 'Canceled' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_canceled';
    END IF;
    IF perm_active_level(p_user_id) IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
    END IF;
    IF perm_effective_status(p_game_id) <> 'In Progress' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_in_progress';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM Seats WHERE id = p_seat_id AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_not_found';
    END IF;
    IF (SELECT need_replace FROM Seats WHERE id = p_seat_id) IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'no_longer_needed';
    END IF;
    SET v_new = p_user_id;
    -- The day or night now: a sub-thread's is its main game's.
    SELECT IF(COALESCE(pg.phase, g.phase) = 'day', 'Day', 'Night'), COALESCE(pg.day, g.day)
      INTO v_period, v_number
      FROM Games g LEFT JOIN Games pg ON pg.id = g.parent_game_id AND g.status = 'Sub-Thread'
     WHERE g.id = p_game_id;
  ELSE
    CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
    IF perm_effective_status(p_game_id) = 'Sign-up' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_started';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM Users WHERE id = p_new_user_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_user';
    END IF;
    IF p_period IS NULL OR p_period NOT IN ('Day', 'Night') OR p_number IS NULL OR p_number < 0 OR p_number > 999 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_period';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM Seats WHERE id = p_seat_id AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_not_found';
    END IF;
    SET v_new = p_new_user_id;
    SET v_period = p_period;
    SET v_number = p_number;
  END IF;

  SELECT id, user_id, holder_number INTO v_prev_holder_id, v_prev, v_holder_number
    FROM Players WHERE seat_id = p_seat_id ORDER BY holder_number DESC LIMIT 1 FOR UPDATE;
  IF v_prev = v_new THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'already_holds_seat';
  END IF;
  IF perm_active_level(v_new) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'player_blocked';
  END IF;
  IF perm_is_moderator(v_new, p_game_id) OR perm_was_moderator(v_new, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'moderator_cant_join';
  END IF;
  IF perm_is_guest(v_new, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'guest_cant_join';
  END IF;
  IF EXISTS (SELECT 1 FROM Players p JOIN Seats s ON s.id = p.seat_id
              WHERE p.game_id = p_game_id AND p.user_id = v_new
                AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
                AND NOT COALESCE(s.death_phase IN ('Day', 'Night'), 0)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'already_in_game';
  END IF;

  INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number)
  VALUES (p_seat_id, p_game_id, v_new, v_holder_number + 1, v_period, v_number);
  SET v_holder_id = LAST_INSERT_ID();
  CALL seat_votes_move(p_game_id, p_seat_id, v_prev_holder_id, v_new, v_holder_id);
  -- Two seats (Todd, 2026-12-24; rebuild migration 34): a newcomer who still
  -- holds another (dead) seat here closes that seat's open vote of the day, as
  -- an unvote would, so they never have two open votes (the Votes_bi trigger
  -- would stop the vote scan). Recorded, so an undo opens it again.
  IF v_period = 'Day' AND EXISTS (
       SELECT 1 FROM Players p
        WHERE p.game_id = p_game_id AND p.user_id = v_new AND p.seat_id <> p_seat_id
          AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)) THEN
    INSERT INTO Seat_vote_moves (holder_id, table_name, row_id, side)
      SELECT v_holder_id, 'Tally', t.id, 'closed' FROM Tally t
       WHERE t.game_id = p_game_id AND t.day = v_number AND t.voter = v_new AND t.unvote = 0 AND t.nightfall = 0
         AND NOT EXISTS (SELECT 1 FROM Seat_vote_moves m
                          WHERE m.holder_id = v_holder_id AND m.table_name = 'Tally' AND m.row_id = t.id AND m.side = 'voter');
    UPDATE Tally t JOIN Seat_vote_moves m ON m.holder_id = v_holder_id AND m.table_name = 'Tally' AND m.row_id = t.id AND m.side = 'closed'
       SET t.unvote = 1;
  END IF;
  UPDATE Seats SET need_replace = NULL WHERE id = p_seat_id;
  IF p_self THEN
    CALL bgg_action_add('thread_player_replaced', p_game_id, p_seat_id, v_new, p_user_id);
    CALL bgg_action_add('mail_player_replaced', p_game_id, p_seat_id, v_new, p_user_id);
  END IF;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  SELECT v_holder_number + 1 AS holder_number;
END
