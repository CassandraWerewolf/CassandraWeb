-- seat_comment_set: write (or clear) your own comment on a game you held a
-- seat in.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/comment (server/src/api/routes/players.ts)
--   (inventory: rpc:update_comment, player version; set_own_game_comment)
-- Parameters: p_user_id: the logged-in user; p_game_id; p_seat_id: which of
--   your seats, or NULL when you held only one; p_comment: cleaned HTML, or
--   NULL to clear
-- Returns: one row: seat_id
-- Errors: game_not_found; game_in_signup (the game hasn't started: as the
--   old game page, no comment box then); not_your_game (you never held a
--   seat in it, or not that one); seat_required (you held two seats: say which)
--
-- The comment is on your own holder row: each holder of a seat has their own
-- (migration 27).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `seat_comment_set`(
  IN p_user_id int unsigned,
  IN p_game_id int unsigned,
  IN p_seat_id int unsigned,
  IN p_comment mediumtext
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Write (or clear) your own comment on a game you held a seat in.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE v_seats int DEFAULT 0;
  DECLARE v_seat int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  SELECT g.status INTO v_status FROM Games g WHERE g.id = p_game_id;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF v_status = 'Sign-up' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_in_signup';
  END IF;

  SELECT COUNT(DISTINCT p.seat_id), MIN(p.seat_id) INTO v_seats, v_seat
    FROM Players p
   WHERE p.game_id = p_game_id AND p.user_id = p_user_id
     AND (p_seat_id IS NULL OR p.seat_id = p_seat_id);
  IF v_seats = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_your_game';
  END IF;
  IF v_seats > 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_required';
  END IF;

  UPDATE Players SET comment = p_comment
   WHERE seat_id = v_seat AND user_id = p_user_id;
  SELECT v_seat AS seat_id;
END
