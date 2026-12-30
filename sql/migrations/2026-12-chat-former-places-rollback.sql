-- Undoes 2026-12-chat-former-places.sql. Deploy the code from before that
-- change first (the chat procedures read the table).
-- The saved aliases are lost: messages from removed places show their
-- author's user name and avatar again.

DROP TABLE `Chat_former_places`;
