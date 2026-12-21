-- Data-model cleanup (audit 2026-12-21): drop tables, views and columns that
-- nothing uses, and take the old Google Calendar sync out of the Games triggers.
--
-- Checked on production 2026-12-21 before writing this:
--   * Update_calendar (13.5k rows) and Games.calendar_id (394 games) were the
--     queue and ids for a Google Calendar sync that no longer exists. Only the
--     Games triggers still wrote to them.
--   * Users_ngrams (9.2k rows), Chat_message_actions (empty), and the views
--     Players_month and Users_start_month: nothing reads them.
--   * Games.expired: 0 on every game. It was the flag for bin/games_past_due.pl,
--     which never ran; bin/stale_games.php + Games.stale_notice_at do that job.
--   * Post_collect_slots.run_order and Posts.page (with its index page_idx):
--     0 on every row and never written.
-- No page, script, view, routine or event uses any of them.
--
-- KEPT on purpose: Game_series, Games.series_id and the view
-- Users_series_result (a future game-series feature), automod and physics
-- tables and columns, the competition tables, and Misc_users.
--
-- Order matters: the triggers are replaced first, so no Games insert, update
-- or delete ever runs a trigger that points at a dropped table or column.
-- CREATE OR REPLACE swaps each trigger in one step (no moment without it).
-- Apart from the calendar lines, the trigger bodies are unchanged (they still
-- fill Post_collect_slots, set start/end dates and reset chats). They are
-- created with the same sql_mode ('') and character set as the originals.
-- The definer is whoever runs this; on production that is the app user,
-- as before.
--
-- Safe to run before or after the deploy: no code uses any of these. Safe to
-- run twice (OR REPLACE / IF EXISTS).
-- Run with the mariadb client (it needs the DELIMITER lines).
-- To undo: 2026-12-drop-unused-model-rollback.sql (structure only; the
-- dropped rows come back only from the backup taken before running this).

SET @saved_sql_mode = @@sql_mode;
SET @saved_cs_client = @@character_set_client;
SET @saved_cs_results = @@character_set_results;
SET @saved_col_connection = @@collation_connection;
SET sql_mode = '';
SET character_set_client = utf8;
SET character_set_results = utf8;
SET collation_connection = utf8_general_ci;

-- 1. Triggers without the calendar writes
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
end;;
CREATE OR REPLACE TRIGGER `Games_au` AFTER UPDATE ON `Games` FOR EACH ROW begin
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
end;;
DELIMITER ;
-- Games_ad only queued calendar deletes.
DROP TRIGGER IF EXISTS Games_ad;

SET sql_mode = @saved_sql_mode;
SET character_set_client = @saved_cs_client;
SET character_set_results = @saved_cs_results;
SET collation_connection = @saved_col_connection;

-- 2. Views
DROP VIEW IF EXISTS Players_month, Users_start_month;

-- 3. Tables
DROP TABLE IF EXISTS Update_calendar, Users_ngrams, Chat_message_actions;

-- 4. Columns
ALTER TABLE Games DROP COLUMN IF EXISTS calendar_id, DROP COLUMN IF EXISTS expired;
ALTER TABLE Post_collect_slots DROP COLUMN IF EXISTS run_order;
-- Posts (~3.5M rows, 3.5 GB): drop the index first (quick, no table copy).
-- Dropping the column then REBUILDS the table: it can't be instant, because
-- Posts still has the hidden FTS_DOC_ID column the FULLTEXT index left behind
-- (2026-12-posts-fulltext-drop.sql). The rebuild removes that too, along with
-- its fts_* helper files. It is online (LOCK=NONE): the site and the post
-- collector keep reading and writing meanwhile; if MariaDB couldn't do it
-- online, the statement fails and changes nothing. It needs free disk about
-- the size of Posts (~3.7 GB) while it runs.
-- Tested 2026-12-21 on the VM's copy of the production data: 79 s. Expect a
-- few minutes on production (slower CPU).
ALTER TABLE Posts DROP INDEX IF EXISTS page_idx, ALGORITHM=INPLACE, LOCK=NONE;
ALTER TABLE Posts DROP COLUMN IF EXISTS page, ALGORITHM=INPLACE, LOCK=NONE;
