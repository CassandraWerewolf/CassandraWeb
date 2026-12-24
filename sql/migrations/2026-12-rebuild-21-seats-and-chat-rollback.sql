-- Rollback of rebuild migration 21: seats and the new chat go; Players,
-- Replacements and Chat_users come back exactly as they were. Run as root,
-- with the site stopped, right after migration 21 (anything written since is
-- lost: new replacements, new chat places, read pointers, threads, reactions,
-- mentions, edits, hides and client ids). Every message stays, with its text
-- as last edited; threads become plain messages in the main flow.
--
-- Uses the two tables migration 21 kept: Rebuild21_replacements (the old
-- Replacements, renamed back) and Rebuild21_chat_users (Chat_users' rows).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
SET SESSION foreign_key_checks = 1;

-- 1. The new chat tables.
DROP TABLE IF EXISTS `Chat_mentions`, `Chat_reactions`, `Chat_message_edits`, `Chat_thread_reads`, `Chat_reads`;

-- 2. Chat_messages: the new keys, then the new columns.
ALTER TABLE Chat_messages
  DROP FOREIGN KEY IF EXISTS `fk_Chat_messages_seat_id`,
  DROP FOREIGN KEY IF EXISTS `fk_Chat_messages_thread`,
  DROP FOREIGN KEY IF EXISTS `fk_Chat_messages_reply_to`,
  DROP FOREIGN KEY IF EXISTS `fk_Chat_messages_hidden_by`;
ALTER TABLE Chat_messages
  DROP CONSTRAINT IF EXISTS `chk_Chat_messages_hidden`,
  DROP INDEX IF EXISTS `Chat_messages_client_id`,
  DROP INDEX IF EXISTS `Chat_messages_id_room_root`,
  DROP INDEX IF EXISTS `Chat_messages_flow`,
  DROP INDEX IF EXISTS `fk_Chat_messages_seat_id`,
  DROP INDEX IF EXISTS `fk_Chat_messages_thread`,
  DROP INDEX IF EXISTS `fk_Chat_messages_reply_to`,
  DROP INDEX IF EXISTS `fk_Chat_messages_hidden_by`,
  DROP COLUMN IF EXISTS `is_reply`,
  DROP COLUMN IF EXISTS `is_root`,
  DROP COLUMN IF EXISTS `hidden_at`,
  DROP COLUMN IF EXISTS `hidden_by`,
  DROP COLUMN IF EXISTS `edited_at`,
  DROP COLUMN IF EXISTS `thread_root_id`,
  DROP COLUMN IF EXISTS `reply_to_id`,
  DROP COLUMN IF EXISTS `kind`,
  DROP COLUMN IF EXISTS `client_id`,
  DROP COLUMN IF EXISTS `seat_id`;

-- 3. Chat_users: back to one place per person, with its rows as they were.
DELETE FROM Chat_users;
ALTER TABLE Chat_users
  DROP CONSTRAINT `chk_Chat_users_place`,
  DROP FOREIGN KEY `fk_Chat_users_seat_id`;
ALTER TABLE Chat_users
  DROP INDEX `Chat_users_room_seat`,
  DROP INDEX `Chat_users_room_user`,
  DROP INDEX `fk_Chat_users_seat_id`,
  DROP COLUMN `seat_id`,
  DROP PRIMARY KEY,
  DROP COLUMN `id`,
  MODIFY `user_id` int(3) unsigned NOT NULL,
  ADD PRIMARY KEY (`user_id`,`room_id`),
  DROP INDEX `fk_Chat_users_user_id`,
  COMMENT = '';
INSERT INTO Chat_users SELECT * FROM Rebuild21_chat_users;
DROP TABLE Rebuild21_chat_users;

-- 4. Seats back to Players (who held each seat first), and Replacements back.
ALTER TABLE `Seats` ADD COLUMN `user_id` int(3) unsigned NOT NULL DEFAULT '0' FIRST;
UPDATE `Seats` s
  JOIN `Players` p ON p.seat_id = s.id AND p.holder_number = 1
   SET s.user_id = p.user_id, s.update_time = s.update_time;
DROP TABLE `Players`;
ALTER TABLE `Seats`
  DROP FOREIGN KEY `fk_Seats_automod_promoted_id`,
  DROP FOREIGN KEY `fk_Seats_automod_role_id`,
  DROP FOREIGN KEY `fk_Seats_game_id`,
  DROP FOREIGN KEY `fk_Seats_loc_id`,
  DROP FOREIGN KEY `fk_Seats_modchat_id`,
  DROP FOREIGN KEY `fk_Seats_role_id`;
ALTER TABLE `Seats`
  DROP INDEX `Seats_id_game`,
  DROP PRIMARY KEY,
  DROP COLUMN `id`,
  ADD PRIMARY KEY (`user_id`,`game_id`),
  RENAME INDEX `fk_Seats_automod_promoted_id` TO `fk_Players_automod_promoted_id`,
  RENAME INDEX `fk_Seats_automod_role_id` TO `fk_Players_automod_role_id`,
  RENAME INDEX `fk_Seats_modchat_id` TO `fk_Players_modchat_id`,
  RENAME INDEX `fk_Seats_role_id` TO `fk_Players_role_id`,
  COMMENT = '';
RENAME TABLE `Seats` TO `Players`;
ALTER TABLE `Players`
  ADD CONSTRAINT `fk_Players_automod_promoted_id` FOREIGN KEY (`automod_promoted_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_automod_role_id` FOREIGN KEY (`automod_role_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_loc_id` FOREIGN KEY (`loc_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_modchat_id` FOREIGN KEY (`modchat_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
RENAME TABLE `Rebuild21_replacements` TO `Replacements`;
ALTER TABLE `Replacements` COMMENT = '';

-- 5. The views and triggers as they were.
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_all` AS select `p`.`game_id` AS `game_id`,`p`.`user_id` AS `user_id`,'player' AS `type`,`p`.`user_id` AS `original_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from `Players` `p` where !exists(select 1 from `Replacements` `r` where `r`.`game_id` = `p`.`game_id` and `r`.`user_id` = `p`.`user_id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,'replacement' AS `replacement`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) where !exists(select 1 from `Replacements` `later` where `later`.`game_id` = `r`.`game_id` and `later`.`user_id` = `r`.`user_id` and `later`.`id` > `r`.`id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,'replaced' AS `replaced`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) where exists(select 1 from `Replacements` `later` where `later`.`game_id` = `r`.`game_id` and `later`.`user_id` = `r`.`user_id` and `later`.`id` > `r`.`id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`user_id` AS `user_id`,'replaced' AS `replaced`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) order by `game_id`,`user_id`;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_r` AS (select `p`.`game_id` AS `game_id`,`p`.`user_id` AS `user_id`,`p`.`death_phase` AS `death_phase`,`p`.`death_day` AS `death_day`,`p`.`player_alias` AS `player_alias` from `Players` `p` where !exists(select 1 from `Replacements` `r` where `r`.`game_id` = `p`.`game_id` and `r`.`user_id` = `p`.`user_id` limit 1)) union (select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,`p`.`death_phase` AS `death_phase`,`p`.`death_day` AS `death_day`,`p`.`player_alias` AS `player_alias` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) where !exists(select 1 from `Replacements` `later` where `later`.`game_id` = `r`.`game_id` and `later`.`user_id` = `r`.`user_id` and `later`.`id` > `r`.`id` limit 1)) order by `game_id`,`user_id`;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_result` AS select `g`.`id` AS `game_id`,`pa`.`user_id` AS `user_id`,`pa`.`original_id` AS `original_id`,case when `p`.`result_override` is not null then `p`.`result_override` when `g`.`winner` = '' or `p`.`side` = '' or `p`.`side` is null then 'Unknown' when `g`.`winner` = 'Other' then 'Other' when `g`.`winner` = `p`.`side` then 'Won' else 'Lost' end AS `result` from (((`Games` `g` join `Players_all` `pa` on(`pa`.`game_id` = `g`.`id`)) join `Players` `p` on(`p`.`game_id` = `pa`.`game_id` and `p`.`user_id` = `pa`.`original_id`)) join `Users` `u` on(`u`.`id` = `pa`.`user_id`)) where `g`.`number` is not null and `g`.`number` <> 0 order by `g`.`id`,`pa`.`user_id`;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_all` AS select `Players`.`game_id` AS `game_id`,`Players`.`user_id` AS `user_id`,'player' AS `type` from `Players` union select `Moderators`.`game_id` AS `game_id`,`Moderators`.`user_id` AS `user_id`,'moderator' AS `type` from `Moderators` union select `Replacements`.`game_id` AS `game_id`,`Replacements`.`replace_id` AS `user_id`,'replacement' AS `type` from `Replacements` order by `game_id`,`user_id`;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_result_side_count` AS (select `Players_result`.`user_id` AS `user_id`,`Players_result`.`result` AS `result`,`Players`.`side` AS `side`,count(0) AS `count` from (`Players_result` join `Players`) where `Players_result`.`original_id` = `Players`.`user_id` and `Players_result`.`game_id` = `Players`.`game_id` and `Players_result`.`result` <> 'Unknown' group by `Players_result`.`result`,`Players`.`side`,`Players_result`.`user_id`) union (select `Players_result`.`user_id` AS `user_id`,'Total' AS `result`,`Players`.`side` AS `side`,count(0) AS `count( * )` from (`Players_result` join `Players`) where `Players_result`.`original_id` = `Players`.`user_id` and `Players_result`.`game_id` = `Players`.`game_id` and `Players_result`.`result` <> 'Unknown' and (`Players_result`.`result` = 'Won' or `Players_result`.`result` = 'Lost') group by `Players`.`side`,`Players_result`.`user_id`) order by `user_id`,`side`,`result` = 'Unknown',`result` = 'Other',`result` = 'Lost',`result` = 'Won';

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_series_result` AS select `g`.`series_id` AS `series_id`,`p`.`user_id` AS `user_id`,`po`.`side` AS `side`,`g`.`winner` AS `winner` from ((`Players_all` `p` join `Players` `po`) join `Games` `g`) where `g`.`series_id` is not null and `g`.`status` = 'Finished' and `p`.`game_id` = `g`.`id` and `po`.`user_id` = `p`.`original_id` and `po`.`game_id` = `p`.`game_id`;

DELIMITER //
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
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_bd` BEFORE DELETE ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Moderators where game_id = old.id;
       delete from Players where game_id = old.id;
       delete from Replacements where game_id = old.id;
       update Post_collect_slots set game_id = NULL, last_dumped = NULL where game_id = old.id;
       delete from Votes where game_id = old.id;
       delete from Tally where game_id = old.id;
       delete from Posts where game_id = old.id;
       delete from Chat_rooms where game_id = old.id;
end;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_rooms_bd` BEFORE DELETE ON `Chat_rooms` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Chat_users where room_id = old.id;
       delete from Chat_messages where room_id = old.id;
end;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Players_ad` AFTER DELETE ON `Players` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
Begin	
	DELETE from Replacements WHERE game_id = old.game_id AND user_id = old.user_id;
end;
  END IF;
END
//
DELIMITER ;

SELECT (SELECT COUNT(*) FROM Players) AS players, (SELECT COUNT(*) FROM Replacements) AS replacements,
       (SELECT COUNT(*) FROM Chat_users) AS `chat places`, (SELECT COUNT(*) FROM Chat_messages) AS `chat messages`;
