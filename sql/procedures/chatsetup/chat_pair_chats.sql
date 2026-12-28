-- chat_pair_chats: a moderator makes a room for every two seats of the game
-- ("Player chat - A, B").
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/chat/setup/pair-chats (inventory:
--   werewolf/configure_chat_functions.php submit_comb, the "Make Chat Rooms
--   for All Pairs of Players" button)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_room_max (each
--   room's post limit, NULL: none); p_player_max (each player's limit, NULL:
--   none); p_color (the players' color, #rrggbb, NULL: black) or
--   p_profile_color (1: each player's profile color)
-- Returns: one row: created (how many rooms)
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   bad_chat_value
--
-- Each room has the two seats' places and every moderator; names in order of
-- the holders' names, as before. A pair that already has a room with exactly
-- those two seats is skipped (pressing it again after adding a player makes
-- only the new pairs). The old button gave every player the first two
-- players' colors and limits (a bug); these settings apply to everyone.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_pair_chats`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_max int, IN p_player_max int,
    IN p_color varchar(20), IN p_profile_color tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator makes a room for every two seats of the game ("Player chat - A, B").'
BEGIN
  DECLARE v_created int unsigned DEFAULT 0;
  DECLARE v_seat1, v_seat2, v_moderator, v_room, v_place int unsigned;
  DECLARE v_name1, v_name2 varchar(255);
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_pairs CURSOR FOR
    WITH holders AS (
      SELECT s.id AS seat_id, u.name
        FROM Seats s
        JOIN Players p ON p.seat_id = s.id
             AND NOT EXISTS (SELECT 1 FROM Players q WHERE q.seat_id = p.seat_id AND q.holder_number > p.holder_number)
        JOIN Users u ON u.id = p.user_id
       WHERE s.game_id = p_game_id
    )
    SELECT a.seat_id, a.name, b.seat_id, b.name
      FROM holders a
      JOIN holders b ON (a.name, a.seat_id) < (b.name, b.seat_id)
     WHERE NOT EXISTS (
             SELECT 1 FROM Chat_rooms r
              WHERE r.game_id = p_game_id
                AND EXISTS (SELECT 1 FROM Chat_users x WHERE x.room_id = r.id AND x.seat_id = a.seat_id)
                AND EXISTS (SELECT 1 FROM Chat_users x WHERE x.room_id = r.id AND x.seat_id = b.seat_id)
                AND NOT EXISTS (SELECT 1 FROM Chat_users x
                                 WHERE x.room_id = r.id AND x.seat_id IS NOT NULL AND x.seat_id NOT IN (a.seat_id, b.seat_id)))
     ORDER BY a.name, a.seat_id, b.name, b.seat_id;
  DECLARE c_moderators CURSOR FOR SELECT user_id FROM Moderators WHERE game_id = p_game_id ORDER BY user_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_room_max < 0 OR p_room_max > 9999 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;

  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  OPEN c_pairs;
  each_pair: LOOP
    SET v_done = 0;
    FETCH c_pairs INTO v_seat1, v_name1, v_seat2, v_name2;
    IF v_done THEN LEAVE each_pair; END IF;
    INSERT INTO Chat_rooms (game_id, name, max_post, remaining_post, created)
    VALUES (p_game_id, LEFT(CONCAT('Player chat - ', v_name1, ', ', v_name2), 100), p_room_max, p_room_max, NOW());
    SET v_room = LAST_INSERT_ID();
    CALL chat_setup_place_insert(p_game_id, v_room, v_seat1, NULL, p_color, p_profile_color, NULL, 0, p_player_max, v_place);
    CALL chat_setup_place_insert(p_game_id, v_room, v_seat2, NULL, p_color, p_profile_color, NULL, 0, p_player_max, v_place);
    OPEN c_moderators;
    each_moderator: LOOP
      SET v_done = 0;
      FETCH c_moderators INTO v_moderator;
      IF v_done THEN LEAVE each_moderator; END IF;
      CALL chat_setup_place_insert(p_game_id, v_room, NULL, v_moderator, NULL, 1, NULL, 0, NULL, v_place);
    END LOOP;
    CLOSE c_moderators;
    SET v_done = 0;
    CALL chat_setup_notify(p_game_id, v_room, NULL, 1);
    SET v_created = v_created + 1;
  END LOOP;
  CLOSE c_pairs;
  COMMIT;
  SELECT v_created AS created;
END
