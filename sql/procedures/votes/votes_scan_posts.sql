-- votes_scan_posts: a game's posts after a given one, for the vote scanner.
--
-- Access: jobs
-- Called by: the jobs service's vote scan (server/src/jobs/votes.ts), page by page
--   (inventory: bin/scan_posts_for_votes.pl)
-- Parameters: p_game_id; p_after: the last post already read (NULL: from the
--   start); p_limit: the most rows to return (1-1000; NULL: 500)
-- Returns: one row per post, oldest (lowest article_id) first:
--   article_id, user_id, time_stamp, text, num_edits
-- Errors: none
--
-- As the Perl: only posts by someone who has held a seat in the game, a
-- moderator of it, or Cassandra (user 306); anyone else's posts can't hold
-- votes or moderator actions.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `votes_scan_posts`(
    IN p_game_id int unsigned, IN p_after int, IN p_limit int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s posts after a given one, for the vote scanner.'
BEGIN
  DECLARE v_limit int unsigned DEFAULT LEAST(GREATEST(COALESCE(p_limit, 500), 1), 1000);
  SELECT p.article_id, p.user_id, p.time_stamp, p.text, p.num_edits
    FROM Posts p
   WHERE p.game_id = p_game_id
     AND p.article_id > COALESCE(p_after, -1)
     AND (p.user_id = 306
          OR EXISTS (SELECT 1 FROM Players h WHERE h.game_id = p.game_id AND h.user_id = p.user_id)
          OR EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = p.game_id AND m.user_id = p.user_id))
   ORDER BY p.article_id
   LIMIT v_limit;
END
