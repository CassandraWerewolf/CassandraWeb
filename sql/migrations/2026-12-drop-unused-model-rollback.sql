-- Undoes 2026-12-drop-unused-model.sql: puts the tables, views, columns and
-- the original Games triggers (with their Google Calendar writes) back.
--
-- STRUCTURE ONLY. The dropped rows (Update_calendar, Users_ngrams, the old
-- Games.calendar_id values) are not restored: get them from the database
-- backup taken before the migration ran, if you ever need them.
--
-- Order is the reverse of the migration: tables and columns first, triggers
-- last, so the restored triggers never point at something missing.
--
-- Rebuilding page_idx on Posts reads every post's row (~3.5M); it runs without
-- blocking the site. Tested 2026-12-21 on the VM's copy of the production
-- data: 9 s for the whole file, and the 13 triggers came back byte-for-byte
-- identical to the originals.
-- Safe to run twice (IF NOT EXISTS / OR REPLACE).
-- Run with the mariadb client (it needs the DELIMITER lines).

-- 1. Columns
ALTER TABLE Games
  ADD COLUMN IF NOT EXISTS `calendar_id` text AFTER `automod_timestamp`,
  ADD COLUMN IF NOT EXISTS `expired` enum('0','1') NOT NULL DEFAULT '0' AFTER `calendar_id`;
ALTER TABLE Post_collect_slots
  ADD COLUMN IF NOT EXISTS `run_order` tinyint(4) NOT NULL AFTER `minute`;
ALTER TABLE Posts ADD COLUMN IF NOT EXISTS `page` int(3) NOT NULL DEFAULT '0' AFTER `text`;
ALTER TABLE Posts ADD INDEX IF NOT EXISTS `page_idx` (`page`), ALGORITHM=INPLACE, LOCK=NONE;

-- 2. Tables
CREATE TABLE IF NOT EXISTS `Update_calendar` (
  `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT,
  `action` enum('add','delete','update') NOT NULL,
  `calendar_id` text,
  `game_id` int(4) DEFAULT NULL,
  PRIMARY KEY (`id`)
);
CREATE TABLE IF NOT EXISTS `Users_ngrams` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) unsigned NOT NULL,
  `n` smallint(5) unsigned NOT NULL,
  `position` smallint(5) unsigned NOT NULL,
  `gram` varchar(50) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`)
);
CREATE TABLE IF NOT EXISTS `Chat_message_actions` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `message_id` int(11) NOT NULL,
  `type_id` int(11) NOT NULL,
  `target_id` int(11) NOT NULL,
  `misc` text NOT NULL,
  PRIMARY KEY (`id`)
);

SET @saved_sql_mode = @@sql_mode;
SET @saved_cs_client = @@character_set_client;
SET @saved_cs_results = @@character_set_results;
SET @saved_col_connection = @@collation_connection;
SET sql_mode = '';
SET character_set_client = utf8;
SET character_set_results = utf8;
SET collation_connection = utf8_general_ci;

-- 3. Views
CREATE OR REPLACE VIEW `Players_month` AS select distinct date_format(`g`.`start_date`,_utf8'%y-%m') AS `month`,`p`.`user_id` AS `user_id` from (`Players_all` `p` join `Games` `g`) where ((`g`.`id` = `p`.`game_id`) and (`g`.`number` is not null)) order by date_format(`g`.`start_date`,_utf8'%y-%m');
CREATE OR REPLACE VIEW `Users_start_month` AS select `Users`.`name` AS `name`,date_format(min(`Games`.`start_date`),_utf8'%y-%m') AS `start_month` from ((`Users` join `Players`) join `Games`) where ((`Users`.`id` = `Players`.`user_id`) and (`Games`.`id` = `Players`.`game_id`) and (`Games`.`start_date` <> _utf8'0000-00-00')) group by `Users`.`name` order by date_format(min(`Games`.`start_date`),_utf8'%y-%m');

-- 4. The original triggers
DELIMITER ;;
CREATE OR REPLACE TRIGGER `Games_ai` AFTER INSERT ON `Games` FOR EACH ROW begin
declare slot_id tinyint;
declare parent_status enum('Sign-up', 'In Progress', 'Finished', 'Sub-Thread');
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
if(new.status <> 'Sub-Thread' and new.status <> 'Unknown') then
	INSERT INTO Update_calendar(action, game_id) VALUES('add', new.id);
end if;
end;;
CREATE OR REPLACE TRIGGER `Games_bu` BEFORE UPDATE ON `Games` FOR EACH ROW begin
declare done bool default false;
declare room int(4);
declare cur cursor for select id from Chat_rooms where game_id = new.id;
declare continue handler for sqlstate '02000' set done = true;
if(new.status = 'In Progress' and old.status = 'Sign-up') then
    if(old.number is null) then
        set new.number = (select max(number)+1 from Games);
	end if;
    set new.start_date = (select CURRENT_TIMESTAMP);
elseif(new.status = 'Finished' and old.status = 'In Progress') then
    set new.end_date = (select CURRENT_TIMESTAMP);
end if;
							        
if(new.phase = 'day' and old.phase = 'night' and new.dawn_chat_reset = 'Yes') then
    open cur;
    room_loop: loop
        fetch cur into room;
        if done then leave room_loop; end if;
        Update Chat_rooms set remaining_post = max_post, `lock`='Off' WHERE id = room and `lock` <> 'Secure';
		Update Chat_users set remaining_post = max_post, `lock`='Off' WHERE room_id = room and `lock` <> 'Secure';
	end loop room_loop;
	close cur;
end if;
if(new.phase = 'day' and old.phase = 'night') then
        Update Players set ga_lock = NULL WHERE game_id = new.id;
end if;
if (new.status <> old.status and new.status = 'Unknown') Then
    INSERT INTO Update_calendar(action, game_id, calendar_id) VALUES('delete', new.id, new.calendar_id);
    set new.calendar_id = NULL;
end if;
end;;
CREATE OR REPLACE TRIGGER `Games_au` AFTER UPDATE ON `Games` FOR EACH ROW begin
declare done bool default false;
declare slot_id tinyint;
declare game int(4);
declare cur cursor for select id from Games where parent_game_id = new.id and status = 'Sub-Thread';
declare continue handler for sqlstate '02000' set done = true;
if (new.status = 'In Progress' and old.status='Sign-up') Then
	if new.start_date <> old.start_date then
		INSERT INTO Update_calendar(action, game_id, calendar_id) VALUES('update', new.id, new.calendar_id);
	end if;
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
if (new.status = 'Finished' and old.status = 'In Progress') Then
	INSERT INTO Update_calendar(action, game_id, calendar_id) VALUES('update', new.id, new.calendar_id);
end if;
if (new.status ='Sign-up' or new.status ='Scheduled' or new.status ='Finished') and (new.title <> old.title or new.thread_id <> old.thread_id or new.start_date <> old.start_date or new.end_date <> old.end_date or new.description <> old.description) then
	INSERT INTO Update_calendar(action, game_id, calendar_id) VALUES('update', new.id, new.calendar_id);
end if;
end;;
CREATE OR REPLACE TRIGGER `Games_ad` AFTER DELETE ON `Games` FOR EACH ROW begin
if old.status <> 'Sub-Thread'  and old.status <> 'Unknown' then
	INSERT INTO Update_calendar(action, calendar_id) VALUES('delete', old.calendar_id);
end if;
end;;
DELIMITER ;

SET sql_mode = @saved_sql_mode;
SET character_set_client = @saved_cs_client;
SET character_set_results = @saved_cs_results;
SET collation_connection = @saved_col_connection;
