-- Rebuild migration 29: what the TypeScript post collector needs from the
-- database (phase 6, step 5; Todd, 2026-12-24).
--
-- 1. Games.posts_collected_at: when the collector last fetched the game's
--    thread. It replaces Post_collect_slots.last_dumped. While the game
--    runs (In Progress, or a sub-thread of an In Progress game), NULL means
--    "never collected: collect now". Once the game stops running, a time
--    means "collect one last time", so the posts made since the last round
--    are kept (the old slot was freed at once and they were lost); the
--    collector then sets it back to NULL. Filled from the slots.
-- 2. Post_collect_slots and the triggers Games_ai and Games_au, which only
--    handed out and freed slots, are dropped (the plan, phase 3), and
--    Games_bd no longer frees a slot: the collector picks every running
--    game itself. A game that started some
--    other way than Sign-up -> In Progress got no slot and was never
--    collected.
--
-- Run as root on the werewolf database after migration 28, then deploy the
-- procedures (collector_*, game_summary and game_delete_rows read the new
-- column). Rollback: 2026-12-rebuild-29-post-collector-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

-- 1. Before: a second run stops here.
DELIMITER //
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Games' AND COLUMN_NAME = 'posts_collected_at') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Games.posts_collected_at already exists: migration 29 has run already.';
  END IF;
END //
DELIMITER ;

SELECT (SELECT COUNT(*) FROM Post_collect_slots WHERE game_id IS NOT NULL) AS `slots in use`,
       (SELECT COUNT(*) FROM Post_collect_slots WHERE game_id IS NOT NULL AND last_dumped IS NOT NULL) AS `slots with a collection time`;

-- 2. The column, filled from the slots.
ALTER TABLE Games
  ADD COLUMN `posts_collected_at` datetime DEFAULT NULL COMMENT 'When the collector last fetched the thread. Running game: NULL = collect now. Stopped game: a time = collect one last time' AFTER `votes_scanned_to`;

UPDATE Games g
  JOIN (SELECT game_id, MAX(last_dumped) AS at FROM Post_collect_slots WHERE game_id IS NOT NULL GROUP BY game_id) s ON s.game_id = g.id
   SET g.posts_collected_at = s.at;

-- 3. The slots go. Games_bd is migration 21's without its slot line, in the
--    same strict sql_mode.
DROP TRIGGER IF EXISTS `Games_ai`;
DROP TRIGGER IF EXISTS `Games_au`;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
DELIMITER //
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_bd` BEFORE DELETE ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Moderators where game_id = old.id;
       delete from Votes where game_id = old.id;
       delete from Tally where game_id = old.id;
       delete from Posts where game_id = old.id;
       update Seats set modchat_id = NULL where game_id = old.id;
       delete from Chat_rooms where game_id = old.id;
       delete from Players where game_id = old.id;
       delete from Seats where game_id = old.id;
end;
  END IF;
END
//
DELIMITER ;
DROP TABLE `Post_collect_slots`;
SET @skip_triggers = NULL;

-- 4. After.
SELECT (SELECT COUNT(*) FROM Games WHERE posts_collected_at IS NOT NULL) AS `games with a collection time (want the slots with one)`,
       (SELECT COUNT(*) FROM Games g WHERE g.thread_id IS NOT NULL AND g.thread_id <> 0
           AND (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND (SELECT p.status FROM Games p WHERE p.id = g.parent_game_id) = 'In Progress'))) AS `running games the collector will read`,
       (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE = 'Games') AS `triggers left on Games (want 2: Games_bu, Games_bd)`;
