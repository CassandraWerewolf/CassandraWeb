-- Rebuild migration 16: foreign keys.
--
-- Todd, 2026-12-23: "Relationships defend our data." Every reference between
-- tables that the foreign-key audit checked (73 of them, in 33 tables) gets
-- a foreign key, so the database itself refuses a row that points at nothing:
--
--   - an insert or update that names a parent that doesn't exist fails;
--   - deleting a parent, or changing its id, fails while rows still point at
--     it (ON DELETE RESTRICT, ON UPDATE RESTRICT; nothing cascades, so every
--     delete says what it removes, and triggers still see each row).
--
-- Migrations 11-15 cleaned the existing rows first (zero values, deleted
-- games, rooms, users and automod roles); foreign_key_checks stays on here,
-- so MariaDB checks every existing row as each key is added, and the
-- migration stops if any row would break one. Each table is rebuilt once
-- (Posts, 3.5 GB, takes the longest).
--
-- A key needs an index that starts with its column. 44 columns had none; each
-- gets one named like its key (fk_<table>_<column>), which also speeds up
-- lookups by that column (Posts.user_id: a player's posts).
--
-- Games_bd, which deletes a game's rows when the game is deleted, deleted its
-- posts before its votes; votes point at posts, so it now deletes votes and
-- tally first. Its other gaps stay (see the inventory): a game that still has
-- a physics world, orders, an auto-dusk setting, physics runs, a day log,
-- sub-threads, competition or Wolfy rows is refused, instead of leaving them
-- behind as before. The new delete procedures remove those first.
--
-- Not here (later work): Items.owner_ref_id and Item_orders.target_id, which
-- point at a player or a location depending on another column; the automod
-- role lists in AM_roles; keys of two columns, such as a vote's
-- (game_id, voter) seat in Players.
--
-- Rollback: 2026-12-rebuild-16-foreign-keys-rollback.sql. Run as root, with
-- the site stopped, after migration 15.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
SET SESSION foreign_key_checks = 1;  -- check every existing row as each key is added

-- 1. Games_bd: votes and tally before posts.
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
       delete from Votes where game_id = old.id;
       delete from Tally where game_id = old.id;
       delete from Posts where game_id = old.id;
       delete from Chat_rooms where game_id = old.id;
end;
  END IF;
END
//
DELIMITER ;

-- 2. The keys, one table at a time.
ALTER TABLE `AM_roles`
  ADD INDEX `fk_AM_roles_role_id` (`role_id`),
  ADD INDEX `fk_AM_roles_template_id` (`template_id`),
  ADD CONSTRAINT `fk_AM_roles_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_AM_roles_template_id` FOREIGN KEY (`template_id`) REFERENCES `AM_template` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `AM_template`
  ADD INDEX `fk_AM_template_owner_id` (`owner_id`),
  ADD CONSTRAINT `fk_AM_template_owner_id` FOREIGN KEY (`owner_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Auto_dusk`
  ADD CONSTRAINT `fk_Auto_dusk_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Bio`
  ADD CONSTRAINT `fk_Bio_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `CC_info`
  ADD INDEX `fk_CC_info_challenger_id` (`challenger_id`),
  ADD INDEX `fk_CC_info_user_id` (`user_id`),
  ADD CONSTRAINT `fk_CC_info_challenger_id` FOREIGN KEY (`challenger_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_CC_info_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_CC_info_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `CC_players`
  ADD CONSTRAINT `fk_CC_players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Chat_messages`
  ADD CONSTRAINT `fk_Chat_messages_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Chat_messages_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Chat_rooms`
  ADD CONSTRAINT `fk_Chat_rooms_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Chat_users`
  ADD INDEX `fk_Chat_users_room_id` (`room_id`),
  ADD CONSTRAINT `fk_Chat_users_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Chat_users_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Exits`
  ADD INDEX `fk_Exits_game_id` (`game_id`),
  ADD INDEX `fk_Exits_template_id` (`template_id`),
  ADD CONSTRAINT `fk_Exits_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Exits_template_id` FOREIGN KEY (`template_id`) REFERENCES `Item_templates` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Game_day_log`
  ADD INDEX `fk_Game_day_log_article_id` (`article_id`),
  ADD CONSTRAINT `fk_Game_day_log_article_id` FOREIGN KEY (`article_id`) REFERENCES `Posts` (`article_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Game_day_log_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Game_orders`
  ADD INDEX `fk_Game_orders_target_id` (`target_id`),
  ADD INDEX `fk_Game_orders_user_id` (`user_id`),
  ADD CONSTRAINT `fk_Game_orders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Game_orders_target_id` FOREIGN KEY (`target_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Game_orders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Games`
  ADD INDEX `fk_Games_automod_id` (`automod_id`),
  ADD INDEX `fk_Games_parent_game_id` (`parent_game_id`),
  ADD INDEX `fk_Games_series_id` (`series_id`),
  ADD CONSTRAINT `fk_Games_automod_id` FOREIGN KEY (`automod_id`) REFERENCES `AM_template` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Games_parent_game_id` FOREIGN KEY (`parent_game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Games_series_id` FOREIGN KEY (`series_id`) REFERENCES `Game_series` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Item_orders`
  ADD INDEX `fk_Item_orders_item_id` (`item_id`),
  ADD INDEX `fk_Item_orders_user_id` (`user_id`),
  ADD CONSTRAINT `fk_Item_orders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Item_orders_item_id` FOREIGN KEY (`item_id`) REFERENCES `Items` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Item_orders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Item_templates`
  ADD INDEX `fk_Item_templates_room_id` (`room_id`),
  ADD CONSTRAINT `fk_Item_templates_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Item_templates_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Items`
  ADD INDEX `fk_Items_game_id` (`game_id`),
  ADD INDEX `fk_Items_room_id` (`room_id`),
  ADD INDEX `fk_Items_template_id` (`template_id`),
  ADD CONSTRAINT `fk_Items_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Items_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Items_template_id` FOREIGN KEY (`template_id`) REFERENCES `Item_templates` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Loc_exits`
  ADD INDEX `fk_Loc_exits_loc_to_id` (`loc_to_id`),
  ADD CONSTRAINT `fk_Loc_exits_exit_id` FOREIGN KEY (`exit_id`) REFERENCES `Exits` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Loc_exits_loc_from_id` FOREIGN KEY (`loc_from_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Loc_exits_loc_to_id` FOREIGN KEY (`loc_to_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Locations`
  ADD INDEX `fk_Locations_game_id` (`game_id`),
  ADD INDEX `fk_Locations_room_id` (`room_id`),
  ADD INDEX `fk_Locations_subgame_id` (`subgame_id`),
  ADD CONSTRAINT `fk_Locations_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Locations_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Locations_subgame_id` FOREIGN KEY (`subgame_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Misc_users`
  ADD CONSTRAINT `fk_Misc_users_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Moderators`
  ADD CONSTRAINT `fk_Moderators_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Moderators_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Move_orders`
  ADD INDEX `fk_Move_orders_exit_id` (`exit_id`),
  ADD INDEX `fk_Move_orders_user_id` (`user_id`),
  ADD CONSTRAINT `fk_Move_orders_exit_id` FOREIGN KEY (`exit_id`) REFERENCES `Exits` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Move_orders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Move_orders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Physics_processing`
  ADD INDEX `fk_Physics_processing_game_id` (`game_id`),
  ADD CONSTRAINT `fk_Physics_processing_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Players`
  ADD INDEX `fk_Players_automod_promoted_id` (`automod_promoted_id`),
  ADD INDEX `fk_Players_automod_role_id` (`automod_role_id`),
  ADD INDEX `fk_Players_modchat_id` (`modchat_id`),
  ADD INDEX `fk_Players_role_id` (`role_id`),
  ADD CONSTRAINT `fk_Players_automod_promoted_id` FOREIGN KEY (`automod_promoted_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_automod_role_id` FOREIGN KEY (`automod_role_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_loc_id` FOREIGN KEY (`loc_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_modchat_id` FOREIGN KEY (`modchat_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Post_collect_slots`
  ADD INDEX `fk_Post_collect_slots_game_id` (`game_id`),
  ADD CONSTRAINT `fk_Post_collect_slots_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Posts`
  ADD INDEX `fk_Posts_user_id` (`user_id`),
  ADD CONSTRAINT `fk_Posts_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Posts_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Remember_tokens`
  ADD CONSTRAINT `fk_Remember_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Replacements`
  ADD INDEX `fk_Replacements_user_id` (`user_id`),
  ADD CONSTRAINT `fk_Replacements_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Replacements_replace_id` FOREIGN KEY (`replace_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Replacements_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Social_users`
  ADD INDEX `fk_Social_users_user_id` (`user_id`),
  ADD CONSTRAINT `fk_Social_users_site_id` FOREIGN KEY (`site_id`) REFERENCES `Social_sites` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Social_users_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Tally`
  ADD INDEX `fk_Tally_votee` (`votee`),
  ADD INDEX `fk_Tally_voter` (`voter`),
  ADD CONSTRAINT `fk_Tally_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Tally_votee` FOREIGN KEY (`votee`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Tally_voter` FOREIGN KEY (`voter`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Votes`
  ADD INDEX `fk_Votes_article_id` (`article_id`),
  ADD INDEX `fk_Votes_game_id` (`game_id`),
  ADD INDEX `fk_Votes_votee` (`votee`),
  ADD INDEX `fk_Votes_voter` (`voter`),
  ADD CONSTRAINT `fk_Votes_article_id` FOREIGN KEY (`article_id`) REFERENCES `Posts` (`article_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Votes_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Votes_votee` FOREIGN KEY (`votee`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Votes_voter` FOREIGN KEY (`voter`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Wolfy_games`
  ADD INDEX `fk_Wolfy_games_game_id` (`game_id`),
  ADD CONSTRAINT `fk_Wolfy_games_award_id` FOREIGN KEY (`award_id`) REFERENCES `Wolfy_awards` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Wolfy_games_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Wolfy_players`
  ADD INDEX `fk_Wolfy_players_user_id` (`user_id`),
  ADD CONSTRAINT `fk_Wolfy_players_award_id` FOREIGN KEY (`award_id`) REFERENCES `Wolfy_awards` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Wolfy_players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `Wotw`
  ADD INDEX `fk_Wotw_user_id` (`user_id`),
  ADD CONSTRAINT `fk_Wotw_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 3. Check.
SELECT (SELECT COUNT(*) FROM information_schema.referential_constraints
          WHERE constraint_schema = DATABASE() AND constraint_name LIKE 'fk\_%'
            AND delete_rule = 'RESTRICT' AND update_rule = 'RESTRICT') AS `foreign keys (want 73)`,
       (SELECT COUNT(DISTINCT table_name, index_name) FROM information_schema.statistics
          WHERE table_schema = DATABASE() AND index_name LIKE 'fk\_%') AS `new indexes (want 44)`,
       (SELECT LOCATE('delete from Votes', action_statement) < LOCATE('delete from Posts', action_statement)
          FROM information_schema.triggers WHERE trigger_schema = DATABASE() AND trigger_name = 'Games_bd') AS `Games_bd deletes votes before posts (want 1)`;
