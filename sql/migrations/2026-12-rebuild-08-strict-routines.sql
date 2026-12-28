-- Rebuild migration 08: what strict mode needs inside the database.
--
-- Triggers and functions run in the SQL mode they were created with, not the
-- session's: the 12 triggers were made with '' and the 4 functions with
-- NO_ENGINE_SUBSTITUTION, so they could still store zero dates and cut or
-- blank values silently after the site goes strict. This recreates them in
-- MariaDB's default strict mode, with the same code apart from three fixes:
--
--   Moderators_ai  a new moderator's chat membership now gets open = the
--                  room's creation time (else the game's start, else now) and
--                  last_view = open, the rule of migration 04; it named
--                  neither, so it stored zero dates (or failed when strict).
--   Games_ai       the parent game's status was held in an ENUM of only four
--                  statuses; it now has all seven of Games.status, so a
--                  sub-thread of a Scheduled game doesn't fail in strict mode.
--   Votes_bi       Tally.misc holds 50 characters and Votes.misc is longer;
--                  LEFT(new.misc, 50) keeps today's cut, which strict mode
--                  would otherwise turn into a refused vote.
--
-- Games.complex, which had no default (so an insert that left it out failed
-- in strict mode) and was blank ('') in 276 games:
--   - every game with a parent (the sub-threads, and game 3844, a sub-thread
--     marked Finished) takes its parent's complexity, following the chain up
--     where the parent is a sub-thread too: the 274 blank ones, and 6 whose
--     own value differed from the parent's;
--   - games 865 and 866 are deleted: empty sub-threads (no posts, chat rooms or
--     dates) whose parent, game 862, was deleted long ago; with them go their
--     1 player row and 2 moderator rows (no other table has rows for them);
--   - the column becomes required, with default 'Medium' (the create form's
--     default), and '' leaves its list.
-- Rebuild_complex_fixes keeps each changed game's old value, and
-- Rebuild_deleted_games, _players and _moderators the deleted rows, for the
-- rollback.
--
-- Rollback: 2026-12-rebuild-08-strict-routines-rollback.sql. Run as root, with
-- the site stopped, after migration 07.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)

SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';  -- a bad value fails loudly here

-- 1. Games.complex.
CREATE TABLE Rebuild_complex_fixes (
  game_id   int unsigned NOT NULL,
  old_value varchar(10) NOT NULL COMMENT 'the value before ('' for blank)',
  PRIMARY KEY (game_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 08: games whose complex changed, for the rollback';
CREATE TABLE Rebuild_deleted_games LIKE Games;
CREATE TABLE Rebuild_deleted_players LIKE Players;
CREATE TABLE Rebuild_deleted_moderators LIKE Moderators;
INSERT INTO Rebuild_deleted_games SELECT * FROM Games WHERE id IN (865, 866) AND status = 'Sub-Thread' AND parent_game_id = 862
   AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM Games WHERE id = 862) p);
INSERT INTO Rebuild_deleted_players SELECT p.* FROM Players p JOIN Rebuild_deleted_games d ON d.id = p.game_id;
INSERT INTO Rebuild_deleted_moderators SELECT m.* FROM Moderators m JOIN Rebuild_deleted_games d ON d.id = m.game_id;
DELETE p FROM Players p JOIN Rebuild_deleted_games d ON d.id = p.game_id;
DELETE m FROM Moderators m JOIN Rebuild_deleted_games d ON d.id = m.game_id;
DELETE g FROM Games g JOIN Rebuild_deleted_games d ON d.id = g.id;

INSERT INTO Rebuild_complex_fixes SELECT id, complex FROM Games WHERE parent_game_id IS NOT NULL OR complex = '';
ALTER TABLE Games MODIFY complex enum('','Newbie','Low','Medium','High','Extreme','Kima') NULL DEFAULT NULL;
UPDATE Games SET complex = NULL WHERE complex = '';
-- Each pass copies the parent's value one level down; three passes cover the
-- deepest chain (a sub-thread of a sub-thread).
UPDATE Games s JOIN Games p ON p.id = s.parent_game_id SET s.complex = p.complex
 WHERE p.complex IS NOT NULL AND NOT (s.complex <=> p.complex);
UPDATE Games s JOIN Games p ON p.id = s.parent_game_id SET s.complex = p.complex
 WHERE p.complex IS NOT NULL AND NOT (s.complex <=> p.complex);
UPDATE Games s JOIN Games p ON p.id = s.parent_game_id SET s.complex = p.complex
 WHERE p.complex IS NOT NULL AND NOT (s.complex <=> p.complex);
DELETE f FROM Rebuild_complex_fixes f JOIN Games g ON g.id = f.game_id WHERE g.complex = f.old_value;
ALTER TABLE Games MODIFY complex enum('Newbie','Low','Medium','High','Extreme','Kima') NOT NULL DEFAULT 'Medium';  -- fails if any game is still without one

-- 2. Triggers and functions, in strict mode.
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
DELIMITER //
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_rooms_bd` BEFORE DELETE ON `Chat_rooms` FOR EACH ROW
BEGIN
  
  IF @skip_triggers IS NULL THEN
begin
       delete from Chat_users where room_id = old.id;
       delete from Chat_messages where room_id = old.id;
end;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_rooms_bu` BEFORE UPDATE ON `Chat_rooms` FOR EACH ROW
BEGIN
  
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
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_users_bi` BEFORE INSERT ON `Chat_users` FOR EACH ROW
BEGIN
  
  IF @skip_triggers IS NULL THEN
begin
if (new.user_id = 0) then
	set new.color = '#0000CC';
end if;
end;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_users_bu` BEFORE UPDATE ON `Chat_users` FOR EACH ROW
BEGIN
  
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
END
//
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
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_bu` BEFORE UPDATE ON `Games` FOR EACH ROW
BEGIN
  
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
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Moderators_ai` AFTER INSERT ON `Moderators` FOR EACH ROW
BEGIN
  
  IF @skip_triggers IS NULL THEN
Begin	
	DECLARE l_room_id INT(5);
	DECLARE l_open DATETIME;
	DECLARE done BOOL DEFAULT FALSE;
	DECLARE cur_1 CURSOR FOR SELECT r.id, COALESCE(r.created, g.start_date, NOW()) from Chat_rooms r JOIN Games g ON g.id = r.game_id where r.game_id = new.game_id AND r.id NOT IN (SELECT cr.id FROM Chat_rooms cr, Chat_users cu WHERE cr.game_id = new.game_id AND cu.room_id = cr.id AND cu.user_id = new.user_id);
	DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
	open cur_1;
	my_loop: LOOP
		FETCH cur_1 INTO l_room_id, l_open;
		IF done THEN
			CLOSE cur_1;
			LEAVE my_loop;
		END IF;
		INSERT INTO Chat_users(user_id,room_id,open,last_view) VALUES(new.user_id,l_room_id,l_open,l_open);
	END LOOP;	
END;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Players_ad` AFTER DELETE ON `Players` FOR EACH ROW
BEGIN
  
  IF @skip_triggers IS NULL THEN
Begin	
	DELETE from Replacements WHERE game_id = old.game_id AND user_id = old.user_id;
end;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Replacements_ai` AFTER INSERT ON `Replacements` FOR EACH ROW
BEGIN
  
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
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Votes_bi` BEFORE INSERT ON `Votes` FOR EACH ROW
BEGIN
  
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
insert into Tally(game_id, day, votee, voter, vote_article, vote_count,misc) Values(new.game_id, new.day, new.votee, new.voter,new.article_id, new_count,LEFT(new.misc, 50));
set new_tally := 1;
elseif(new.misc = 'nightfall') then
update Tally set nightfall=1, nightfall_article=new.article_id where id=tally_id;
set new_tally = 1;
elseif(tally_nightfall = 0) then
update Tally set Tally.unvote=1, Tally.unvote_article=new.article_id where Tally.game_id=new.game_id and Tally.day=new.day and Tally.voter=new.voter and Tally.unvote=0 and Tally.nightfall=0;
insert into Tally(game_id, day, votee, voter, vote_article, vote_count,misc) Values(new.game_id, new.day, new.votee, new.voter,new.article_id, new_count,LEFT(new.misc, 50));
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
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `Get_name`(gid int(11), uid int(6)) RETURNS char(50) CHARSET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci
    DETERMINISTIC
BEGIN
 DECLARE ret char(50);
 IF ((select vote_by_alias from Games where id=gid) = 'Yes') THEN
   select player_alias into ret from Players_r p where p.user_id=uid and p.game_id=gid;
 END IF;
 IF (ret is null) THEN
   select name into ret from Users u where u.id=uid;
 END IF;
 return ret;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `get_non_voters`(game int, game_day int) RETURNS text CHARSET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci
    READS SQL DATA
begin
declare nonvoters text;

select group_concat(Get_name(game,p.user_id) order by Get_name(game,p.user_id) separator ', ') into nonvoters from Players_r p where p.game_id = game and (p.death_day is null or p.death_day >= game_day) and p.user_id not in (select voter from Tally t where t.game_id = p.game_id and t.unvote=0 and t.day = game_day);
return nonvoters;
end
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `get_non_voters_count`(game int, game_day int) RETURNS int(11)
    READS SQL DATA
begin
declare nonvoters integer;
select count(*) into nonvoters from Players_r p, Users u where p.game_id = game and (p.death_day is null or p.death_day >= game_day) and p.user_id = u.id and p.user_id not in (select voter from Tally t where t.game_id = p.game_id and t.unvote=0 and t.day = game_day);
return nonvoters;
end
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `Get_tally`(gid int(11), nday int(3), tallytype char(5), tallysource char(4)) RETURNS text CHARSET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci
    DETERMINISTIC
BEGIN
 DECLARE ret text;
 DECLARE strikeBegin char(8);
 DECLARE strikeEnd char(9);

 drop temporary table if exists T_Tally;
 CREATE TEMPORARY TABLE T_Tally
   SELECT * from Tally where game_id=gid and day = nday;

 IF tallysource = 'bgg'
 THEN
   SET strikeBegin = '[-]';
   SET strikeEnd = '[/-]';
 ELSE
   SET strikeBegin = '<strike>';
   SET strikeEnd = '</strike>';
 END IF;

 IF tallytype = 'lhv' THEN
     SELECT CAST( GROUP_CONCAT( '[b]', votee,  '[/b] - ', total,  ' - ', vote_str,  '\n' SEPARATOR  '' ) AS CHAR ) into ret
       FROM (
         SELECT
           1 AS dummy,
           IF(votee, Get_name(game_id, votee), misc) AS votee,
           SUM( IF( unvote, 0, 1 ) ) AS total,
           GROUP_CONCAT( IF( unvote,
             CONCAT(strikeBegin, CONCAT(Get_name(game_id, voter), '(',vote_count,')'), strikeEnd),
             CONCAT(Get_name(game_id, voter), IF(nightfall,'*',''), '(',vote_count, ')') )
             ORDER BY vote_count
             SEPARATOR  ', ') AS vote_str
         FROM T_Tally
         GROUP BY votee
         ORDER BY total DESC , MIN( IF( unvote, NULL , vote_count ) ) ASC
       ) AS tab
       GROUP BY dummy;
 ELSEIF tallytype = 'lhlv' THEN
     SELECT CAST( GROUP_CONCAT( '[b]', votee,  '[/b] - ', total,  ' - ', vote_str,  '\n' SEPARATOR  '' ) AS CHAR ) into ret
       FROM (
         SELECT
           1 AS dummy,
           IF(votee, Get_name(game_id, votee), misc) AS votee,
           SUM( IF( unvote, 0, 1 ) ) AS total,
           GROUP_CONCAT( IF( unvote,
             CONCAT(strikeBegin, CONCAT(Get_name(game_id, voter), '(',vote_count,')'), strikeEnd),
             CONCAT(Get_name(game_id, voter), IF(nightfall,'*',''), '(',vote_count, ')') )
             ORDER BY vote_count
             SEPARATOR  ', ') AS vote_str
         FROM T_Tally
         GROUP BY votee
         ORDER BY total DESC , MAX( IF( unvote, NULL , vote_count ) ) ASC
       ) AS tab
       GROUP BY dummy;
 ELSEIF tallytype = 'inv' THEN
     SELECT CAST( GROUP_CONCAT( '[b]', voter,  '[/b] - ', total,  ' - ', vote_str,  '\n' SEPARATOR  '' ) AS CHAR ) into ret
       FROM (
         SELECT
           1 AS dummy,
           Get_name(game_id, voter) AS voter,
           Count(1) AS total,
           GROUP_CONCAT( IF( unvote,
             CONCAT(strikeBegin, CONCAT(IF(votee, Get_name(game_id, votee), misc), '(',vote_count,')'), strikeEnd),
             CONCAT(IF(votee, Get_name(game_id, votee), misc), IF(nightfall,'*',''), '(',vote_count, ')') )
             ORDER BY vote_count
             SEPARATOR  ', ') AS vote_str
         FROM T_Tally
         GROUP BY voter
         ORDER BY voter ASC
       ) AS tab
       GROUP BY dummy;
 END IF;

 return ret;
END
//
DELIMITER ;

-- 3. Check.
SELECT 'trigger' AS kind, trigger_name AS name, sql_mode FROM information_schema.triggers WHERE trigger_schema = DATABASE()
UNION ALL SELECT 'function', routine_name, sql_mode FROM information_schema.routines WHERE routine_schema = DATABASE() ORDER BY 1, 2;
SELECT (SELECT COUNT(*) FROM Rebuild_complex_fixes WHERE old_value = '') AS `blank games given a complexity`,
       (SELECT COUNT(*) FROM Rebuild_complex_fixes WHERE old_value <> '') AS `games changed to the parent's`,
       (SELECT COUNT(*) FROM Rebuild_deleted_games) AS `orphan sub-threads deleted`,
       (SELECT COUNT(*) FROM Games s JOIN Games p ON p.id = s.parent_game_id WHERE s.complex <> p.complex) AS `differ from parent (want 0)`;
