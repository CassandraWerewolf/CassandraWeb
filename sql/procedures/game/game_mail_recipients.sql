-- game_mail_recipients: who a moderator's GeekMail to the game's players goes
-- to: each seat's current holder (only the living seats' when asked), and the
-- game's other moderators, by BGG name.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/geekmail/recipients and POST
--   /api/games/:id/geekmail (server/src/games/bggAsUser.ts mailRecipients;
--   inventory: werewolf/pm_players.php)
-- Parameters: p_user_id (the logged-in user), p_game_id (Games.id),
--   p_alive_only (1: only the seats still alive; 0: every seat)
-- Returns: one row per person: name (Users.name, their BGG name), ordered by
--   name; never the asker or Cassandra
-- Errors: game_not_found; game_canceled; moderators_only (the game's own
--   moderators only, not staff or admins)
--
-- Alive, as the game page: death_phase NULL, '' or 'Alive'. Players who were
-- replaced get nothing (they no longer hold the seat). A player holding two
-- seats is named once. The mail itself goes to BGG as the moderator, with
-- the BGG password they type (or saved in their browser); nothing is stored.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_mail_recipients`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_alive_only tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Who a moderator''s GeekMail to the game''s players goes to: each seat''s current holder (only the living seats'' when asked), and the game''s other moderators, by BGG name.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 1, v_status);
  SELECT DISTINCT u.name
    FROM Users u
   WHERE u.id <> p_user_id AND u.id <> 306
     AND (u.id IN (SELECT p.user_id
                     FROM Players p
                     JOIN Seats s ON s.id = p.seat_id
                    WHERE p.game_id = p_game_id
                      AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
                      AND (NOT p_alive_only OR COALESCE(s.death_phase, '') IN ('', 'Alive')))
          OR u.id IN (SELECT m.user_id FROM Moderators m WHERE m.game_id = p_game_id))
   ORDER BY u.name;
  COMMIT;
END
