-- game_phase_log: when each phase of a chat room's game began, oldest first,
-- for the Day/Night labels between chat messages.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/rooms/:room/phases (server/src/api/routes/chat.ts)
--   (inventory: werewolf/api/chat_phases.php)
-- Parameters: p_user_id, p_room_id
-- Returns: one row per phase change, oldest first:
--   phase       'day' or 'night'
--   day         the day number (1 and up)
--   started_at  when it began
-- Errors: not_allowed (no such room, or you may not read it)
--
-- As the old endpoint: from Game_day_log (the moderator's dawn and dusk
-- posts, or a phase set by hand); Night 0 is left out (the chat before the
-- first dawn gets no label); a sub-thread with no log of its own uses its
-- main game's, where the moderator posts the dawns. You may read a room's
-- phases exactly when you may read the room.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_phase_log`(IN p_user_id int unsigned, IN p_room_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'When each phase of a chat room''s game began, oldest first, for the Day/Night labels between chat messages.'
BEGIN
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_log_game int unsigned;

  CALL chat_read_window(p_user_id, p_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;

  SET v_log_game = v_game_id;
  IF NOT EXISTS (SELECT 1 FROM Game_day_log WHERE game_id = v_game_id AND `day` > 0) THEN
    SET v_log_game = COALESCE((SELECT parent_game_id FROM Games
                                WHERE id = v_game_id AND status = 'Sub-Thread'), v_game_id);
  END IF;

  SELECT phase, `day`, change_time AS started_at
    FROM Game_day_log
   WHERE game_id = v_log_game AND `day` > 0
   ORDER BY change_time, id;
END
