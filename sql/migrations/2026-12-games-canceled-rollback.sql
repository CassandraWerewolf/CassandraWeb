-- Undo 2026-12-games-canceled.sql: take 'Canceled' out of Games.status.
--
-- Stops if any game is canceled, since MariaDB would otherwise blank its
-- status. Decide what those games should be first (for example, delete
-- them), then run this again.

DELIMITER $$
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM Games WHERE status = 'Canceled') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Some games are canceled; deal with them before removing the status.';
  END IF;
END
$$
DELIMITER ;

ALTER TABLE Games
  MODIFY `status` enum('Finished','In Progress','Sign-up','Scheduled','Sub-Thread','Unknown')
  NOT NULL DEFAULT 'In Progress';
