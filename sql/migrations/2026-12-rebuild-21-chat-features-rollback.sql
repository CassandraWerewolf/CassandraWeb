-- Rollback of rebuild migration 21: the new chat tables and columns go.
-- Run as root, with the site stopped.
--
-- What the new chat stored is lost: threads become plain messages again (the
-- replies stay, in the main flow), and reactions, mentions, earlier versions
-- of edited messages, hides, client ids and read pointers are dropped.
-- Every message stays, with its text as last edited. Cassandra's notices are
-- told apart by their user id again.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

DROP TABLE IF EXISTS `Chat_mentions`;
DROP TABLE IF EXISTS `Chat_reactions`;
DROP TABLE IF EXISTS `Chat_message_edits`;
DROP TABLE IF EXISTS `Chat_thread_reads`;

ALTER TABLE Chat_users
  DROP CONSTRAINT IF EXISTS `fk_Chat_users_last_read_id`;
ALTER TABLE Chat_users
  DROP KEY IF EXISTS `fk_Chat_users_last_read_id`,
  DROP COLUMN IF EXISTS `last_read_id`;

ALTER TABLE Chat_messages
  DROP CONSTRAINT IF EXISTS `fk_Chat_messages_thread`,
  DROP CONSTRAINT IF EXISTS `fk_Chat_messages_reply_to`,
  DROP CONSTRAINT IF EXISTS `fk_Chat_messages_hidden_by`;
ALTER TABLE Chat_messages
  DROP CONSTRAINT IF EXISTS `chk_Chat_messages_hidden`,
  DROP KEY IF EXISTS `Chat_messages_client_id`,
  DROP KEY IF EXISTS `Chat_messages_id_room_root`,
  DROP KEY IF EXISTS `Chat_messages_flow`,
  DROP KEY IF EXISTS `fk_Chat_messages_thread`,
  DROP KEY IF EXISTS `fk_Chat_messages_reply_to`,
  DROP KEY IF EXISTS `fk_Chat_messages_hidden_by`,
  DROP COLUMN IF EXISTS `is_reply`,
  DROP COLUMN IF EXISTS `is_root`,
  DROP COLUMN IF EXISTS `hidden_at`,
  DROP COLUMN IF EXISTS `hidden_by`,
  DROP COLUMN IF EXISTS `edited_at`,
  DROP COLUMN IF EXISTS `thread_root_id`,
  DROP COLUMN IF EXISTS `reply_to_id`,
  DROP COLUMN IF EXISTS `kind`,
  DROP COLUMN IF EXISTS `client_id`;

SELECT COUNT(*) AS `chat messages (unchanged)` FROM Chat_messages;
