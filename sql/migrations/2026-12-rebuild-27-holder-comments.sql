-- Rebuild migration 27: every holder's own comment on a game in one place
-- (step 5.4a).
--
-- A player's own comment on a game they played ("games played", and the game
-- page's "your comment" box) was kept in two places: the player who signed up
-- in Seats.user_comment (the old Players.user_comment), a replacement in
-- Players.comment (the old Replacements.rep_comment, moved there by
-- migration 21, whose column note wrongly called it the moderator's note).
-- Each holder writes only their own, so it belongs to the holder:
--
-- 1. Copy each first holder's comment from Seats.user_comment to their
--    Players row (holder_number 1). On the VM's copy of the data: 2,834
--    comments; no first holder has a Players.comment yet (checked below: the
--    migration stops before changing anything if one does).
-- 2. Correct the note on Players.comment.
-- 3. Drop Seats.user_comment (Todd's OK required, trim rule). No view,
--    routine, trigger or rebuild procedure reads it.
--
-- Run as root on the werewolf database after migration 26. Rollback:
-- 2026-12-rebuild-27-holder-comments-rollback.sql (puts the first holders'
-- comments back on the seats).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

-- Before: Seats.user_comment must still exist (a second run stops here), and
-- no first holder may have a comment of their own yet.
SELECT user_comment INTO @mig27_probe FROM Seats LIMIT 0;
DELIMITER //
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM Players WHERE holder_number = 1 AND comment IS NOT NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'migration 27: a first holder already has a comment; nothing changed';
  END IF;
END //
DELIMITER ;

START TRANSACTION;
UPDATE Players p JOIN Seats s ON s.id = p.seat_id
   SET p.comment = s.user_comment
 WHERE p.holder_number = 1 AND s.user_comment IS NOT NULL AND TRIM(s.user_comment) <> '';
COMMIT;

ALTER TABLE `Players`
  MODIFY `comment` mediumtext DEFAULT NULL COMMENT 'The holder''s own comment on the game (games played); written only by them';
ALTER TABLE `Seats` DROP COLUMN `user_comment`;

-- After: the counts to check (comments by first holders and by replacements).
SELECT SUM(holder_number = 1) AS `first holders' comments`,
       SUM(holder_number > 1) AS `replacements' comments`
  FROM Players WHERE comment IS NOT NULL;
