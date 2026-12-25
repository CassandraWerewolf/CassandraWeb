-- Rollback of rebuild migration 38.
--
-- Saved choices and player notes go (browsers keep their own choices).
-- Run as root on the werewolf database, with the procedures that use them
-- (prefs_get, prefs_set, notes_for_game, note_set) taken back first, and
-- game_delete_rows and seat_delete_rows back to their migration 36 versions.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DROP TABLE `Player_notes`;
DROP TABLE `User_prefs`;
