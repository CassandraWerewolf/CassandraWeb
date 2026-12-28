-- chat_mod_chats: a moderator makes a room for each seat to talk with the
-- moderators ("Mod chat - <name>", or "Physics Chat - <name>" for a physics
-- game: the same room, where physics also tells the seat where it is).
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/chat/setup/mod-chats (inventory:
--   werewolf/configure_chat_functions.php submit_all, the "Make Mod to Player
--   Chat for Each Player" button; configure_chat.php submit_phys, the "Make
--   Physics Chat for Each Player" button)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_room_max (each
--   room's post limit, NULL: none); p_player_max (the player's limit, NULL:
--   none); p_color (the player's color, #rrggbb, NULL: black) or
--   p_profile_color (1: each player's profile color); p_kind ('mod' or
--   'physics': the rooms' names)
-- Returns: one row: created (how many rooms)
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   bad_chat_value
--
-- One room per seat, named after its holder now, with the seat's place (a
-- replacement inherits it) and every moderator (their profile colors); the
-- seat records it (Seats.modchat_id). Seats that already have one are
-- skipped (one mod chat per seat, of either kind), so pressing it again after adding a player makes only the missing
-- rooms (the old button made a second set, and one per holder of a seat).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_mod_chats`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_max int, IN p_player_max int,
    IN p_color varchar(20), IN p_profile_color tinyint, IN p_kind varchar(10))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator makes a room for each seat to talk with the moderators ("Mod chat - <name>", or "Physics Chat - <name>" for a physics game: the same room, where physics also tells the seat where it is).'
BEGIN
  DECLARE v_created int unsigned DEFAULT 0;
  DECLARE v_seat, v_moderator, v_room, v_place int unsigned;
  DECLARE v_name varchar(255);
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_seats CURSOR FOR
    SELECT s.id, u.name
      FROM Seats s
      JOIN Players p ON p.seat_id = s.id
           AND NOT EXISTS (SELECT 1 FROM Players q WHERE q.seat_id = p.seat_id AND q.holder_number > p.holder_number)
      JOIN Users u ON u.id = p.user_id
     WHERE s.game_id = p_game_id AND s.modchat_id IS NULL
     ORDER BY u.name, s.id;
  DECLARE c_moderators CURSOR FOR SELECT user_id FROM Moderators WHERE game_id = p_game_id ORDER BY user_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_room_max < 0 OR p_room_max > 9999 OR p_kind IS NULL OR p_kind NOT IN ('mod', 'physics') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;

  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  OPEN c_seats;
  each_seat: LOOP
    SET v_done = 0;
    FETCH c_seats INTO v_seat, v_name;
    IF v_done THEN LEAVE each_seat; END IF;
    INSERT INTO Chat_rooms (game_id, name, max_post, remaining_post, created)
    VALUES (p_game_id, LEFT(CONCAT(IF(p_kind = 'physics', 'Physics Chat - ', 'Mod chat - '), v_name), 100), p_room_max, p_room_max, NOW());
    SET v_room = LAST_INSERT_ID();
    CALL chat_setup_place_insert(p_game_id, v_room, v_seat, NULL, p_color, p_profile_color, NULL, 0, p_player_max, v_place);
    OPEN c_moderators;
    each_moderator: LOOP
      SET v_done = 0;
      FETCH c_moderators INTO v_moderator;
      IF v_done THEN LEAVE each_moderator; END IF;
      CALL chat_setup_place_insert(p_game_id, v_room, NULL, v_moderator, NULL, 1, NULL, 0, NULL, v_place);
    END LOOP;
    CLOSE c_moderators;
    SET v_done = 0;
    UPDATE Seats SET modchat_id = v_room WHERE id = v_seat;
    CALL chat_setup_notify(p_game_id, v_room, NULL, 1);
    SET v_created = v_created + 1;
  END LOOP;
  CLOSE c_seats;
  COMMIT;
  SELECT v_created AS created;
END
