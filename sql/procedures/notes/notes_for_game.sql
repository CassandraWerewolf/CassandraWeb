-- notes_for_game: your own notes on a game's seats. Nobody else's: a note is
-- read only by its writer, never by other moderators or admins. Only while
-- you hold a seat in the game (alive or dead), moderate it or are one of its
-- guests (perm_can_note), and it is In Progress or Finished (a sub-thread:
-- its main game); otherwise none, so a replaced player, or a moderator or
-- guest taken off the list, no longer sees the notes they wrote (Todd,
-- 2026-12-25; moderators and guests, 2026-12-29).
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/notes (server/src/api/routes/prefs.ts, through
--   server/src/prefs/prefs.ts) (inventory: new in the rebuild; the phase 2
--   mockup kept them in the browser)
-- Parameters: p_user_id: the logged-in user; p_game_id
-- Returns: one row per note: seat_id, note, updated_at (none when the rule
--   above doesn't hold)
-- Errors: game_not_found
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `notes_for_game`(
  IN p_user_id int unsigned,
  IN p_game_id int unsigned
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Your own notes on a game''s seats. Nobody else''s: a note is read only by its writer, never by other moderators or admins. Only while you hold a seat in the game (alive or dead), moderate it or are one of its guests (perm_can_note), and it is In Progress or Finished (a sub-thread: its main game); otherwise none, so a replaced player, or a moderator or guest taken off the list, no longer sees the notes they wrote (Todd, 2026-12-25; moderators and guests, 2026-12-29).'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  SELECT n.seat_id, n.note, n.updated_at
    FROM Player_notes n
    JOIN Seats s ON s.id = n.seat_id
   WHERE n.user_id = p_user_id AND s.game_id = p_game_id
     AND perm_can_note(p_user_id, p_game_id)
     AND COALESCE(perm_effective_status(p_game_id), '') IN ('In Progress', 'Finished')
   ORDER BY n.seat_id;
END
