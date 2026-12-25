-- notes_for_game: your own notes on a game's seats. Nobody else's: a note is
-- read only by its writer, never by moderators or admins.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/notes (server/src/api/routes/notes.ts)
--   (inventory: new in the rebuild; the phase 2 mockup kept them in the browser)
-- Parameters: p_user_id: the logged-in player; p_game_id
-- Returns: one row per note: seat_id, note, updated_at
-- Errors: game_not_found
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `notes_for_game`(
  IN p_user_id int unsigned,
  IN p_game_id int unsigned
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Your own notes on a game''s seats. Nobody else''s: a note is read only by its writer, never by moderators or admins.'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  SELECT n.seat_id, n.note, n.updated_at
    FROM Player_notes n
    JOIN Seats s ON s.id = n.seat_id
   WHERE n.user_id = p_user_id AND s.game_id = p_game_id
   ORDER BY n.seat_id;
END
