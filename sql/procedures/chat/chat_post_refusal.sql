-- chat_post_refusal: why a user may not post in a chat room, or NULL when
-- they may.
--
-- Access: none
-- Called by: chat_edit, chat_post, chat_react, chat_rooms_view,
--   live_typing_name, order_rooms and order_submit (inventory:
--   werewolf/php/chat_rules.php, chat_post_refusal)
-- Parameters: p_user_id, p_room_id
-- Returns: NULL, or one of (in this order of checks):
--   not_member        no place in the room
--   room_locked       the room is locked (a moderator, or its post limit ran out)
--   you_locked        your place is locked (a moderator, or your post limit ran out)
--   window_closed     your read window has closed
--   game_finished     the game (a sub-thread: its parent) is Finished
--   game_not_started  not In Progress yet, and you aren't its moderator
-- Errors: none
--
-- As the old rules: there is no alive check (moderators lock or close a dead
-- player's places), and a sub-thread's moderators are its own. Post limits
-- count down in chat_post; at 0 the triggers Chat_rooms_bu and Chat_users_bu
-- lock the room or the place, which shows here as room_locked or you_locked.
-- Inside chat_post the rows are already locked FOR UPDATE, so this reads
-- them as they are now.
-- chat_place_id is called once, into a variable: inside a WHERE it would run
-- for every row of Chat_users (it reads tables, so MariaDB can't treat its
-- answer as fixed), which took 8 seconds on the VM's data.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `chat_post_refusal`(p_user_id int unsigned, p_room_id int unsigned)
  RETURNS varchar(20)
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Why a user may not post in a chat room, or NULL when they may.'
BEGIN
  DECLARE v_found boolean DEFAULT FALSE;
  DECLARE v_status varchar(20);
  DECLARE v_parent_status varchar(20);
  DECLARE v_room_lock varchar(10);
  DECLARE v_user_lock varchar(10);
  DECLARE v_window_closed boolean;
  DECLARE v_is_mod boolean;
  DECLARE v_place int unsigned;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_found = FALSE;

  SET v_place = chat_place_id(p_user_id, p_room_id);
  SELECT TRUE, g.status, parent.status, r.`lock`, cu.`lock`,
         cu.close IS NOT NULL AND cu.close < NOW(),
         EXISTS (SELECT 1 FROM Moderators m WHERE m.user_id = p_user_id AND m.game_id = g.id)
    INTO v_found, v_status, v_parent_status, v_room_lock, v_user_lock, v_window_closed, v_is_mod
    FROM Chat_users cu
    JOIN Chat_rooms r ON r.id = cu.room_id
    JOIN Games g ON g.id = r.game_id
    LEFT JOIN Games parent ON parent.id = g.parent_game_id
   WHERE cu.id = v_place;

  IF NOT v_found THEN
    RETURN 'not_member';
  END IF;
  IF v_room_lock <> 'Off' THEN
    RETURN 'room_locked';
  END IF;
  IF v_user_lock <> 'Off' THEN
    RETURN 'you_locked';
  END IF;
  IF v_window_closed THEN
    RETURN 'window_closed';
  END IF;
  IF v_status = 'Sub-Thread' THEN
    SET v_status = v_parent_status;
  END IF;
  IF v_status <=> 'In Progress' THEN
    RETURN NULL;
  END IF;
  IF v_status <=> 'Finished' THEN
    RETURN 'game_finished';
  END IF;
  IF v_is_mod THEN
    RETURN NULL;
  END IF;
  RETURN 'game_not_started';
END
