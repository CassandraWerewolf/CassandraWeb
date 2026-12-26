-- am_seat_holder: who holds a seat now (its latest holder).
--
-- Access: none
-- Called by: am_game_snapshot, am_step_apply
-- Parameters: p_seat_id (Seats.id)
-- Returns: the holder's user id; NULL for no such seat
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `am_seat_holder`(p_seat_id int unsigned)
  RETURNS int unsigned
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The user id of a seat''s latest holder'
BEGIN
  RETURN (SELECT p.user_id FROM Players p WHERE p.seat_id = p_seat_id ORDER BY p.holder_number DESC LIMIT 1);
END
