-- Undo 2026-12-rebuild-03-no-zerofill.sql: put ZEROFILL back on the same 69
-- columns, with their old definitions. Values don't change either way.
--
-- Run as root.

ALTER TABLE `AM_roles`
  MODIFY `id` int(3) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `role_id` int(2) unsigned zerofill NOT NULL;
ALTER TABLE `AM_template`
  MODIFY `id` int(2) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `owner_id` smallint(4) unsigned zerofill NOT NULL;
ALTER TABLE `Auto_dusk`
  MODIFY `game_id` smallint(4) unsigned zerofill NOT NULL;
ALTER TABLE `Bio`
  MODIFY `user_id` int(3) unsigned zerofill NOT NULL;
ALTER TABLE `CC_info`
  MODIFY `game_id` smallint(4) unsigned zerofill NOT NULL,
  MODIFY `user_id` smallint(3) unsigned zerofill NOT NULL;
ALTER TABLE `CC_players`
  MODIFY `user_id` smallint(4) unsigned zerofill NOT NULL;
ALTER TABLE `Chat_rooms`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL;
ALTER TABLE `Chat_users`
  MODIFY `room_id` int(5) unsigned zerofill NOT NULL,
  MODIFY `user_id` int(3) unsigned zerofill NOT NULL;
ALTER TABLE `Exits`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL,
  MODIFY `template_id` int(5) unsigned zerofill DEFAULT NULL;
ALTER TABLE `Game_orders`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT;
ALTER TABLE `Game_series`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT;
ALTER TABLE `Games`
  MODIFY `id` int(4) unsigned zerofill NOT NULL AUTO_INCREMENT;
ALTER TABLE `Item_orders`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `user_id` int(5) unsigned zerofill NOT NULL,
  MODIFY `game_id` int(5) unsigned zerofill NOT NULL,
  MODIFY `item_id` int(5) unsigned zerofill NOT NULL,
  MODIFY `target_id` int(5) unsigned zerofill NOT NULL;
ALTER TABLE `Item_templates`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL;
ALTER TABLE `Items`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `template_id` int(5) unsigned zerofill NOT NULL,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL,
  MODIFY `owner_ref_id` int(5) unsigned zerofill DEFAULT NULL;
ALTER TABLE `Loc_exits`
  MODIFY `loc_from_id` int(5) unsigned zerofill NOT NULL,
  MODIFY `loc_to_id` int(5) unsigned zerofill NOT NULL,
  MODIFY `exit_id` int(5) unsigned zerofill NOT NULL;
ALTER TABLE `Locations`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL,
  MODIFY `subgame_id` int(4) unsigned zerofill DEFAULT NULL,
  MODIFY `room_id` int(5) unsigned zerofill DEFAULT NULL;
ALTER TABLE `Misc_users`
  MODIFY `user_id` int(3) unsigned zerofill NOT NULL;
ALTER TABLE `Moderators`
  MODIFY `user_id` int(3) unsigned zerofill NOT NULL DEFAULT 000,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL DEFAULT 0000;
ALTER TABLE `Move_orders`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `user_id` int(4) unsigned zerofill NOT NULL,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL,
  MODIFY `exit_id` int(5) unsigned zerofill NOT NULL;
ALTER TABLE `Physics_processing`
  MODIFY `id` int(5) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL;
ALTER TABLE `Players`
  MODIFY `user_id` int(3) unsigned zerofill NOT NULL DEFAULT 000,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL DEFAULT 0000,
  MODIFY `role_id` int(2) unsigned zerofill NOT NULL DEFAULT 01,
  MODIFY `loc_id` int(5) unsigned zerofill DEFAULT NULL,
  MODIFY `modchat_id` int(5) unsigned zerofill DEFAULT NULL;
ALTER TABLE `Posts`
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL DEFAULT 0000,
  MODIFY `user_id` int(3) unsigned zerofill NOT NULL DEFAULT 000;
ALTER TABLE `Replacements`
  MODIFY `user_id` int(3) unsigned zerofill NOT NULL DEFAULT 000,
  MODIFY `game_id` int(4) unsigned zerofill NOT NULL DEFAULT 0000,
  MODIFY `replace_id` int(3) unsigned zerofill NOT NULL DEFAULT 000;
ALTER TABLE `Roles`
  MODIFY `id` int(2) unsigned zerofill NOT NULL AUTO_INCREMENT;
ALTER TABLE `Social_sites`
  MODIFY `id` smallint(4) unsigned zerofill NOT NULL AUTO_INCREMENT;
ALTER TABLE `Social_users`
  MODIFY `site_id` smallint(4) unsigned zerofill NOT NULL,
  MODIFY `user_id` smallint(4) unsigned zerofill NOT NULL;
ALTER TABLE `Stats`
  MODIFY `id` int(3) unsigned zerofill NOT NULL AUTO_INCREMENT;
ALTER TABLE `Users`
  MODIFY `id` int(3) unsigned zerofill NOT NULL AUTO_INCREMENT;
ALTER TABLE `Wolfy_awards`
  MODIFY `id` int(2) unsigned zerofill NOT NULL AUTO_INCREMENT;
ALTER TABLE `Wolfy_games`
  MODIFY `award_id` int(2) unsigned zerofill NOT NULL,
  MODIFY `game_id` int(3) unsigned zerofill NOT NULL;
ALTER TABLE `Wolfy_players`
  MODIFY `award_id` int(2) unsigned zerofill NOT NULL,
  MODIFY `user_id` int(3) unsigned zerofill NOT NULL;
ALTER TABLE `Wotw`
  MODIFY `id` int(3) unsigned zerofill NOT NULL AUTO_INCREMENT,
  MODIFY `user_id` int(3) unsigned zerofill NOT NULL;
