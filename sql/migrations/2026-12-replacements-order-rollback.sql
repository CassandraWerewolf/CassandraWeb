-- Undo 2026-12-replacements-order.sql: put back the Replacements table,
-- the Players_all and Players_r views and the Replacements_ai trigger as
-- they were before it (taken from the live database, 2026-12-09).
--
-- Run as root. Only the order (id) and times (replaced_at) are lost.
-- The old key allows one row per (seat, player), so if anyone has since
-- returned to a seat they left, step 1 stops the script; remove or merge
-- those rows first.

SET NAMES utf8mb3 COLLATE utf8mb3_general_ci;
SET SESSION sql_mode = '';

-- 1. Stop here if the old key can't be restored.
DELIMITER $$
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM Replacements GROUP BY user_id, game_id, replace_id HAVING COUNT(*) > 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Some seats list the same player twice; the old primary key cannot be restored.';
  END IF;
END
$$
DELIMITER ;

-- 2. The table.
-- (Dropping id also drops the primary key built on it.)
ALTER TABLE Replacements
  DROP KEY replace_seat_idx,
  DROP COLUMN id,
  DROP COLUMN replaced_at,
  ADD PRIMARY KEY (user_id, game_id, replace_id);

-- 3. The views.
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_all` AS
select `p`.`game_id` AS `game_id`,`p`.`user_id` AS `user_id`,'player' AS `type`,`p`.`user_id` AS `original_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from `Players` `p` where !exists(select NULL AS `NULL` from `Replacements` where `Replacements`.`game_id` = `p`.`game_id` and `Replacements`.`user_id` = `p`.`user_id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `user_id`,'replacement' AS `type`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p`) where `r`.`game_id` = `p`.`game_id` and `p`.`user_id` = `r`.`user_id` union select `r`.`game_id` AS `game_id`,`r`.`user_id` AS `user_id`,'replaced' AS `type`,`r`.`user_id` AS `original_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p`) where `r`.`game_id` = `p`.`game_id` and `p`.`user_id` = `r`.`user_id` order by `game_id`,`user_id`;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_r` AS
(select `p`.`game_id` AS `game_id`,`p`.`user_id` AS `user_id`,`p`.`death_phase` AS `death_phase`,`p`.`death_day` AS `death_day`,`p`.`player_alias` AS `player_alias` from `Players` `p` where !exists(select NULL AS `NULL` from `Replacements` `r` where `r`.`game_id` = `p`.`game_id` and `p`.`user_id` = `r`.`user_id` limit 1)) union (select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,`p`.`death_phase` AS `death_phase`,`p`.`death_day` AS `death_day`,`p`.`player_alias` AS `player_alias` from (`Replacements` `r` join `Players` `p`) where `p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`) order by `game_id`,`user_id`;

-- 4. The trigger.
DROP TRIGGER IF EXISTS Replacements_ai;
DELIMITER $$
CREATE DEFINER=`dbuser`@`%` TRIGGER Replacements_ai
AFTER INSERT ON Replacements
FOR EACH ROW
Begin	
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
	DECLARE cur_1 CURSOR FOR SELECT u.room_id,u.alias,u.secret,u.last_view,u.color,u.lock,u.max_post,u.remaining_post,u.open,u.close from Chat_users u, Chat_rooms r where r.game_id = new.game_id and u.room_id = r.id and u.user_id = new.user_id AND r.id NOT IN (SELECT cr.id FROM Chat_rooms cr, Chat_users cu WHERE cr.game_id = new.game_id AND cu.room_id = cr.id AND cu.user_id = new.replace_id);
	DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
	UPDATE Tally SET votee = new.replace_id WHERE game_id=new.game_id AND votee = new.user_id;
	UPDATE Tally SET voter = new.replace_id WHERE game_id=new.game_id AND voter = new.user_id;
	UPDATE Votes SET votee = new.replace_id WHERE game_id=new.game_id AND votee = new.user_id;
	UPDATE Votes SET voter = new.replace_id WHERE game_id=new.game_id AND voter = new.user_id;
	open cur_1;
	my_loop: LOOP
		FETCH cur_1 INTO l_room_id,l_alias,l_secret,l_last_view,l_color,l_lock,l_max_post,l_remaining_post,l_open,l_close;
		IF done THEN
			CLOSE cur_1;
			LEAVE my_loop;
		END IF;
		IF l_secret = 'on' THEN
			UPDATE Chat_users u SET u.user_id = new.replace_id WHERE u.room_id= l_room_id and u.user_id = new.user_id;
			UPDATE Chat_messages m SET m.user_id = new.replace_id WHERE m.room_id = l_room_id and m.user_id = new.user_id;
		ELSE
			INSERT INTO Chat_users(user_id,room_id, alias, secret,last_view,color,`lock`,max_post,remaining_post,open,close) VALUES(new.replace_id,l_room_id,l_alias,l_secret,l_last_view,l_color,l_lock,l_max_post,l_remaining_post,l_open,l_close);
		END IF;
	END LOOP;	
END
$$
DELIMITER ;
