-- Rollback of rebuild migration 42 (Web Push): drops its tables, and with
-- them every subscription, setting, mute and reminder record.
--
-- Run as root on the werewolf database.

DROP TABLE IF EXISTS `Job_cursors`;
DROP TABLE IF EXISTS `Push_reminders`;
DROP TABLE IF EXISTS `Push_room_state`;
DROP TABLE IF EXISTS `Push_game_mutes`;
DROP TABLE IF EXISTS `Push_settings`;
DROP TABLE IF EXISTS `Push_subscriptions`;
