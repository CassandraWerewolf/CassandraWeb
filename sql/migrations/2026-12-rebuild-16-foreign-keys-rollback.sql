-- Rollback of rebuild migration 16: drops its 73 foreign keys and the 44
-- indexes it added, and restores Games_bd's old order (posts before votes).
-- Run as root, with the site stopped.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

-- 1. The keys and their indexes.
ALTER TABLE `AM_roles`
  DROP FOREIGN KEY `fk_AM_roles_role_id`,
  DROP FOREIGN KEY `fk_AM_roles_template_id`,
  DROP INDEX `fk_AM_roles_role_id`,
  DROP INDEX `fk_AM_roles_template_id`;
ALTER TABLE `AM_template`
  DROP FOREIGN KEY `fk_AM_template_owner_id`,
  DROP INDEX `fk_AM_template_owner_id`;
ALTER TABLE `Auto_dusk`
  DROP FOREIGN KEY `fk_Auto_dusk_game_id`;
ALTER TABLE `Bio`
  DROP FOREIGN KEY `fk_Bio_user_id`;
ALTER TABLE `CC_info`
  DROP FOREIGN KEY `fk_CC_info_challenger_id`,
  DROP FOREIGN KEY `fk_CC_info_game_id`,
  DROP FOREIGN KEY `fk_CC_info_user_id`,
  DROP INDEX `fk_CC_info_challenger_id`,
  DROP INDEX `fk_CC_info_user_id`;
ALTER TABLE `CC_players`
  DROP FOREIGN KEY `fk_CC_players_user_id`;
ALTER TABLE `Chat_messages`
  DROP FOREIGN KEY `fk_Chat_messages_room_id`,
  DROP FOREIGN KEY `fk_Chat_messages_user_id`;
ALTER TABLE `Chat_rooms`
  DROP FOREIGN KEY `fk_Chat_rooms_game_id`;
ALTER TABLE `Chat_users`
  DROP FOREIGN KEY `fk_Chat_users_room_id`,
  DROP FOREIGN KEY `fk_Chat_users_user_id`,
  DROP INDEX `fk_Chat_users_room_id`;
ALTER TABLE `Exits`
  DROP FOREIGN KEY `fk_Exits_game_id`,
  DROP FOREIGN KEY `fk_Exits_template_id`,
  DROP INDEX `fk_Exits_game_id`,
  DROP INDEX `fk_Exits_template_id`;
ALTER TABLE `Game_day_log`
  DROP FOREIGN KEY `fk_Game_day_log_article_id`,
  DROP FOREIGN KEY `fk_Game_day_log_game_id`,
  DROP INDEX `fk_Game_day_log_article_id`;
ALTER TABLE `Game_orders`
  DROP FOREIGN KEY `fk_Game_orders_game_id`,
  DROP FOREIGN KEY `fk_Game_orders_target_id`,
  DROP FOREIGN KEY `fk_Game_orders_user_id`,
  DROP INDEX `fk_Game_orders_target_id`,
  DROP INDEX `fk_Game_orders_user_id`;
ALTER TABLE `Games`
  DROP FOREIGN KEY `fk_Games_automod_id`,
  DROP FOREIGN KEY `fk_Games_parent_game_id`,
  DROP FOREIGN KEY `fk_Games_series_id`,
  DROP INDEX `fk_Games_automod_id`,
  DROP INDEX `fk_Games_parent_game_id`,
  DROP INDEX `fk_Games_series_id`;
ALTER TABLE `Item_orders`
  DROP FOREIGN KEY `fk_Item_orders_game_id`,
  DROP FOREIGN KEY `fk_Item_orders_item_id`,
  DROP FOREIGN KEY `fk_Item_orders_user_id`,
  DROP INDEX `fk_Item_orders_item_id`,
  DROP INDEX `fk_Item_orders_user_id`;
ALTER TABLE `Item_templates`
  DROP FOREIGN KEY `fk_Item_templates_game_id`,
  DROP FOREIGN KEY `fk_Item_templates_room_id`,
  DROP INDEX `fk_Item_templates_room_id`;
ALTER TABLE `Items`
  DROP FOREIGN KEY `fk_Items_game_id`,
  DROP FOREIGN KEY `fk_Items_room_id`,
  DROP FOREIGN KEY `fk_Items_template_id`,
  DROP INDEX `fk_Items_game_id`,
  DROP INDEX `fk_Items_room_id`,
  DROP INDEX `fk_Items_template_id`;
ALTER TABLE `Loc_exits`
  DROP FOREIGN KEY `fk_Loc_exits_exit_id`,
  DROP FOREIGN KEY `fk_Loc_exits_loc_from_id`,
  DROP FOREIGN KEY `fk_Loc_exits_loc_to_id`,
  DROP INDEX `fk_Loc_exits_loc_to_id`;
ALTER TABLE `Locations`
  DROP FOREIGN KEY `fk_Locations_game_id`,
  DROP FOREIGN KEY `fk_Locations_room_id`,
  DROP FOREIGN KEY `fk_Locations_subgame_id`,
  DROP INDEX `fk_Locations_game_id`,
  DROP INDEX `fk_Locations_room_id`,
  DROP INDEX `fk_Locations_subgame_id`;
ALTER TABLE `Misc_users`
  DROP FOREIGN KEY `fk_Misc_users_user_id`;
ALTER TABLE `Moderators`
  DROP FOREIGN KEY `fk_Moderators_game_id`,
  DROP FOREIGN KEY `fk_Moderators_user_id`;
ALTER TABLE `Move_orders`
  DROP FOREIGN KEY `fk_Move_orders_exit_id`,
  DROP FOREIGN KEY `fk_Move_orders_game_id`,
  DROP FOREIGN KEY `fk_Move_orders_user_id`,
  DROP INDEX `fk_Move_orders_exit_id`,
  DROP INDEX `fk_Move_orders_user_id`;
ALTER TABLE `Physics_processing`
  DROP FOREIGN KEY `fk_Physics_processing_game_id`,
  DROP INDEX `fk_Physics_processing_game_id`;
ALTER TABLE `Players`
  DROP FOREIGN KEY `fk_Players_automod_promoted_id`,
  DROP FOREIGN KEY `fk_Players_automod_role_id`,
  DROP FOREIGN KEY `fk_Players_game_id`,
  DROP FOREIGN KEY `fk_Players_loc_id`,
  DROP FOREIGN KEY `fk_Players_modchat_id`,
  DROP FOREIGN KEY `fk_Players_role_id`,
  DROP FOREIGN KEY `fk_Players_user_id`,
  DROP INDEX `fk_Players_automod_promoted_id`,
  DROP INDEX `fk_Players_automod_role_id`,
  DROP INDEX `fk_Players_modchat_id`,
  DROP INDEX `fk_Players_role_id`;
ALTER TABLE `Post_collect_slots`
  DROP FOREIGN KEY `fk_Post_collect_slots_game_id`,
  DROP INDEX `fk_Post_collect_slots_game_id`;
ALTER TABLE `Posts`
  DROP FOREIGN KEY `fk_Posts_game_id`,
  DROP FOREIGN KEY `fk_Posts_user_id`,
  DROP INDEX `fk_Posts_user_id`;
ALTER TABLE `Remember_tokens`
  DROP FOREIGN KEY `fk_Remember_tokens_user_id`;
ALTER TABLE `Replacements`
  DROP FOREIGN KEY `fk_Replacements_game_id`,
  DROP FOREIGN KEY `fk_Replacements_replace_id`,
  DROP FOREIGN KEY `fk_Replacements_user_id`,
  DROP INDEX `fk_Replacements_user_id`;
ALTER TABLE `Social_users`
  DROP FOREIGN KEY `fk_Social_users_site_id`,
  DROP FOREIGN KEY `fk_Social_users_user_id`,
  DROP INDEX `fk_Social_users_user_id`;
ALTER TABLE `Tally`
  DROP FOREIGN KEY `fk_Tally_game_id`,
  DROP FOREIGN KEY `fk_Tally_votee`,
  DROP FOREIGN KEY `fk_Tally_voter`,
  DROP INDEX `fk_Tally_votee`,
  DROP INDEX `fk_Tally_voter`;
ALTER TABLE `Votes`
  DROP FOREIGN KEY `fk_Votes_article_id`,
  DROP FOREIGN KEY `fk_Votes_game_id`,
  DROP FOREIGN KEY `fk_Votes_votee`,
  DROP FOREIGN KEY `fk_Votes_voter`,
  DROP INDEX `fk_Votes_article_id`,
  DROP INDEX `fk_Votes_game_id`,
  DROP INDEX `fk_Votes_votee`,
  DROP INDEX `fk_Votes_voter`;
ALTER TABLE `Wolfy_games`
  DROP FOREIGN KEY `fk_Wolfy_games_award_id`,
  DROP FOREIGN KEY `fk_Wolfy_games_game_id`,
  DROP INDEX `fk_Wolfy_games_game_id`;
ALTER TABLE `Wolfy_players`
  DROP FOREIGN KEY `fk_Wolfy_players_award_id`,
  DROP FOREIGN KEY `fk_Wolfy_players_user_id`,
  DROP INDEX `fk_Wolfy_players_user_id`;
ALTER TABLE `Wotw`
  DROP FOREIGN KEY `fk_Wotw_user_id`,
  DROP INDEX `fk_Wotw_user_id`;

-- 2. Games_bd as before migration 16.
DELIMITER //
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_bd` BEFORE DELETE ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Moderators where game_id = old.id;
       delete from Players where game_id = old.id;
       delete from Replacements where game_id = old.id;
       update Post_collect_slots set game_id = NULL, last_dumped = NULL where game_id = old.id;
       delete from Posts where game_id = old.id;
       delete from Votes where game_id = old.id;
       delete from Tally where game_id = old.id;
       delete from Chat_rooms where game_id = old.id;
end;
  END IF;
END
//
DELIMITER ;

-- 3. Check.
SELECT (SELECT COUNT(*) FROM information_schema.referential_constraints WHERE constraint_schema = DATABASE()) AS `foreign keys left (want 0)`,
       (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND index_name LIKE 'fk\_%') AS `fk indexes left (want 0)`;
