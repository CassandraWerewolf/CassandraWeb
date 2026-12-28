-- front_markers: the logged-in player's markers on the front page's games.
--
-- Access: player, staff, admin
-- Called by: GET /api/front/markers (server/src/api/routes/games.ts)
--   (inventory: werewolf/src/Games/Games.php get_game_notifications)
-- Parameters: p_user_id
-- Returns: one row per game with at least one marker, by game id:
--   game_id
--   signed_up          1: you play (or played) or moderate it, and it isn't
--                      Finished or Canceled; or it is one of your 10 most
--                      recently ended games
--   new_chat           1: a running game (or one of its sub-threads) has a
--                      room where you have a place and messages after your
--                      read pointer, inside your read window
--   needs_replacement  1: it isn't Finished or Canceled and a seat is marked
--                      as needing a replacement
--   result             the front page's 10 most recently ended games (the
--                      same games as front_games' 'ended' panel): 'Won',
--                      'Lost', 'Other' or 'Unknown' for a seat you held,
--                      else 'Mod' when you moderated it; NULL otherwise
-- Errors: none
--
-- A separate call from the public lists (front_games, games_signups), so
-- those never depend on who asks. Changed on purpose: "new chat" uses the
-- read pointers (Chat_reads, rebuild migration 21) and the read window, as
-- the chat list's unread counts do, instead of the old last-visit time; a
-- sub-thread's rooms mark its main game, which is the one the front page
-- lists.
--
-- The chat join names the room (cu.room_id = r.id) before calling
-- chat_place_id, so the function runs only for that room's few places; with
-- the function alone the database called it for every place in Chat_users for
-- each running room and the call ran for minutes (found 2026-12-25).
--
-- The result is Players_result's rule, as player_games_played (the Won/Lost
-- override first, then the winner against the seat's team; no winner or
-- team: Unknown). It holds for every holder of the seat, replacements too.
-- Two seats in one game: the one you took last (the highest Players.id).
-- Finished games' results are public, so this shows nothing hidden. The
-- subquery reads the winner from Games itself: reading it from the derived
-- table of 10 games failed on every call after the first ("Unknown column
-- 'e.winner'", MariaDB re-running the procedure; found 2026-12-28).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `front_markers`(IN p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The logged-in player''s markers on the front page''s games.'
BEGIN
  SELECT x.game_id, MAX(x.signed_up) AS signed_up, MAX(x.new_chat) AS new_chat,
         MAX(x.needs_replacement) AS needs_replacement, MAX(x.result) AS result
    FROM (
      -- Your games that haven't ended (as a player, a replacement or a moderator).
      SELECT g.id AS game_id, 1 AS signed_up, 0 AS new_chat, 0 AS needs_replacement, NULL AS result
        FROM Games g
       WHERE g.status NOT IN ('Finished', 'Canceled')
         AND (EXISTS (SELECT 1 FROM Players p WHERE p.game_id = g.id AND p.user_id = p_user_id)
              OR EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = g.id AND m.user_id = p_user_id))
      UNION ALL
      -- Your 10 most recently ended games.
      SELECT e.id, 1, 0, 0, NULL
        FROM (SELECT g.id FROM Games g
               WHERE g.status = 'Finished' AND g.number IS NOT NULL
                 AND (EXISTS (SELECT 1 FROM Players p WHERE p.game_id = g.id AND p.user_id = p_user_id)
                      OR EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = g.id AND m.user_id = p_user_id))
               ORDER BY g.end_date DESC, g.id DESC
               LIMIT 10) e
      UNION ALL
      -- Unread chat in your rooms of running games.
      SELECT IF(g.status = 'Sub-Thread', g.parent_game_id, g.id), 0, 1, 0, NULL
        FROM Games g
        LEFT JOIN Games parent ON parent.id = g.parent_game_id
        JOIN Chat_rooms r ON r.game_id = g.id
        JOIN Chat_users cu ON cu.room_id = r.id AND cu.id = chat_place_id(p_user_id, r.id)
       WHERE (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND parent.status = 'In Progress'))
         AND EXISTS (SELECT 1 FROM Chat_messages m
                      WHERE m.room_id = r.id AND m.thread_root_id IS NULL
                        AND m.id > COALESCE((SELECT rd.last_read_id FROM Chat_reads rd
                                              WHERE rd.user_id = p_user_id AND rd.room_id = r.id), 0)
                        AND (cu.open IS NULL OR m.post_time >= cu.open)
                        AND m.post_time <= COALESCE(cu.close, IF(cu.open IS NULL, CAST('9999-12-31 23:59:59' AS DATETIME), NOW())))
      UNION ALL
      -- Games that need a replacement.
      SELECT g.id, 0, 0, 1, NULL
        FROM Games g
       WHERE g.status NOT IN ('Finished', 'Canceled')
         AND EXISTS (SELECT 1 FROM Seats s WHERE s.game_id = g.id AND s.need_replace IS NOT NULL)
      UNION ALL
      -- Your result in the front page's 10 most recently ended games.
      SELECT r.id, 0, 0, 0, r.result
        FROM (SELECT g.id,
                     COALESCE(
                       (SELECT CASE WHEN s.result_override IS NOT NULL THEN s.result_override
                                    WHEN COALESCE(g.winner, '') = '' OR COALESCE(s.side, '') = '' THEN 'Unknown'
                                    WHEN g.winner = 'Other' THEN 'Other'
                                    WHEN g.winner = s.side THEN 'Won'
                                    ELSE 'Lost' END
                          FROM Players p JOIN Seats s ON s.id = p.seat_id
                         WHERE p.game_id = g.id AND p.user_id = p_user_id
                         ORDER BY p.id DESC
                         LIMIT 1),
                       IF(EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = g.id AND m.user_id = p_user_id),
                          'Mod', NULL)) AS result
                FROM (SELECT id FROM Games
                       WHERE status = 'Finished' AND number IS NOT NULL
                       ORDER BY end_date DESC, id DESC
                       LIMIT 10) e
                JOIN Games g ON g.id = e.id) r
       WHERE r.result IS NOT NULL
    ) x
   GROUP BY x.game_id
   ORDER BY x.game_id;
END
