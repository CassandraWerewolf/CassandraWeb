-- Rollback of rebuild migration 27: the first holders' comments go back to
-- Seats.user_comment, and Players.comment keeps only the replacements'.
-- (Comments written by the rebuild between the two keep their place: a first
-- holder's goes back to the seat.)

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

ALTER TABLE `Seats` ADD COLUMN `user_comment` mediumtext AFTER `mod_comment`;

START TRANSACTION;
UPDATE Seats s JOIN Players p ON p.seat_id = s.id AND p.holder_number = 1
   SET s.user_comment = p.comment, s.update_time = s.update_time
 WHERE p.comment IS NOT NULL;
UPDATE Players SET comment = NULL WHERE holder_number = 1;
COMMIT;

ALTER TABLE `Players`
  MODIFY `comment` mediumtext DEFAULT NULL COMMENT 'For a replacement: the moderator''s note';
