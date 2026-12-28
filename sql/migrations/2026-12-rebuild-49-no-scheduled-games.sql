-- Rebuild migration 49: no more Scheduled games. 'Scheduled' leaves
-- Games.status, and the three procedures that made and opened them go.
--
-- Todd, 2026-12-25: drop scheduling. The dev VM's copy of the production data
-- has never had a Scheduled game (every game went straight to Sign-up), and
-- nothing on the old site could create one once the calendar went. With it go
-- POST /api/games/scheduled, PUT /api/games/:id/schedule and
-- POST /api/games/:id/signup-open (inventory: werewolf/schedule_a_game.php,
-- werewolf/move_to_signup.php), and their procedures game_schedule,
-- game_schedule_set and game_open_signup, dropped here so they don't linger
-- as orphans. 'Unknown' stays.
--
-- Refuses to run (scheduled_games_exist) while any game is Scheduled: such a
-- game would need a decision first, not a silent change.
--
-- Run as root, after rebuild migration 48 (it doesn't need 47, which on the
-- dev VM waits for the rehearsal). Running it again changes nothing.
-- Rollback: 2026-12-rebuild-49-no-scheduled-games-rollback.sql (a development
-- tool, as for the other schema changes: there is no rollback after go-live).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

DELIMITER //
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM Games WHERE status = 'Scheduled') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'scheduled_games_exist';
  END IF;
END //
DELIMITER ;

ALTER TABLE Games
  MODIFY COLUMN `status` enum('Finished','In Progress','Sign-up','Sub-Thread','Unknown','Canceled') NOT NULL DEFAULT 'In Progress';

DROP PROCEDURE IF EXISTS `game_schedule`;
DROP PROCEDURE IF EXISTS `game_schedule_set`;
DROP PROCEDURE IF EXISTS `game_open_signup`;
