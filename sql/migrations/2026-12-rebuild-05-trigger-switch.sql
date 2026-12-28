-- Rebuild migration 05: a switch to turn the triggers off for one session.
--
-- MariaDB has no setting that turns triggers off, so each of the 12 triggers
-- now starts with IF @skip_triggers IS NULL. A migration that runs
--   SET @skip_triggers = 1;
-- changes data without firing any trigger. The variable belongs to that one
-- connection, so the site's own connections still fire every trigger, and
-- nothing is ever left dropped. Each trigger's own code is unchanged, and
-- CREATE OR REPLACE swaps it in one step.
--
-- Recreating them here also moves them from utf8mb3 to utf8mb4 (they take the
-- session's character set). Their SQL mode stays '' as before.
--
-- Run as root. Rollback: 2026-12-rebuild-05-trigger-switch-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = '';

DELIMITER //

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_rooms_bd` BEFORE DELETE ON `Chat_rooms` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Chat_users where room_id = old.id;
       delete from Chat_messages where room_id = old.id;
end;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_rooms_bu` BEFORE UPDATE ON `Chat_rooms` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
if ( !(new.max_post <=> old.max_post) ) then
	if((old.max_post is NULL) or (new.max_post is NULL)) then
		set new.remaining_post = new.max_post;
	else
		set new.remaining_post = new.max_post - old.max_post +	old.remaining_post;
	end if;
end if;	
if ( new.`lock` <> 'Secure' and !(old.remaining_post <=> new.remaining_post) ) then
    if(new.remaining_post <= 0) then
        set new.`lock` = 'On';
    else
        set new.`lock` = 'Off';
    end if;
end if;
end;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_users_bi` BEFORE INSERT ON `Chat_users` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
if (new.user_id = 0) then
	set new.color = '#0000CC';
end if;
end;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_users_bu` BEFORE UPDATE ON `Chat_users` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
if ( !(new.max_post <=> old.max_post) ) then
	if((old.max_post is NULL) or (new.max_post is NULL)) then
		set new.remaining_post = new.max_post;
	else
		set new.remaining_post = new.max_post - old.max_post +	old.remaining_post;
	end if;
end if;	
if ( new.`lock` <> 'Secure' and !(old.remaining_post <=> new.remaining_post) ) then
    if(new.remaining_post <= 0) then
        set new.`lock` = 'On';
    else
        set new.`lock` = 'Off';
    end if;
end if;
if (new.user_id = 0) then
	set new.color = '#0000CC';
end if;
end;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_ai` AFTER INSERT ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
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
end;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_au` AFTER UPDATE ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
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
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_bd` BEFORE DELETE ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Moderators where game_id = old.id;
       delete from Players where game_id = old.id;
       delete from Replacements where game_id = old.id;
       update Post_collect_slots set game_id = NULL, last_dumped = NULL where game_id = old.id;
       delete from Posts where game_id = old.id;
       delete from Votes where game_id = old.id;
       delete from Tally where game_id = old.id;
       delete from Chat_rooms where game_id = old.id;
end;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_bu` BEFORE UPDATE ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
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
end;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Moderators_ai` AFTER INSERT ON `Moderators` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
Begin	
	DECLARE l_room_id INT(5);
	DECLARE done BOOL DEFAULT FALSE;
	DECLARE cur_1 CURSOR FOR SELECT r.id from Chat_rooms r where r.game_id = new.game_id AND r.id NOT IN (SELECT cr.id FROM Chat_rooms cr, Chat_users cu WHERE cr.game_id = new.game_id AND cu.room_id = cr.id AND cu.user_id = new.user_id);
	DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
	open cur_1;
	my_loop: LOOP
		FETCH cur_1 INTO l_room_id;
		IF done THEN
			CLOSE cur_1;
			LEAVE my_loop;
		END IF;
		INSERT INTO Chat_users(user_id,room_id) VALUES(new.user_id,l_room_id);
	END LOOP;	
END;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Players_ad` AFTER DELETE ON `Players` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
Begin	
	DELETE from Replacements WHERE game_id = old.game_id AND user_id = old.user_id;
end;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Replacements_ai` AFTER INSERT ON `Replacements` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
BEGIN
	DECLARE l_prev INT;
	DECLARE l_room_id INT(5);
	DECLARE l_alias VARCHAR(50);
	DECLARE l_secret ENUM('on', '');
	DECLARE l_last_view DATETIME;
	DECLARE l_color VARCHAR(7);
	DECLARE l_lock ENUM('Off', 'On', 'Secure');
	DECLARE l_max_post INT(11);
	DECLARE l_remaining_post INT(11);
	DECLARE l_open DATETIME;
	DECLARE l_close DATETIME;
	DECLARE done BOOL DEFAULT FALSE;
	DECLARE cur_1 CURSOR FOR SELECT u.room_id,u.alias,u.secret,u.last_view,u.color,u.lock,u.max_post,u.remaining_post,u.open,u.close from Chat_users u, Chat_rooms r where r.game_id = new.game_id and u.room_id = r.id and u.user_id = l_prev AND r.id NOT IN (SELECT cr.id FROM Chat_rooms cr, Chat_users cu WHERE cr.game_id = new.game_id AND cu.room_id = cr.id AND cu.user_id = new.replace_id);
	DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;

	
	
	SET l_prev = COALESCE((SELECT r.replace_id FROM Replacements r
	                        WHERE r.game_id = new.game_id AND r.user_id = new.user_id AND r.id < new.id
	                        ORDER BY r.id DESC LIMIT 1), new.user_id);

	UPDATE Tally SET votee = new.replace_id WHERE game_id=new.game_id AND votee = l_prev;
	UPDATE Tally SET voter = new.replace_id WHERE game_id=new.game_id AND voter = l_prev;

	UPDATE Votes SET votee = new.replace_id WHERE game_id=new.game_id AND votee = l_prev;
	UPDATE Votes SET voter = new.replace_id WHERE game_id=new.game_id AND voter = l_prev;

	open cur_1;
	my_loop: LOOP
		FETCH cur_1 INTO l_room_id,l_alias,l_secret,l_last_view,l_color,l_lock,l_max_post,l_remaining_post,l_open,l_close;

		IF done THEN
			CLOSE cur_1;
			LEAVE my_loop;
		END IF;

		IF l_secret = 'on' THEN
			UPDATE Chat_users u SET u.user_id = new.replace_id WHERE u.room_id= l_room_id and u.user_id = l_prev;
			UPDATE Chat_messages m SET m.user_id = new.replace_id WHERE m.room_id = l_room_id and m.user_id = l_prev;
		ELSE
			INSERT INTO Chat_users(user_id,room_id, alias, secret,last_view,color,`lock`,max_post,remaining_post,open,close) VALUES(new.replace_id,l_room_id,l_alias,l_secret,l_last_view,l_color,l_lock,l_max_post,l_remaining_post,l_open,l_close);
		END IF;
	END LOOP;
END;
  END IF;
END//

CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Votes_bi` BEFORE INSERT ON `Votes` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
vote_check:begin
declare tally_id int(11);
declare tally_nightfall int(11);
declare new_count int(11);
declare new_tally int(1);
if new.valid != 1 then
leave vote_check;
end if;
set new_tally := 0;
set new_count := (select max(vote_count) from Tally where game_id = new.game_id and day = new.day);
if(new_count is NULL) then
set new_count := 1;
else
set new_count := new_count + 1;
end if;
if(new.type = 'vote') then
select id, nightfall INTO tally_id, tally_nightfall from Tally where Tally.game_id=new.game_id and Tally.day=new.day and Tally.voter=new.voter and Tally.unvote=0;
if(tally_id is null) then
insert into Tally(game_id, day, votee, voter, vote_article, vote_count,misc) Values(new.game_id, new.day, new.votee, new.voter,new.article_id, new_count,new.misc);
set new_tally := 1;
elseif(new.misc = 'nightfall') then
update Tally set nightfall=1, nightfall_article=new.article_id where id=tally_id;
set new_tally = 1;
elseif(tally_nightfall = 0) then
update Tally set Tally.unvote=1, Tally.unvote_article=new.article_id where Tally.game_id=new.game_id and Tally.day=new.day and Tally.voter=new.voter and Tally.unvote=0 and Tally.nightfall=0;
insert into Tally(game_id, day, votee, voter, vote_article, vote_count,misc) Values(new.game_id, new.day, new.votee, new.voter,new.article_id, new_count,new.misc);
set new_tally := 1;
end if;
elseif(new.type = 'unvote') then
update Tally set Tally.unvote=1, Tally.unvote_article=new.article_id where Tally.game_id=new.game_id and Tally.day=new.day and Tally.voter=new.voter and Tally.unvote=0 and Tally.nightfall=0;
set new_tally = 1;
end if;
if(new_tally = 1) then
update Games set updated_tally = 1 where Games.id = new.game_id;
end if;
end;
  END IF;
END//

DELIMITER ;

SELECT trigger_name, character_set_client, collation_connection FROM information_schema.triggers
 WHERE trigger_schema = DATABASE() ORDER BY trigger_name;
