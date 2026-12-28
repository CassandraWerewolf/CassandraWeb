-- stats_refresh: work out every Fun Statistic and store its rows.
--
-- Access: jobs
-- Called by: the jobs service, once a day (server/src/jobs/daily.ts refreshStats,
--   Job_runs name 'stats'); by hand, npm run stats:refresh
--   (server/src/stats/refresh.ts)
--   (inventory: werewolf/stats/index.php, rpc:get_stat, table:Stats)
-- Parameters: none
-- Returns: one row per stat: stat_id, title, row_count, took_ms
-- Errors: none of its own; a failing stat stops the run (the stats already
--   done keep their new rows, the rest their old ones)
--
-- First it fills four temporary tables that several stats read:
--   stat_finished_games     the games whose results and chat everyone may
--                           see: Finished (a sub-thread: once its main game
--                           is; perm_effective_status)
--   stat_results_by_player  one row per seat holder in a numbered game of
--                           those: user_id, side (the seat's team), result
--                           (Won, Lost, Other or Unknown), as
--                           player_result_counts works it out
--   stat_chat_by_player     per person: messages typed in those games'
--                           rooms, and how many of those rooms they had a
--                           place in (their own, or a seat's they held)
--   stat_posts_by_player_game  per person per game, any status: their BGG
--                           posts (one pass over Posts, the biggest table,
--                           instead of one per stat: stats 1, 4, 5, 8, 17,
--                           18, 21, 22 and 29 read it)
-- Then each stat in its own transaction: its old rows go, stat_<id> writes
-- the new ones, and its count and time are set, so a page reading during
-- the run sees a whole stat, old or new. A stat whose procedure is no longer
-- listed here loses its rows at the end. The temporary tables are dropped.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stats_refresh`()
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Work out every Fun Statistic and store its rows.'
BEGIN
  DECLARE v_ids longtext DEFAULT '[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,24,25,26,27,28,29,31,32,33,34,35,36,37,38,39,40,41]';
  DECLARE v_i int unsigned DEFAULT 0;
  DECLARE v_id smallint unsigned;
  DECLARE v_run datetime(3) DEFAULT SYSDATE(3);
  DECLARE v_started datetime(3);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS stat_posts_by_player_game, stat_chat_by_player, stat_results_by_player, stat_finished_games;
    RESIGNAL;
  END;

  DROP TEMPORARY TABLE IF EXISTS stat_posts_by_player_game, stat_chat_by_player, stat_results_by_player, stat_finished_games;
  CREATE TEMPORARY TABLE stat_finished_games (id int unsigned NOT NULL, PRIMARY KEY (id))
    SELECT g.id FROM Games g WHERE perm_effective_status(g.id) <=> 'Finished';

  CREATE TEMPORARY TABLE stat_results_by_player (
      user_id int unsigned NOT NULL, side varchar(5) NULL, result varchar(7) NOT NULL, KEY (user_id))
    SELECT p.user_id, NULLIF(s.side, '') AS side,
           CASE WHEN s.result_override IS NOT NULL THEN s.result_override
                WHEN COALESCE(g.winner, '') = '' OR COALESCE(s.side, '') = '' THEN 'Unknown'
                WHEN g.winner = 'Other' THEN 'Other'
                WHEN g.winner = s.side THEN 'Won'
                ELSE 'Lost' END AS result
      FROM Players p
      JOIN Seats s ON s.id = p.seat_id
      JOIN Games g ON g.id = p.game_id
      JOIN stat_finished_games f ON f.id = g.id
     WHERE g.number IS NOT NULL AND g.number <> 0;

  CREATE TEMPORARY TABLE stat_chat_by_player (
      user_id int unsigned NOT NULL, messages int unsigned NOT NULL, rooms int unsigned NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id))
    SELECT m.user_id, COUNT(*) AS messages
      FROM Chat_messages m
      JOIN Chat_rooms r ON r.id = m.room_id
      JOIN stat_finished_games f ON f.id = r.game_id
     GROUP BY m.user_id;
  UPDATE stat_chat_by_player c
    JOIN (SELECT x.user_id, COUNT(DISTINCT x.room_id) AS rooms
            FROM (SELECT cu.user_id, cu.room_id FROM Chat_users cu WHERE cu.user_id IS NOT NULL
                  UNION ALL
                  SELECT p.user_id, cu.room_id FROM Chat_users cu JOIN Players p ON p.seat_id = cu.seat_id) x
            JOIN Chat_rooms r ON r.id = x.room_id
            JOIN stat_finished_games f ON f.id = r.game_id
           GROUP BY x.user_id) y ON y.user_id = c.user_id
     SET c.rooms = y.rooms;

  CREATE TEMPORARY TABLE stat_posts_by_player_game (
      game_id int unsigned NOT NULL, user_id int unsigned NOT NULL, posts bigint NOT NULL,
      PRIMARY KEY (game_id, user_id), KEY (user_id))
    SELECT p.game_id, p.user_id, COUNT(*) AS posts
      FROM Posts p
     GROUP BY p.game_id, p.user_id;

  WHILE v_i < JSON_LENGTH(v_ids) DO
    SET v_id = JSON_VALUE(v_ids, CONCAT('$[', v_i, ']'));
    SET v_started = SYSDATE(3);
    START TRANSACTION;
    DELETE FROM Stat_rows WHERE stat_id = v_id;
    CASE v_id
      WHEN 1 THEN CALL stat_1();
      WHEN 2 THEN CALL stat_2();
      WHEN 3 THEN CALL stat_3();
      WHEN 4 THEN CALL stat_4();
      WHEN 5 THEN CALL stat_5();
      WHEN 6 THEN CALL stat_6();
      WHEN 7 THEN CALL stat_7();
      WHEN 8 THEN CALL stat_8();
      WHEN 9 THEN CALL stat_9();
      WHEN 10 THEN CALL stat_10();
      WHEN 11 THEN CALL stat_11();
      WHEN 12 THEN CALL stat_12();
      WHEN 13 THEN CALL stat_13();
      WHEN 14 THEN CALL stat_14();
      WHEN 15 THEN CALL stat_15();
      WHEN 16 THEN CALL stat_16();
      WHEN 17 THEN CALL stat_17();
      WHEN 18 THEN CALL stat_18();
      WHEN 19 THEN CALL stat_19();
      WHEN 20 THEN CALL stat_20();
      WHEN 21 THEN CALL stat_21();
      WHEN 22 THEN CALL stat_22();
      WHEN 24 THEN CALL stat_24();
      WHEN 25 THEN CALL stat_25();
      WHEN 26 THEN CALL stat_26();
      WHEN 27 THEN CALL stat_27();
      WHEN 28 THEN CALL stat_28();
      WHEN 29 THEN CALL stat_29();
      WHEN 31 THEN CALL stat_31();
      WHEN 32 THEN CALL stat_32();
      WHEN 33 THEN CALL stat_33();
      WHEN 34 THEN CALL stat_34();
      WHEN 35 THEN CALL stat_35();
      WHEN 36 THEN CALL stat_36();
      WHEN 37 THEN CALL stat_37();
      WHEN 38 THEN CALL stat_38();
      WHEN 39 THEN CALL stat_39();
      WHEN 40 THEN CALL stat_40();
      WHEN 41 THEN CALL stat_41();
    END CASE;
    UPDATE Stat_results
       SET row_count = (SELECT COUNT(*) FROM Stat_rows WHERE stat_id = v_id),
           refreshed_at = SYSDATE(3),
           took_ms = TIMESTAMPDIFF(MICROSECOND, v_started, SYSDATE(3)) DIV 1000
     WHERE stat_id = v_id;
    COMMIT;
    SET v_i = v_i + 1;
  END WHILE;

  START TRANSACTION;
  DELETE w FROM Stat_rows w JOIN Stat_results r ON r.stat_id = w.stat_id WHERE r.refreshed_at < v_run;
  DELETE FROM Stat_results WHERE refreshed_at < v_run;
  COMMIT;

  DROP TEMPORARY TABLE IF EXISTS stat_posts_by_player_game, stat_chat_by_player, stat_results_by_player, stat_finished_games;

  SELECT r.stat_id, r.title, r.row_count, r.took_ms FROM Stat_results r ORDER BY r.stat_id;
END
