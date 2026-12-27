-- votes_scan_apply: save one vote scan: its changes to the game, and how far
-- it read, in one transaction.
--
-- Access: jobs
-- Called by: the jobs service's vote scan (server/src/jobs/votes.ts)
--   (inventory: bin/insert_votes_db.pl)
-- Parameters:
--   p_game_id
--   p_from    the game's votes_scanned_to when the scan read it (NULL: none yet)
--   p_to      the last post the scan read (p_from when it read none)
--   p_day, p_phase   the game's day and phase when the scan read them
--   p_writes  a JSON array of changes, applied in order (src/votes/apply.ts):
--     {"kind":"reset_moves"}                      every seat's physics moves to 0
--     {"kind":"game_set","phase","day","updated_tally"}
--     {"kind":"day_log","phase","day","article_id"}   when the phase began (first one kept)
--     {"kind":"night_targets","votee"}            orders aimed at "today's day kill
--                                                 victim" now aim at votee
--     {"kind":"death","votee","death_phase","death_day"[,"seat"]}
--     {"kind":"vote","article_id","day","voter","votee","type","misc","valid","edited"}
--     {"kind":"close","day","voter"}   voter took a seat while holding another
--                                      (new games; Todd, 2026-12-24)
-- Returns: one row: phase, day, updated_tally, votes_scanned_to (after the save)
-- Errors: game_not_found; scan_conflict (the game moved on since the scan read
--   it: another scan saved, or its phase or day changed; scan again);
--   bad_range (p_to before p_from); bad_write (a change of an unknown kind)
--
-- A death, as the Perl did it: the seat the person holds (the one they hold
-- now and still alive, if more than one) gets the death phase and day and
-- leaves its location; its replacement request, if any, ends (a dead seat
-- needs no replacement; the old site left it standing). In new games the scan names the seat (the one the
-- named player held when the kill was posted; if the person holds no such
-- seat in this game, the rule above applies). If it was somewhere, the seat's
-- items are left there (rebuild migration 36; the Perl left its first holder's),
-- with a corpse (template 1, as before). Someone who
-- holds no seat in the game: nothing happens.
--
-- A vote goes into Votes; the old trigger Votes_bi keeps Tally and
-- updated_tally as before. A close does what seat_handover does for a player
-- who steps into a second seat by day: the voter's own open vote of that day
-- (unvote = 0, nightfall = 0, from a post of theirs, so not one the seat's
-- earlier holders cast) gets unvote = 1 with no unvote_article. It repeats
-- the hand-over when a scan reads the posts around it again; where the
-- hand-over already closed it, nothing is left to close. A save that changed anything adds a live 'game'
-- event.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `votes_scan_apply`(
    IN p_game_id int unsigned, IN p_from int, IN p_to int, IN p_day int, IN p_phase varchar(5), IN p_writes longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Save one vote scan: its changes to the game, and how far it read, in one transaction.'
BEGIN
  DECLARE v_found boolean DEFAULT FALSE;
  DECLARE v_scanned int;
  DECLARE v_day int;
  DECLARE v_phase varchar(5);
  DECLARE v_count int unsigned DEFAULT 0;
  DECLARE v_done boolean DEFAULT FALSE;
  DECLARE w_kind varchar(20);
  DECLARE w_phase varchar(5);
  DECLARE w_day int;
  DECLARE w_tally tinyint;
  DECLARE w_article int;
  DECLARE w_votee int unsigned;
  DECLARE w_voter int unsigned;
  DECLARE w_death_phase varchar(5);
  DECLARE w_death_day int;
  DECLARE w_type varchar(20);
  DECLARE w_misc mediumtext;
  DECLARE w_valid tinyint;
  DECLARE w_edited tinyint;
  DECLARE w_seat int unsigned;
  DECLARE v_seat int unsigned;
  DECLARE v_loc int unsigned;
  DECLARE v_name varchar(50);
  DECLARE cur CURSOR FOR
    SELECT j.kind, j.phase, j.day, j.updated_tally, j.article_id, j.votee, j.voter, j.death_phase, j.death_day,
           j.type, j.misc, j.valid, j.edited, j.seat
      FROM JSON_TABLE(p_writes, '$[*]' COLUMNS (
             n FOR ORDINALITY,
             kind varchar(20) PATH '$.kind',
             phase varchar(5) PATH '$.phase',
             day int PATH '$.day',
             updated_tally tinyint PATH '$.updated_tally',
             article_id int PATH '$.article_id',
             votee int unsigned PATH '$.votee',
             voter int unsigned PATH '$.voter',
             death_phase varchar(5) PATH '$.death_phase',
             death_day int PATH '$.death_day',
             type varchar(20) PATH '$.type',
             misc mediumtext PATH '$.misc',
             valid tinyint PATH '$.valid',
             edited tinyint PATH '$.edited',
             seat int unsigned PATH '$.seat')) j
     ORDER BY j.n;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = TRUE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT TRUE, votes_scanned_to, day, phase INTO v_found, v_scanned, v_day, v_phase
    FROM Games WHERE id = p_game_id FOR UPDATE;
  IF NOT v_found THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF NOT (v_scanned <=> p_from) OR NOT (v_day <=> p_day) OR NOT (v_phase <=> p_phase) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'scan_conflict';
  END IF;
  IF p_to IS NULL OR p_to < COALESCE(p_from, p_to) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_range';
  END IF;

  OPEN cur;
  writes: LOOP
    SET v_done = FALSE;
    FETCH cur INTO w_kind, w_phase, w_day, w_tally, w_article, w_votee, w_voter, w_death_phase, w_death_day,
                   w_type, w_misc, w_valid, w_edited, w_seat;
    IF v_done THEN
      LEAVE writes;
    END IF;
    SET v_count = v_count + 1;

    IF w_kind = 'reset_moves' THEN
      UPDATE Seats SET phys_moves = 0 WHERE game_id = p_game_id;

    ELSEIF w_kind = 'game_set' THEN
      UPDATE Games SET phase = w_phase, day = w_day, updated_tally = w_tally WHERE id = p_game_id;

    ELSEIF w_kind = 'day_log' THEN
      INSERT INTO Game_day_log (game_id, phase, day, change_time, article_id)
      SELECT p_game_id, w_phase, w_day, COALESCE((SELECT time_stamp FROM Posts WHERE article_id = w_article), NOW()), w_article
          ON DUPLICATE KEY UPDATE id = id;

    ELSEIF w_kind = 'night_targets' THEN
      IF w_votee IS NOT NULL THEN
        UPDATE Game_orders SET target_id = w_votee, target_daykill = 0
         WHERE game_id = p_game_id AND target_daykill = 1;
      END IF;

    ELSEIF w_kind = 'death' THEN
      SET v_seat = NULL, v_loc = NULL, v_name = NULL;
      SELECT p.seat_id, s.loc_id INTO v_seat, v_loc
        FROM Players p JOIN Seats s ON s.id = p.seat_id
       WHERE p.game_id = p_game_id AND p.user_id = w_votee
       ORDER BY (p.seat_id <=> w_seat) DESC,
                NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number) DESC,
                (COALESCE(s.death_phase, '') IN ('', 'Alive')) DESC, p.seat_id
       LIMIT 1;
      IF v_seat IS NOT NULL THEN
        UPDATE Seats SET death_phase = w_death_phase, death_day = w_death_day, loc_id = NULL, need_replace = NULL WHERE id = v_seat;
        IF v_loc IS NOT NULL THEN
          SELECT u.name INTO v_name FROM Users u WHERE u.id = w_votee;
          -- The dead seat's items drop where it stood (rebuild migration 36:
          -- items belong to the seat).
          UPDATE Items SET seat_id = NULL, loc_id = v_loc
           WHERE game_id = p_game_id AND seat_id = v_seat;
          INSERT INTO Items (game_id, template_id, name, loc_id, description, mobility, created)
          VALUES (p_game_id, (SELECT t.id FROM Item_templates t WHERE t.id = 1), CONCAT(v_name, '''s corpse'), v_loc,
                  CONCAT('You are holding ', v_name, '''s corpse. You cannot take it with you.'), 'heavy', NOW());
        END IF;
      END IF;

    ELSEIF w_kind = 'close' THEN
      UPDATE Tally t JOIN Posts p ON p.article_id = t.vote_article AND p.user_id = t.voter
         SET t.unvote = 1
       WHERE t.game_id = p_game_id AND t.day = w_day AND t.voter = w_voter AND t.unvote = 0 AND t.nightfall = 0;

    ELSEIF w_kind = 'vote' THEN
      INSERT INTO Votes (game_id, article_id, day, voter, votee, type, misc, valid, edited)
      VALUES (p_game_id, w_article, w_day, w_voter, w_votee, w_type, w_misc, w_valid, w_edited);

    ELSE
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_write';
    END IF;
  END LOOP;
  CLOSE cur;

  UPDATE Games SET votes_scanned_to = p_to WHERE id = p_game_id;
  IF v_count > 0 THEN
    CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  END IF;
  COMMIT;

  SELECT g.phase, g.day, g.updated_tally, g.votes_scanned_to FROM Games g WHERE g.id = p_game_id;
END
