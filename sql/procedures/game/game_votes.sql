-- game_votes: the game's vote log (the vote counter's finds in the thread),
-- for the vote log page and VoteViewer.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/votes (server/src/api/routes/game.ts)
--   (inventory: werewolf/show_game_votes.php, show_game_votes_json.php; view
--   Votes_log)
-- Parameters: p_game_id
-- Returns: one row per vote, by day, then the post's time, then article id:
--   id, day, article_id, posted_at (the post's time), type ('vote' or
--   'unvote'), valid, edited, voter_id, voter (game_vote_name), votee_id
--   and votee (NULL when the target isn't a player: the text is in misc),
--   misc
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_votes`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game''s vote log (the vote counter''s finds in the thread), for the vote log page and VoteViewer.'
BEGIN
  SELECT v.id, v.day, v.article_id, po.time_stamp AS posted_at, v.type, v.valid, v.edited,
         v.voter AS voter_id, game_vote_name(v.game_id, v.voter) AS voter,
         v.votee AS votee_id, IF(v.votee IS NULL, NULL, game_vote_name(v.game_id, v.votee)) AS votee,
         NULLIF(v.misc, '') AS misc
    FROM Votes v
    JOIN Posts po ON po.article_id = v.article_id
   WHERE v.game_id = p_game_id
   ORDER BY v.day, po.time_stamp, v.article_id, v.id;
END
