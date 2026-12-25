-- chat_members: the members of a chat room that the logged-in user is shown.
--
-- Access: player, staff, admin
-- Called by: GET /api/chat/rooms/:room (server/src/api/routes/chat.ts)
--   (inventory: werewolf/php/chat_rules.php, chat_visible_members)
-- Parameters: p_user_id, p_room_id
-- Returns: one row per member (a seat's place or a person's), by name:
--   name       the alias in this room, else the user name (for a seat: its
--              current player's)
--   color
--   mine       1 for your place (your own, or your seat's)
--   replacing  for a seat under no alias whose first player was replaced:
--              that first player's name, to show "Bob (replacing Alice)";
--              NULL otherwise (under an alias it would tell who is behind it)
-- Errors: not_allowed (no such room, or you may not read it)
--
-- As the old list: hidden members ("<!-- invis -->") are never shown, nor
-- members who left (window closed and place locked); a viewer who left
-- (window closed and place locked 'On') sees nobody. Changed on purpose:
--   - no "(online)" mark (Todd, 2026-12-23: no presence anywhere, so a
--     player can't tell who is reading a room);
--   - mine compares places, not names (the old app compared names, so two
--     members sharing a name were both "mine");
--   - members who look the same (one alias, one color) are ordered by what
--     the viewer sees, with your own first, never by user id: a stable order
--     by id would let players match up the same "Anonymous" across rooms
--     (the old list left such ties in no particular order).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_members`(IN p_user_id int unsigned, IN p_room_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The members of a chat room that the logged-in user is shown.'
BEGIN
  DECLARE v_game_id int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE v_viewer_left boolean DEFAULT FALSE;
  DECLARE v_place int unsigned;

  CALL chat_read_window(p_user_id, p_room_id, v_game_id, v_readable, v_member, v_from, v_until);
  IF NOT v_readable THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SET v_place = chat_place_id(p_user_id, p_room_id);
  SET v_viewer_left = COALESCE((SELECT v.close IS NOT NULL AND v.`lock` = 'On'
                                  FROM Chat_users v WHERE v.id = v_place), FALSE);

  SELECT COALESCE(cu.alias, u.name) AS name, cu.color, cu.id <=> v_place AS mine,
         IF(cu.alias IS NULL AND h.holder_number > 1 AND f.user_id <> h.user_id, fu.name, NULL) AS replacing
    FROM Chat_users cu
    LEFT JOIN Players h ON h.seat_id = cu.seat_id
          AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = h.seat_id AND later.holder_number > h.holder_number)
    JOIN Users u ON u.id = COALESCE(cu.user_id, h.user_id)
    LEFT JOIN Players f ON f.seat_id = cu.seat_id AND f.holder_number = 1
    LEFT JOIN Users fu ON fu.id = f.user_id
   WHERE cu.room_id = p_room_id
     AND NOT v_viewer_left
     AND NOT (CAST(COALESCE(cu.alias, u.name) AS BINARY) <=> '<!-- invis -->')
     AND NOT (cu.`lock` <> 'Off' AND cu.close IS NOT NULL)
   ORDER BY COALESCE(cu.alias, u.name), cu.color, mine DESC;
END
