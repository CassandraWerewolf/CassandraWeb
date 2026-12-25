-- physics_room_open: a seat gets into a physics room (its location's, or an
-- item's): its place there is made, or opened again from now.
--
-- Access: none
-- Called by: physics_seat_place, physics_item_give, physics_location_set,
--   physics_item_set (inventory: werewolf/configure_physics_functions.php
--   add_player_to_loc and on_item_change_owner, their chat part)
-- Parameters: p_game_id, p_seat_id, p_room_id; p_alias, p_color: an item's
--   room alias and color (NULL: the seat's physics alias, when the game
--   shows physics by alias); p_html: Cassandra's notice when the seat comes
--   in ("X has entered <place>"), already safe HTML
-- Returns: nothing
-- Errors: none
--
-- As the old code: a new place, or a closed place that was locked On, is
-- opened (and unlocked) with the notice; a closed place not locked On is
-- opened quietly (a Secure lock stays); an open place is left as it is.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_room_open`(
    IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_room_id int unsigned,
    IN p_alias varchar(50), IN p_color varchar(7), IN p_html mediumtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A seat gets into a physics room (its location''s, or an item''s): its place there is made, or opened again from now.'
BEGIN
  DECLARE v_place int unsigned DEFAULT NULL;
  DECLARE v_lock varchar(10);
  DECLARE v_close datetime;
  DECLARE v_person int unsigned;
  DECLARE v_alias varchar(50) DEFAULT NULL;
  DECLARE v_color varchar(7) DEFAULT NULL;
  DECLARE v_announce tinyint DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_place = NULL;

  IF p_room_id IS NOT NULL THEN
    IF NULLIF(p_alias, '') IS NOT NULL THEN
      SET v_alias = p_alias, v_color = NULLIF(p_color, '');
    ELSE
      SELECT NULLIF(s.player_alias, ''), NULLIF(s.alias_color, '') INTO v_alias, v_color
        FROM Seats s JOIN Games g ON g.id = s.game_id
       WHERE s.id = p_seat_id AND g.phys_by_alias = 'Yes'
         AND CAST(COALESCE(s.player_alias, '') AS BINARY) <> '<!-- invis -->';
      IF v_alias IS NULL THEN
        SET v_color = NULL;
      END IF;
    END IF;

    SELECT cu.id, cu.`lock`, cu.`close` INTO v_place, v_lock, v_close
      FROM Chat_users cu WHERE cu.room_id = p_room_id AND cu.seat_id = p_seat_id FOR UPDATE;
    IF v_place IS NULL THEN
      SELECT p.user_id INTO v_person FROM Players p WHERE p.seat_id = p_seat_id ORDER BY p.holder_number DESC LIMIT 1;
      INSERT INTO Chat_users (room_id, seat_id, color, alias, `open`, last_view)
      VALUES (p_room_id, p_seat_id,
              COALESCE(v_color, (SELECT b.chat_color FROM Bio b WHERE b.user_id = v_person), '#000000'),
              v_alias, NOW(), NOW());
      SET v_place = LAST_INSERT_ID(), v_announce = 1;
    ELSEIF v_close IS NOT NULL THEN
      IF v_lock = 'On' THEN
        UPDATE Chat_users SET `open` = NOW(), `close` = NULL, `lock` = 'Off' WHERE id = v_place;
        SET v_announce = 1;
      ELSE
        UPDATE Chat_users SET `open` = NOW(), `close` = NULL WHERE id = v_place;
      END IF;
      IF v_alias IS NOT NULL THEN
        UPDATE Chat_users SET alias = v_alias, color = COALESCE(v_color, color) WHERE id = v_place;
      END IF;
    ELSE
      SET v_place = NULL;
    END IF;

    IF v_place IS NOT NULL THEN
      IF v_announce THEN
        CALL physics_notice(p_game_id, p_room_id, p_html);
      END IF;
      CALL chat_setup_notify(p_game_id, p_room_id, v_place, 1);
    END IF;
  END IF;
END
