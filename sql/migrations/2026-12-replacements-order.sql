-- Issue #12, part 2: give Replacements an order and a time, so the database
-- knows who holds each seat after any number of replacements.
--
-- A seat is a Players row, named by its original player (Players.user_id).
-- Each Replacements row hands the seat to someone new (replace_id). The row
-- with the highest id is whoever holds the seat now.
--
-- Run once, after a backup, as root (it creates views and a trigger owned
-- by `dbuser`@`%`, as they are now). Safe for the site's code from before
-- this change: that code never names the new columns.
-- To undo: 2026-12-replacements-order-rollback.sql

-- The views and trigger keep the settings they were created with.
SET NAMES utf8mb3 COLLATE utf8mb3_general_ci;
SET SESSION sql_mode = '';

-- 1. Number the existing rows in the best order the data has: game, seat,
--    game day, then phase (Day before Night). Rows from the same phase have
--    no recorded order; replace_id just keeps the numbering stable.
ALTER TABLE Replacements ADD COLUMN id INT UNSIGNED NULL FIRST;

UPDATE Replacements r
  JOIN (SELECT user_id, game_id, replace_id,
               ROW_NUMBER() OVER (ORDER BY game_id, user_id, number, period, replace_id) AS seq
          FROM Replacements) o
    ON o.user_id = r.user_id AND o.game_id = r.game_id AND o.replace_id = r.replace_id
   SET r.id = o.seq;

-- 2. id becomes the key. Dropping the old key (user_id, game_id, replace_id)
--    lets a player return to a seat they left.
ALTER TABLE Replacements
  DROP PRIMARY KEY,
  MODIFY id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ADD PRIMARY KEY (id),
  ADD KEY replace_seat_idx (game_id, user_id);

-- 3. When the seat changed hands. Added without a default first so existing
--    rows stay NULL (their time is unknown); new rows get the current time.
ALTER TABLE Replacements ADD COLUMN replaced_at DATETIME(6) NULL DEFAULT NULL AFTER number;
ALTER TABLE Replacements MODIFY replaced_at DATETIME(6) NULL DEFAULT CURRENT_TIMESTAMP(6);

-- 4. Players_all: everyone who has held a seat. Only a seat's latest
--    replacement is 'replacement'; earlier ones become 'replaced', like the
--    original player, so they keep their history but leave the game.
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_all` AS
select p.game_id AS game_id, p.user_id AS user_id, 'player' AS `type`, p.user_id AS original_id, p.player_alias AS player_alias, p.alias_color AS alias_color
  from Players p
 where not exists (select 1 from Replacements r where r.game_id = p.game_id and r.user_id = p.user_id)
union
select r.game_id, r.replace_id, 'replacement', r.user_id, p.player_alias, p.alias_color
  from Replacements r join Players p on p.game_id = r.game_id and p.user_id = r.user_id
 where not exists (select 1 from Replacements later where later.game_id = r.game_id and later.user_id = r.user_id and later.id > r.id)
union
select r.game_id, r.replace_id, 'replaced', r.user_id, p.player_alias, p.alias_color
  from Replacements r join Players p on p.game_id = r.game_id and p.user_id = r.user_id
 where exists (select 1 from Replacements later where later.game_id = r.game_id and later.user_id = r.user_id and later.id > r.id)
union
select r.game_id, r.user_id, 'replaced', r.user_id, p.player_alias, p.alias_color
  from Replacements r join Players p on p.game_id = r.game_id and p.user_id = r.user_id
order by game_id, user_id;

-- 5. Players_r: whoever holds each seat now (used by the tally and by
--    Cassy's vote scanner).
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_r` AS
(select p.game_id AS game_id, p.user_id AS user_id, p.death_phase AS death_phase, p.death_day AS death_day, p.player_alias AS player_alias
   from Players p
  where not exists (select 1 from Replacements r where r.game_id = p.game_id and r.user_id = p.user_id))
union
(select r.game_id, r.replace_id, p.death_phase, p.death_day, p.player_alias
   from Replacements r join Players p on p.game_id = r.game_id and p.user_id = r.user_id
  where not exists (select 1 from Replacements later where later.game_id = r.game_id and later.user_id = r.user_id and later.id > r.id))
order by game_id, user_id;

-- 6. Replacements_ai: hand the seat's votes, tally entries and chat rooms
--    from whoever held it until now (the previous replacement, or the
--    original player for the first one) to the new player.
DROP TRIGGER IF EXISTS Replacements_ai;
DELIMITER $$
CREATE DEFINER=`dbuser`@`%` TRIGGER Replacements_ai
AFTER INSERT ON Replacements
FOR EACH ROW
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
END
$$
DELIMITER ;
