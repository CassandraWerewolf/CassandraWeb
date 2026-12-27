-- game_vote_name: the name a person's votes go by in a game: the alias of
-- their seat when the game votes by alias, else their user name. Cassandra's
-- tally post on BGG always used it; the web tally and vote log do too since
-- the rebuild (Todd, 2026-12-24, 5.3 decision a: the old pages showed real
-- names, which told everyone who each private alias was).
--
-- Access: none
-- Called by: game_non_voters, game_votes, tally_game and tally_rows
--   (inventory: function Get_name)
-- Parameters: p_game_id, p_user_id
-- Returns: the alias or the name; NULL for an unknown user
-- Errors: none
--
-- The seat: one they hold now, the living one first, else one they held (a
-- replaced player's old votes keep the seat's alias). A blank alias falls
-- back to the name (the old Get_name showed a blank).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `game_vote_name`(p_game_id int unsigned, p_user_id int unsigned)
  RETURNS varchar(100)
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The name a person''s votes go by in a game: the alias of their seat when the game votes by alias, else their user name. Cassandra''s tally post on BGG always used it; the web tally and vote log do too since the rebuild (Todd, 2026-12-24, 5.3 decision a: the old pages showed real names, which told everyone who each private alias was).'
BEGIN
  DECLARE v_alias varchar(100) DEFAULT NULL;
  DECLARE v_name varchar(100) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_alias = NULL;
  IF (SELECT g.vote_by_alias FROM Games g WHERE g.id = p_game_id) = 'Yes' THEN
    SELECT NULLIF(TRIM(s.player_alias), '') INTO v_alias
      FROM Players p
      JOIN Seats s ON s.id = p.seat_id
     WHERE p.game_id = p_game_id AND p.user_id = p_user_id
     ORDER BY EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number),
              COALESCE(s.death_phase IN ('Day', 'Night'), 0), s.id
     LIMIT 1;
  END IF;
  IF v_alias IS NOT NULL THEN
    RETURN v_alias;
  END IF;
  SELECT u.name INTO v_name FROM Users u WHERE u.id = p_user_id;
  RETURN v_name;
END
