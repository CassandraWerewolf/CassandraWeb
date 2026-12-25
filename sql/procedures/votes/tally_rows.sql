-- tally_rows: a game's vote tally, one row per vote standing in it, for the
-- tally pages, the card tally and Cassandra's tally post.
--
-- Access: guest, player, staff, admin, jobs
-- Called by: GET /api/games/:id/tally (server/src/api/routes/game.ts); the
--   jobs service's tally post (server/src/votes/tally.ts)
--   (inventory: function Get_tally, views Tally_display_*)
-- Parameters: p_game_id; p_day: one day, or NULL for every day
-- Returns: one row per Tally row, by day, then vote number:
--   day, vote_count (the vote's number that day)
--   voter_id, voter      who voted (game_vote_name)
--   voter_rank           the voter's place when sorted by name (1, 2, …; the
--                        inverted tally's order, in the database's collation)
--   votee_id, votee      who they voted for (game_vote_name); NULL when the
--                        vote isn't for a player (the text is in misc)
--   misc                 "nightfall", "No Kill", … as stored ('' or NULL for a
--                        vote for a player)
--   unvote               1: the vote was taken back
--   nightfall            1: the voter also voted nightfall
-- Errors: none
--
-- The Tally table is kept by the trigger Votes_bi as votes are saved; the
-- grouping, counting and order (lhv, lhlv) are in src/votes/tally.ts.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `tally_rows`(IN p_game_id int unsigned, IN p_day int)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s vote tally, one row per vote standing in it, for the tally pages, the card tally and Cassandra''s tally post.'
BEGIN
  SELECT x.day, x.vote_count, x.voter_id, x.voter,
         DENSE_RANK() OVER (PARTITION BY x.day ORDER BY x.voter, x.voter_id) AS voter_rank,
         x.votee_id, x.votee, x.misc, x.unvote, x.nightfall
    FROM (
      SELECT t.day, t.vote_count, t.voter AS voter_id, game_vote_name(t.game_id, t.voter) AS voter,
             t.votee AS votee_id, IF(t.votee IS NULL, NULL, game_vote_name(t.game_id, t.votee)) AS votee,
             t.misc, t.unvote, t.nightfall, t.id
        FROM Tally t
       WHERE t.game_id = p_game_id AND (p_day IS NULL OR t.day = p_day)
    ) x
   ORDER BY x.day, x.vote_count, x.id;
END
