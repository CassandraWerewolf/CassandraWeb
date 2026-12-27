-- game_vote_ids_hidden: whether the vote log and tally must leave out the
-- players' user ids for this viewer. A game that votes by alias shows the
-- aliases there; the user id beside an alias would say who is behind it.
-- So the ids are left out unless the aliases are public, the viewer edits
-- the game (its moderators; admins once Finished), or the game (a
-- sub-thread: its main game) is Finished. Found 2026-12-25 by the mobile
-- step 8.1; the procedures keep the ids for the jobs service's tally post.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/votes, GET /api/games/:id/tally,
--   GET /api/games/mine (the card tally) (server/src/games/voteIds.ts)
--   (inventory: new in the rebuild; the secrecy pledge)
-- Parameters: p_user_id: the logged-in viewer; p_game_id
-- Returns: one row: hidden (1 leave the ids out, 0 send them)
-- Errors: none (an unknown game answers 0: it has no votes)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_vote_ids_hidden`(
  IN p_user_id int unsigned,
  IN p_game_id int unsigned
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Whether the vote log and tally must leave out the players'' user ids for this viewer. A game that votes by alias shows the aliases there; the user id beside an alias would say who is behind it. So the ids are left out unless the aliases are public, the viewer edits the game (its moderators; admins once Finished), or the game (a sub-thread: its main game) is Finished. Found 2026-12-25 by the mobile step 8.1; the procedures keep the ids for the jobs service''s tally post.'
BEGIN
  SELECT CASE
           WHEN g.id IS NULL THEN 0
           WHEN g.vote_by_alias <> 'Yes' OR g.alias_display = 'Public' THEN 0
           WHEN perm_can_edit_game(p_user_id, p_game_id) THEN 0
           WHEN COALESCE(perm_effective_status(p_game_id), '') = 'Finished' THEN 0
           ELSE 1
         END AS hidden
    FROM (SELECT p_game_id AS wanted) w
    LEFT JOIN Games g ON g.id = w.wanted;
END
