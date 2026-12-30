-- note_set: write, change or remove your private note on one of a game's
-- seats. Plain text, at most 1,000 characters; blank removes it. Only a
-- player holding a seat in the game now (alive or dead; not one who was
-- replaced), one of its moderators or one of its guests (perm_can_note), and
-- only while it is In Progress (a sub-thread: its main game). Once the game
-- is Finished the notes are read-only (Todd, 2026-12-25; moderators and
-- guests, 2026-12-29).
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/notes/:seat (server/src/api/routes/prefs.ts,
--   through server/src/prefs/prefs.ts) (inventory: new in the rebuild)
-- Parameters: p_user_id: the logged-in user; p_game_id; p_seat_id: must
--   be a seat of that game; p_note: trimmed here
-- Returns: one row: saved (1 stored, 0 removed or nothing to remove)
-- Errors: game_not_found; seat_not_found (not a seat of this game);
--   cant_note (you aren't one of its players, moderators or guests now);
--   not_in_progress (the
--   game isn't In Progress); note_too_long (over 1,000 characters)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `note_set`(
  IN p_user_id int unsigned,
  IN p_game_id int unsigned,
  IN p_seat_id int unsigned,
  IN p_note text
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Write, change or remove your private note on one of a game''s seats. Plain text, at most 1,000 characters; blank removes it. Only a player holding a seat in the game now (alive or dead; not one who was replaced), one of its moderators or one of its guests (perm_can_note), and only while it is In Progress (a sub-thread: its main game). Once the game is Finished the notes are read-only (Todd, 2026-12-25; moderators and guests, 2026-12-29).'
BEGIN
  DECLARE v_note text DEFAULT REGEXP_REPLACE(COALESCE(p_note, ''), '^[[:space:]]+|[[:space:]]+$', '');

  IF NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM Seats s WHERE s.id = p_seat_id AND s.game_id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_not_found';
  END IF;
  IF NOT perm_can_note(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cant_note';
  END IF;
  IF COALESCE(perm_effective_status(p_game_id), '') <> 'In Progress' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_in_progress';
  END IF;
  IF CHAR_LENGTH(v_note) > 1000 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'note_too_long';
  END IF;

  IF v_note = '' THEN
    DELETE FROM Player_notes WHERE user_id = p_user_id AND seat_id = p_seat_id;
    SELECT 0 AS saved;
  ELSE
    INSERT INTO Player_notes (user_id, seat_id, note) VALUES (p_user_id, p_seat_id, v_note)
      ON DUPLICATE KEY UPDATE note = VALUES(note);
    SELECT 1 AS saved;
  END IF;
END
