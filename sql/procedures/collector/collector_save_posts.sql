-- collector_save_posts: save the posts the collector fetched from a game's
-- thread, and when it fetched them, in one transaction.
--
-- Access: jobs
-- Called by: the jobs service's collector (server/src/jobs/collector.ts)
--   (inventory: bin/get_thread.py, its inserts; collect_posts_fast.sh,
--   last_dumped)
-- Parameters:
--   p_game_id
--   p_final   1: the game's last collection (collector_due_games' final):
--             posts_collected_at goes back to NULL; 0: it becomes now
--   p_posts   a JSON array, one object per post:
--             {"article_id", "user_name" (the BGG name), "time_stamp"
--             ("YYYY-MM-DD HH:MM:SS", US Central), "text", "num_edits"}
-- Returns: one row: inserted, already_stored (posts with an article id the
--   database has already), unknown (a JSON array of the article ids of posts
--   by a BGG name no account has, or NULL)
-- Errors: game_not_found; bad_posts (not a JSON array of posts, or a post
--   without an article id, time or text)
--
-- As get_thread.py: the poster is the account with that name; a post by a
-- name no account has is skipped (now listed, so the job can log it). A post
-- already stored is left as it was (the old insert failed on it). New posts
-- add a live 'game' event.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `collector_save_posts`(
    IN p_game_id int unsigned, IN p_final tinyint, IN p_posts longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Save the posts the collector fetched from a game''s thread, and when it fetched them, in one transaction.'
BEGIN
  DECLARE v_found boolean DEFAULT FALSE;
  DECLARE v_inserted int unsigned DEFAULT 0;
  DECLARE v_stored int unsigned DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_posts IS NULL OR NOT JSON_VALID(p_posts) OR JSON_TYPE(p_posts) <> 'ARRAY' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_posts';
  END IF;

  START TRANSACTION;
  SELECT TRUE INTO v_found FROM Games WHERE id = p_game_id FOR UPDATE;
  IF NOT v_found THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;

  DROP TEMPORARY TABLE IF EXISTS collector_posts;
  CREATE TEMPORARY TABLE collector_posts (
    n int unsigned NOT NULL PRIMARY KEY,
    article_id int NULL,
    known boolean NOT NULL DEFAULT FALSE,
    user_name varchar(50) NULL,
    time_stamp datetime NULL,
    text mediumtext NULL,
    num_edits int NOT NULL DEFAULT 0,
    UNIQUE KEY (article_id)
  ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_uca1400_ai_ci;
  INSERT INTO collector_posts (n, article_id, user_name, time_stamp, text, num_edits)
  SELECT j.n, j.article_id, j.user_name, j.time_stamp, j.text, COALESCE(j.num_edits, 0)
    FROM JSON_TABLE(p_posts, '$[*]' COLUMNS (
           n FOR ORDINALITY,
           article_id int PATH '$.article_id' ERROR ON ERROR,
           user_name varchar(50) PATH '$.user_name',
           time_stamp datetime PATH '$.time_stamp' ERROR ON ERROR,
           text mediumtext PATH '$.text',
           num_edits int PATH '$.num_edits')) j;
  IF EXISTS (SELECT 1 FROM collector_posts WHERE article_id IS NULL OR article_id <= 0 OR time_stamp IS NULL OR text IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_posts';
  END IF;

  UPDATE collector_posts c SET c.known = EXISTS (SELECT 1 FROM Users u WHERE u.name = c.user_name);
  SELECT COUNT(*) INTO v_stored FROM collector_posts c WHERE EXISTS (SELECT 1 FROM Posts po WHERE po.article_id = c.article_id);
  DELETE c FROM collector_posts c WHERE EXISTS (SELECT 1 FROM Posts po WHERE po.article_id = c.article_id);
  INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text, num_edits)
  SELECT c.article_id, p_game_id, u.id, c.time_stamp, c.text, c.num_edits
    FROM collector_posts c
    JOIN Users u ON u.name = c.user_name
   ORDER BY c.article_id;
  SET v_inserted = ROW_COUNT();

  UPDATE Games SET posts_collected_at = IF(p_final, NULL, NOW()) WHERE id = p_game_id;
  IF v_inserted > 0 THEN
    CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  END IF;
  COMMIT;

  SELECT v_inserted AS inserted, v_stored AS already_stored,
         (SELECT JSON_ARRAYAGG(c.article_id ORDER BY c.article_id) FROM collector_posts c WHERE NOT c.known) AS unknown;
  DROP TEMPORARY TABLE collector_posts;
END
