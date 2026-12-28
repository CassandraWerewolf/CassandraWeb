-- Rebuild migration 45: the views, functions and triggers that still run as
-- the old site's account (DEFINER = dbuser) run as cassy_owner instead, so
-- dbuser can be dropped at cutover (docs/rebuild/cutover.md, C2). Without
-- this, each of them would fail once dbuser is gone ("the user specified as a
-- definer does not exist"), and the triggers fire on every game, vote and chat
-- change the rebuilt site makes.
--
-- What moves (20 objects, recounted on the dev VM's copy of the production
-- data, 2026-12-25; every other view, routine and trigger already runs as
-- cassy_owner):
--   - 7 views: Players_all, Players_r, Users_game_totals, Users_game_ranks,
--     Users_modded_totals, Users_modded_ranks, Users_series_result;
--   - 4 functions of the old site: Get_name, get_non_voters,
--     get_non_voters_count, Get_tally (each gets a COMMENT now);
--   - 9 triggers: Chat_rooms_bu, Chat_rooms_bd, Chat_users_bi, Chat_users_bu,
--     Games_bu, Games_bd, Moderators_ai, Votes_bi, and Replacements_ai on
--     Rebuild21_replacements (the parking table rebuild migration 21 kept for
--     its rollback; rebuild migration 47, in cutover step B5, drops both).
-- Each keeps its code, its SQL SECURITY DEFINER and the strict SQL mode of
-- rebuild migration 08; only the definer changes. A trigger runs with its
-- definer's rights, which include the TRIGGER right on its table: cassy_owner
-- gets TRIGGER on werewolf (it can't sign in, so the right lets no one in).
--
-- Nothing is dropped. The rebuild doesn't call the 4 functions (it has
-- game_vote_name, game_non_voters and the TypeScript tally), so after this
-- `npm run db:procedures` lists them as orphans (cassy_owner, no file) and
-- keeps them; dropping them waits for Todd's OK.
--
-- For a migrated database only: Replacements_ai's table exists only there. A
-- new database gets the same definers from sql/werewolf_schema.sql,
-- sql/werewolf_routines.sql and sql/werewolf_accounts.sql.
--
-- Run as root, after rebuild migration 44 (cutover step B5). Running it again
-- changes nothing.
-- Rollback: 2026-12-rebuild-45-definer-cassy-owner-rollback.sql (needs dbuser
-- to exist, so before C2's DROP USER).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
-- The SQL mode each function and trigger keeps (rebuild migration 08).
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

-- 1. cassy_owner may fire the triggers it now defines.
GRANT TRIGGER ON `werewolf`.* TO `cassy_owner`@`localhost`;

-- 2. The views, as sql/werewolf_schema.sql defines them.
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER VIEW `Players_all` AS SELECT DISTINCT p.game_id AS game_id, p.user_id AS user_id, CASE WHEN EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number) THEN 'replaced' WHEN p.holder_number = 1 THEN 'player' ELSE 'replacement' END AS type, f.user_id AS original_id, s.player_alias AS player_alias, s.alias_color AS alias_color FROM Players p JOIN Seats s ON s.id = p.seat_id JOIN Players f ON f.seat_id = p.seat_id AND f.holder_number = 1 ORDER BY game_id, user_id;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER VIEW `Players_r` AS SELECT DISTINCT p.game_id AS game_id, p.user_id AS user_id, s.death_phase AS death_phase, s.death_day AS death_day, s.player_alias AS player_alias FROM Players p JOIN Seats s ON s.id = p.seat_id WHERE NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number) ORDER BY game_id, user_id;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER VIEW `Users_game_totals` AS select `Players_all`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_played` from ((`Users` join `Players_all`) join `Games`) where `Games`.`number` <> 0 and `Users`.`id` = `Players_all`.`user_id` and `Players_all`.`game_id` = `Games`.`id` and `Games`.`status` in ('In Progress','Finished') group by `Users`.`name` order by count(0) desc;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER VIEW `Users_game_ranks` AS select `t`.`user_id` AS `user_id`,`t`.`name` AS `name`,`t`.`games_played` AS `games_played`,rank() over ( order by `t`.`games_played` desc) AS `rank` from `Users_game_totals` `t` order by `t`.`games_played` desc,`t`.`name`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER VIEW `Users_modded_totals` AS select `Moderators`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_moderated` from ((`Users` join `Moderators`) join `Games`) where `Moderators`.`user_id` <> 306 and `Games`.`number` <> 0 and `Users`.`id` = `Moderators`.`user_id` and `Moderators`.`game_id` = `Games`.`id` and `Games`.`status` in ('In Progress','Finished') group by `Users`.`name` order by count(0) desc;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER VIEW `Users_modded_ranks` AS select `t`.`user_id` AS `user_id`,`t`.`name` AS `name`,`t`.`games_moderated` AS `games_moderated`,rank() over ( order by `t`.`games_moderated` desc) AS `rank` from `Users_modded_totals` `t` order by `t`.`games_moderated` desc,`t`.`name`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`cassy_owner`@`localhost` SQL SECURITY DEFINER VIEW `Users_series_result` AS SELECT g.series_id AS series_id, pa.user_id AS user_id, s.side AS side, g.winner AS winner FROM Players_all pa JOIN Games g ON g.id = pa.game_id JOIN Players f ON f.game_id = pa.game_id AND f.user_id = pa.original_id AND f.holder_number = 1 JOIN Seats s ON s.id = f.seat_id WHERE g.series_id IS NOT NULL AND g.status = 'Finished';

-- 3. The old site's functions, as sql/werewolf_routines.sql defines them (with a COMMENT now).
DELIMITER //

-- Get_name: the name a person's votes go by in a game: the seat's alias when
-- the game votes by alias, else the user name.
--
-- Access: none (the old site called it as dbuser; no cassy_ account has EXECUTE)
-- Called by: get_non_voters, Get_tally (nothing else in the old site).
--   The rebuild uses game_vote_name instead.
-- Parameters: gid - the game's id; uid - the user's id
-- Returns: the alias or the name, at most 50 characters; NULL for an unknown user
-- Errors: none
CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` FUNCTION `Get_name`(gid int(11), uid int(6)) RETURNS char(50) CHARSET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci
    DETERMINISTIC
    COMMENT 'Old site: the name a person''s votes go by in a game (seat alias in vote-by-alias games, else user name).'
BEGIN
 DECLARE ret char(50);
 IF ((select vote_by_alias from Games where id=gid) = 'Yes') THEN
   select player_alias into ret from Players_r p where p.user_id=uid and p.game_id=gid;
 END IF;
 IF (ret is null) THEN
   select name into ret from Users u where u.id=uid;
 END IF;
 return ret;
END //

-- get_non_voters: the living players of a game day who have no standing
-- vote, as one comma-separated list of the names their votes go by.
--
-- Access: none (the old site called it as dbuser; no cassy_ account has EXECUTE)
-- Called by: the old site's tally and vote pages (werewolf/show_game_tally.php,
--   show_game_votes.php and their variants) and bin/get_tally.pl. The
--   rebuild uses game_non_voters instead.
-- Parameters: game - the game's id; game_day - the day number
-- Returns: the names, sorted; NULL when everyone has voted
-- Errors: none
CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` FUNCTION `get_non_voters`(game int, game_day int) RETURNS text CHARSET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci
    READS SQL DATA
    COMMENT 'Old site: the comma-separated names of a game day''s living players with no standing vote.'
begin
declare nonvoters text;

select group_concat(Get_name(game,p.user_id) order by Get_name(game,p.user_id) separator ', ') into nonvoters from Players_r p where p.game_id = game and (p.death_day is null or p.death_day >= game_day) and p.user_id not in (select voter from Tally t where t.game_id = p.game_id and t.unvote=0 and t.day = game_day);
return nonvoters;
end //

-- get_non_voters_count: how many living players of a game day have no
-- standing vote.
--
-- Access: none (the old site called it as dbuser; no cassy_ account has EXECUTE)
-- Called by: the old site's bin/game_function_sub.pl; nothing in the rebuild
-- Parameters: game - the game's id; game_day - the day number
-- Returns: the count, 0 or more
-- Errors: none
CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` FUNCTION `get_non_voters_count`(game int, game_day int) RETURNS int(11)
    READS SQL DATA
    COMMENT 'Old site: how many of a game day''s living players have no standing vote.'
begin
declare nonvoters integer;
select count(*) into nonvoters from Players_r p, Users u where p.game_id = game and (p.death_day is null or p.death_day >= game_day) and p.user_id = u.id and p.user_id not in (select voter from Tally t where t.game_id = p.game_id and t.unvote=0 and t.day = game_day);
return nonvoters;
end //

-- Get_tally: a game day's vote tally as text, one line per name.
--
-- Access: none (the old site called it as dbuser; no cassy_ account has EXECUTE)
-- Called by: the old site's bin/get_tally.pl, get_tally_inverted.pl and
--   collect_posts_fast.sh. The rebuild
--   builds the tally in TypeScript (server/src/votes/tally.ts) from tally_rows.
-- Parameters: gid - the game's id; nday - the day number;
--   tallytype - 'lhv' (most votes first, ties by earliest vote), 'lhlv'
--   (ties by latest vote) or 'inv' (by voter); tallysource - 'bgg' for BGG
--   markup ([-] strike), anything else for HTML (<strike>)
-- Returns: the tally text; NULL when the day has no votes
-- Errors: none
CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` FUNCTION `Get_tally`(gid int(11), nday int(3), tallytype char(5), tallysource char(4)) RETURNS text CHARSET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci
    DETERMINISTIC
    COMMENT 'Old site: a game day''s vote tally as text, in BGG markup or HTML.'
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
END //

-- 4. The triggers, as sql/werewolf_routines.sql defines them; Replacements_ai
--    as the replacements-order migration left it, on its parking table since
--    rebuild migration 21.

CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Chat_rooms_bu` BEFORE UPDATE ON `Chat_rooms` FOR EACH ROW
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
END //

CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Chat_rooms_bd` BEFORE DELETE ON `Chat_rooms` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Chat_thread_reads where room_id = old.id;
       delete x from Chat_message_edits x join Chat_messages m on m.id = x.message_id where m.room_id = old.id;
       delete x from Chat_reactions x join Chat_messages m on m.id = x.message_id where m.room_id = old.id;
       delete x from Chat_mentions x join Chat_messages m on m.id = x.message_id where m.room_id = old.id;
       delete from Chat_reads where room_id = old.id;
       delete from Chat_users where room_id = old.id;
       delete from Chat_messages where room_id = old.id order by id desc;
end;
  END IF;
END //

CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Chat_users_bi` BEFORE INSERT ON `Chat_users` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
if (new.user_id = 0) then
	set new.color = '#0000CC';
end if;
end;
  END IF;
END //

CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Chat_users_bu` BEFORE UPDATE ON `Chat_users` FOR EACH ROW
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
END //

CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Games_bu` BEFORE UPDATE ON `Games` FOR EACH ROW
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
        Update Seats set ga_lock = NULL WHERE game_id = new.id;
end if;
end;
  END IF;
END //

CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Games_bd` BEFORE DELETE ON `Games` FOR EACH ROW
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
END //

CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Moderators_ai` AFTER INSERT ON `Moderators` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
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
END //

CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Votes_bi` BEFORE INSERT ON `Votes` FOR EACH ROW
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
END //

CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Replacements_ai` AFTER INSERT ON `Rebuild21_replacements` FOR EACH ROW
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

	-- Whoever held the seat until now. (A subquery, not SELECT INTO, so an
	-- empty result can't trip the NOT FOUND handler above.)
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
END //
DELIMITER ;

-- Check: no view, routine or trigger is left running as dbuser (expect none).
SELECT 'view' AS kind, TABLE_NAME AS name FROM information_schema.VIEWS
 WHERE TABLE_SCHEMA = DATABASE() AND DEFINER LIKE 'dbuser@%'
UNION ALL
SELECT ROUTINE_TYPE, ROUTINE_NAME FROM information_schema.ROUTINES
 WHERE ROUTINE_SCHEMA = DATABASE() AND DEFINER LIKE 'dbuser@%'
UNION ALL
SELECT 'trigger', TRIGGER_NAME FROM information_schema.TRIGGERS
 WHERE TRIGGER_SCHEMA = DATABASE() AND DEFINER LIKE 'dbuser@%';
