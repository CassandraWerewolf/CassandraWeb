-- chat_mark_all_read: mark every room of a game read, threads included.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/chat/read-all (server/src/api/routes/chat.ts)
--   (inventory: werewolf/php/chat_rules.php mark_all_read,
--   werewolf/get_game_chat.php)
-- Parameters: p_user_id, p_game_id
-- Returns: one row: rooms (how many of your rooms' pointers moved)
-- Errors: not_allowed (no such game, or you may not use its chat)
--
-- For each room of this very game (not its sub-threads, as before) where you
-- have a place (your own, or your seat's): your read pointer (Chat_reads) and
-- the pointer of every thread you're in move to the newest message inside
-- your read window. Changed on purpose: the old version marked rooms read up
-- to now even after your window had closed.
-- Each join to your place says its room (cu.room_id), so the database reads
-- only that room's places and calls chat_place_id for those, not for every
-- row of Chat_users (it reads tables, so MariaDB can't use it as a key).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_mark_all_read`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Mark every room of a game read, threads included.'
BEGIN
  DECLARE v_rooms int unsigned DEFAULT 0;
  DECLARE v_finished boolean;
  DECLARE v_changed int DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF NOT perm_can_use_game_chat(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  -- Once Finished, members read the whole room (chat_read_window).
  SET v_finished = perm_effective_status(p_game_id) <=> 'Finished';

  -- Each room of the game where you have a place (yours, or your seat's) and
  -- may read: the newest main-flow message inside your window.
  DROP TEMPORARY TABLE IF EXISTS chat_mark_all;
  CREATE TEMPORARY TABLE chat_mark_all ENGINE=MEMORY AS
  SELECT x.room_id, x.newest
    FROM (SELECT r.id AS room_id,
                 (SELECT MAX(m.id) FROM Chat_messages m
                   WHERE m.room_id = r.id AND m.thread_root_id IS NULL
                     AND (v_finished OR (m.post_time >= cu.open AND m.post_time <= COALESCE(cu.close, NOW())))) AS newest
            FROM Chat_rooms r
            JOIN Chat_users cu ON cu.room_id = r.id AND cu.id = chat_place_id(p_user_id, r.id)
           WHERE r.game_id = p_game_id AND perm_can_read_chat_room(p_user_id, r.id)) x
    LEFT JOIN Chat_reads rd ON rd.user_id = p_user_id AND rd.room_id = x.room_id
   WHERE x.newest > COALESCE(rd.last_read_id, 0);
  SET v_rooms = (SELECT COUNT(*) FROM chat_mark_all);

  START TRANSACTION;
  INSERT INTO Chat_reads (user_id, room_id, last_read_id)
  SELECT p_user_id, a.room_id, a.newest FROM chat_mark_all a
      ON DUPLICATE KEY UPDATE last_read_id = GREATEST(last_read_id, VALUES(last_read_id));
  SET v_changed = ROW_COUNT();

  UPDATE Chat_thread_reads tr
    JOIN Chat_rooms r ON r.id = tr.room_id
    JOIN Chat_users cu ON cu.room_id = tr.room_id AND cu.id = chat_place_id(p_user_id, tr.room_id)
     SET tr.last_read_id = (SELECT MAX(m.id) FROM Chat_messages m
                             WHERE m.thread_root_id = tr.root_id AND m.room_id = tr.room_id
                               AND (v_finished OR (m.post_time >= cu.open AND m.post_time <= COALESCE(cu.close, NOW()))))
   WHERE tr.user_id = p_user_id AND r.game_id = p_game_id
     AND COALESCE(tr.last_read_id, 0) < COALESCE((SELECT MAX(m.id) FROM Chat_messages m
                             WHERE m.thread_root_id = tr.root_id AND m.room_id = tr.room_id
                               AND (v_finished OR (m.post_time >= cu.open AND m.post_time <= COALESCE(cu.close, NOW())))), 0);
  SET v_changed = v_changed + ROW_COUNT();
  -- One event for the game (no room): your other tabs reload their read state.
  IF v_changed > 0 THEN
    CALL live_event_add('read', p_game_id, NULL, NULL, NULL, NULL, NULL, p_user_id);
  END IF;
  COMMIT;
  DROP TEMPORARY TABLE chat_mark_all;
  SELECT v_rooms AS rooms;
END
