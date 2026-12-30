-- seat_delete_rows: removes a seat that never took part in the game, with its
-- holders and its chat places.
--
-- Access: none
-- Called by: am_step_apply, game_seat_remove, physics_subgame_leave,
--   seat_remove_deleted and signup_leave, inside their transactions (inventory: werewolf/sign_me_up.php
--   remove, werewolf/edit_game.php d_player: "delete from Players where
--   user_id=? and game_id=?")
-- Parameters: p_seat_id
-- Returns: nothing
-- Errors: seat_has_history (the seat has chat lines, reactions, mentions or
--   game orders: a seat that took part can't vanish; replace its player)
--
-- Chat places can exist before a game starts (a moderator set rooms up
-- during sign-up); they go with the seat, and so do the aliases kept from
-- removed ones (Chat_former_places). An outbox row about the seat keeps
-- its player (user_id) and loses the seat. Physics items it held lose
-- their holder. Players' private notes on it go (rebuild migration 38). Posts and votes belong to people, not seats, and stay.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `seat_delete_rows`(IN p_seat_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Removes a seat that never took part in the game, with its holders and its chat places.'
BEGIN
  IF EXISTS (SELECT 1 FROM Chat_messages WHERE seat_id = p_seat_id)
     OR EXISTS (SELECT 1 FROM Chat_reactions WHERE seat_id = p_seat_id)
     OR EXISTS (SELECT 1 FROM Chat_mentions WHERE seat_id = p_seat_id)
     OR EXISTS (SELECT 1 FROM Game_orders WHERE seat_id = p_seat_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_has_history';
  END IF;
  DELETE FROM Chat_users WHERE seat_id = p_seat_id;
  DELETE FROM Chat_former_places WHERE seat_id = p_seat_id;
  DELETE FROM Player_notes WHERE seat_id = p_seat_id;
  UPDATE Items SET seat_id = NULL WHERE seat_id = p_seat_id;
  UPDATE Bgg_actions SET seat_id = NULL WHERE seat_id = p_seat_id;
  DELETE m FROM Seat_vote_moves m JOIN Players p ON p.id = m.holder_id WHERE p.seat_id = p_seat_id;
  DELETE FROM Players WHERE seat_id = p_seat_id;
  DELETE FROM Seats WHERE id = p_seat_id;
END
