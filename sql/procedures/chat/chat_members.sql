-- chat_members: the members of a chat room that the logged-in user is shown.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/rooms/:id/members, and the room list (phase 5)
--   (inventory: werewolf/php/chat_rules.php, chat_visible_members)
-- Parameters: p_user_id, p_room_id
-- Returns: one row per member, by name: name (the alias in this room, else
--   the user name), color, mine (1 for you)
-- Errors: not_allowed (no such room, or you may not read it)
--
-- As the old list: hidden members ("<!-- invis -->") are never shown, nor
-- members who left (window closed and place locked); a viewer who left
-- (window closed and place locked 'On') sees nobody. Changed on purpose:
--   - no "(online)" mark (Todd, 2026-12-23: no presence anywhere, so a
--     player can't tell who is reading a room);
--   - mine compares user ids, not names (the old app compared names, so two
--     members sharing a name were both "mine");
--   - members who look the same (one alias, one colour) are ordered by what
--     the viewer sees, with your own first, never by user id: a stable order
--     by id would let players match up the same "Anonymous" across rooms
--     (the old list left such ties in no particular order).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_members`(IN p_user_id int unsigned, IN p_room_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_viewer_left boolean DEFAULT FALSE;

  CALL chat_read_window(p_user_id, p_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SET v_viewer_left = COALESCE((SELECT v.close IS NOT NULL AND v.`lock` = 'On'
                                  FROM Chat_users v WHERE v.room_id = p_room_id AND v.user_id = p_user_id), FALSE);

  SELECT COALESCE(cu.alias, u.name) AS name, cu.color, cu.user_id = p_user_id AS mine
    FROM Chat_users cu
    JOIN Users u ON u.id = cu.user_id
   WHERE cu.room_id = p_room_id
     AND NOT v_viewer_left
     AND NOT (CAST(COALESCE(cu.alias, u.name) AS BINARY) <=> '<!-- invis -->')
     AND NOT (cu.`lock` <> 'Off' AND cu.close IS NOT NULL)
   ORDER BY COALESCE(cu.alias, u.name), cu.color, mine DESC;
END
