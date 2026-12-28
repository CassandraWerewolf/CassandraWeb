-- game_posts: the game thread's collected posts, a page at a time.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/posts (server/src/api/routes/game.ts)
--   (inventory: werewolf/get_user_post.php)
-- Parameters: p_game_id; p_mode: 'all', 'players' (all but the two system
--   accounts the old page left out, 306 Cassandra and 749) or 'user';
--   p_user_id: whose posts, for 'user'; p_after: the last article id of the
--   previous page (0 or NULL: from the start); p_limit: 1 to 100
-- Returns: one row per post, by article id: article_id, user_id, name,
--   posted_at, text (as stored: Node cleans it), edits (how many times it
--   was edited), pregame (1 for posts before Cassandra's first vote tally
--   post in this thread)
-- Errors: bad_mode (p_mode isn't one of the three, or 'user' without a user)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_posts`(IN p_game_id int unsigned, IN p_mode varchar(10),
    IN p_user_id int unsigned, IN p_after int, IN p_limit int)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game thread''s collected posts, a page at a time.'
BEGIN
  DECLARE v_first int DEFAULT NULL;
  DECLARE v_limit int DEFAULT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  IF p_mode IS NULL OR p_mode NOT IN ('all', 'players', 'user') OR (p_mode = 'user' AND p_user_id IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_mode';
  END IF;
  SELECT MIN(po.article_id) INTO v_first
    FROM Posts po
   WHERE po.game_id = p_game_id AND po.user_id = 306
     AND po.text LIKE '%The Cassandra Automatic Vote Tally System%';
  SELECT po.article_id, po.user_id, u.name, po.time_stamp AS posted_at, po.text, po.num_edits AS edits,
         COALESCE(po.article_id < v_first, 0) AS pregame
    FROM Posts po
    JOIN Users u ON u.id = po.user_id
   WHERE po.game_id = p_game_id
     AND po.article_id > COALESCE(p_after, 0)
     AND (p_mode = 'all'
          OR (p_mode = 'players' AND po.user_id NOT IN (306, 749))
          OR (p_mode = 'user' AND po.user_id = p_user_id))
   ORDER BY po.article_id
   LIMIT v_limit;
END
