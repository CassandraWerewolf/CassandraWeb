-- chat_place_id: the room place a user has now: the place of a seat they hold
-- (Chat_users.seat_id; the seat's current holder, rebuild migration 21), or
-- else their own place as a person (a moderator, or someone else the
-- moderators added). A replaced player no longer has their seat's place.
--
-- Access: none
-- Called by: chat_edit, chat_mark_all_read, chat_members, chat_post,
--   chat_post_refusal, chat_react, chat_read_window, chat_rooms_view,
--   front_markers, game_chat_rooms, live_typing_name, order_submit and
--   perm_can_read_chat_room
-- Parameters: p_user_id, p_room_id
-- Returns: Chat_users.id, or NULL (no place)
-- Errors: none
--
-- Someone who holds two seats in one game (a dead player let back in as a
-- replacement; Todd, 2026-12-24) gets the living seat's place, then the first
-- by id.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `chat_place_id`(p_user_id int unsigned, p_room_id int unsigned)
  RETURNS int unsigned
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The room place a user has now: the place of a seat they hold (Chat_users.seat_id; the seat''s current holder, rebuild migration 21), or else their own place as a person (a moderator, or someone else the moderators added). A replaced player no longer has their seat''s place.'
BEGIN
  RETURN COALESCE(
    (SELECT cu.id
       FROM Chat_users cu
       JOIN Players p ON p.seat_id = cu.seat_id AND p.user_id = p_user_id
      WHERE cu.room_id = p_room_id
        AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
      ORDER BY (SELECT s.death_phase IN ('Day','Night') FROM Seats s WHERE s.id = cu.seat_id), cu.id
      LIMIT 1),
    (SELECT cu.id FROM Chat_users cu WHERE cu.room_id = p_room_id AND cu.user_id = p_user_id));
END
