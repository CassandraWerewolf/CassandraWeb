-- Rollback of rebuild migration 29: puts Post_collect_slots and the triggers
-- Games_ai and Games_au back (and Games_bd's slot line) and drops Games.posts_collected_at. Put the
-- procedures back as they were before phase 6 step 5 first (git checkout of
-- sql/procedures, then npm run db:procedures): the collector_* procedures,
-- game_summary and game_delete_rows read the column.
--
-- The slots come back as 20 rows with minute 0 (every slot had minute 0 on
-- the VM data); each running game gets one, with its collection time. The
-- triggers are migration 08's, in its strict sql_mode.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

CREATE TABLE IF NOT EXISTS `Post_collect_slots` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `game_id` int(10) unsigned DEFAULT NULL,
  `minute` tinyint(3) unsigned NOT NULL,
  `last_dumped` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_Post_collect_slots_game_id` (`game_id`),
  CONSTRAINT `fk_Post_collect_slots_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
);

DELIMITER //
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Games' AND COLUMN_NAME = 'posts_collected_at')
     AND NOT EXISTS (SELECT 1 FROM Post_collect_slots) THEN
    INSERT INTO Post_collect_slots (game_id, minute, last_dumped)
    SELECT g.id, 0, g.posts_collected_at FROM Games g
     WHERE g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND (SELECT p.status FROM Games p WHERE p.id = g.parent_game_id) = 'In Progress')
     ORDER BY g.id;
    WHILE (SELECT COUNT(*) FROM Post_collect_slots) < 20 DO
      INSERT INTO Post_collect_slots (game_id, minute) VALUES (NULL, 0);
    END WHILE;
  END IF;
END //

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_ai` AFTER INSERT ON `Games` FOR EACH ROW
BEGIN
  
  IF @skip_triggers IS NULL THEN
begin
declare slot_id tinyint;
declare parent_status enum('Finished','In Progress','Sign-up','Scheduled','Sub-Thread','Unknown','Canceled');
if new.status = 'In Progress' Then
	set slot_id = (select id from Post_collect_slots where id = (select min(id) from Post_collect_slots where game_id is null));
	update Post_collect_slots set game_id = new.id where id=slot_id;
elseif new.status = 'Sub-Thread' then
	set parent_status = (select status from Games where id = new.parent_game_id);
	if parent_status = 'In Progress' then
		set slot_id = (select id from Post_collect_slots where id = (select min(id) from Post_collect_slots where game_id is null));
		update Post_collect_slots set game_id = new.id where id=slot_id;
	end if;
end if;
end;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_au` AFTER UPDATE ON `Games` FOR EACH ROW
BEGIN
  
  IF @skip_triggers IS NULL THEN
begin
declare done bool default false;
declare slot_id tinyint;
declare game int(4);
declare cur cursor for select id from Games where parent_game_id = new.id and status = 'Sub-Thread';
declare continue handler for sqlstate '02000' set done = true;
if (new.status = 'In Progress' and old.status='Sign-up') Then
	set slot_id = (select id from Post_collect_slots where id = (select min(id) from Post_collect_slots where game_id is null));
	update Post_collect_slots set game_id = new.id where id=slot_id;
	open cur;
	subthread_loop_add: loop
		fetch cur into game;
		if done then leave subthread_loop_add; end if;
		set slot_id = (select id from Post_collect_slots where id = (select min(id) from Post_collect_slots where game_id is null));
		update Post_collect_slots set game_id = game where id=slot_id;
	end loop subthread_loop_add;
	close cur;
elseif (new.status = 'Finished' and old.status = 'In Progress') then
	set slot_id = (select id from Post_collect_slots where game_id = new.id);
	update Post_collect_slots set game_id = NULL, last_dumped = NULL where id = slot_id;
	open cur;
	subthread_loop_remove: loop
		fetch cur into game;
		if done then leave subthread_loop_remove; end if;
		set slot_id = (select id from Post_collect_slots where game_id = game);
		update Post_collect_slots set game_id = NULL, last_dumped = NULL where id = slot_id;
	end loop subthread_loop_remove;
	close cur;
end if;
end;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_bd` BEFORE DELETE ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Moderators where game_id = old.id;
       update Post_collect_slots set game_id = NULL, last_dumped = NULL where game_id = old.id;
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

ALTER TABLE Games DROP COLUMN IF EXISTS `posts_collected_at`;
SET @skip_triggers = NULL;
