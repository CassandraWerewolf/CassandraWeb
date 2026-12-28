-- Rebuild migration 03: drop ZEROFILL from the 69 id columns that have it.
--
-- ZEROFILL only changes how a number is shown: user 7 comes back as "007".
-- Values stay exactly as they are; every column stays UNSIGNED, with its
-- NOT NULL, default, AUTO_INCREMENT and comment unchanged. Afterwards ids come
-- back as plain numbers ("7"). The old site's pages keep working; a few show
-- ids without the zeros (admin id lists, automod template numbers).
--
-- The old automod code does depend on the padding: AM_roles stores role ids
-- as padded text ('02','03') and the Perl and the template editor compare
-- them as text. It isn't kept working, because automod (like physics) comes
-- back only once it's ported to TypeScript, which converts those lists to
-- real ids; see the inventory rows for bin/automod_sub.pl and
-- werewolf/automod/edit_functions.php.
--
-- Run as root. Rollback: 2026-12-rebuild-03-no-zerofill-rollback.sql.

ALTER TABLE `AM_roles`
  MODIFY `id` int(3) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `role_id` int(2) unsigned NOT NULL;
ALTER TABLE `AM_template`
  MODIFY `id` int(2) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `owner_id` smallint(4) unsigned NOT NULL;
ALTER TABLE `Auto_dusk`
  MODIFY `game_id` smallint(4) unsigned NOT NULL;
ALTER TABLE `Bio`
  MODIFY `user_id` int(3) unsigned NOT NULL;
ALTER TABLE `CC_info`
  MODIFY `game_id` smallint(4) unsigned NOT NULL,
  MODIFY `user_id` smallint(3) unsigned NOT NULL;
ALTER TABLE `CC_players`
  MODIFY `user_id` smallint(4) unsigned NOT NULL;
ALTER TABLE `Chat_rooms`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned NOT NULL;
ALTER TABLE `Chat_users`
  MODIFY `room_id` int(5) unsigned NOT NULL,
  MODIFY `user_id` int(3) unsigned NOT NULL;
ALTER TABLE `Exits`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned NOT NULL,
  MODIFY `template_id` int(5) unsigned DEFAULT NULL;
ALTER TABLE `Game_orders`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT;
ALTER TABLE `Game_series`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT;
ALTER TABLE `Games`
  MODIFY `id` int(4) unsigned NOT NULL AUTO_INCREMENT;
ALTER TABLE `Item_orders`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `user_id` int(5) unsigned NOT NULL,
  MODIFY `game_id` int(5) unsigned NOT NULL,
  MODIFY `item_id` int(5) unsigned NOT NULL,
  MODIFY `target_id` int(5) unsigned NOT NULL;
ALTER TABLE `Item_templates`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned NOT NULL;
ALTER TABLE `Items`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `template_id` int(5) unsigned NOT NULL,
  MODIFY `game_id` int(4) unsigned NOT NULL,
  MODIFY `owner_ref_id` int(5) unsigned DEFAULT NULL;
ALTER TABLE `Loc_exits`
  MODIFY `loc_from_id` int(5) unsigned NOT NULL,
  MODIFY `loc_to_id` int(5) unsigned NOT NULL,
  MODIFY `exit_id` int(5) unsigned NOT NULL;
ALTER TABLE `Locations`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned NOT NULL,
  MODIFY `subgame_id` int(4) unsigned DEFAULT NULL,
  MODIFY `room_id` int(5) unsigned DEFAULT NULL;
ALTER TABLE `Misc_users`
  MODIFY `user_id` int(3) unsigned NOT NULL;
ALTER TABLE `Moderators`
  MODIFY `user_id` int(3) unsigned NOT NULL DEFAULT 0,
  MODIFY `game_id` int(4) unsigned NOT NULL DEFAULT 0;
ALTER TABLE `Move_orders`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `user_id` int(4) unsigned NOT NULL,
  MODIFY `game_id` int(4) unsigned NOT NULL,
  MODIFY `exit_id` int(5) unsigned NOT NULL;
ALTER TABLE `Physics_processing`
  MODIFY `id` int(5) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `game_id` int(4) unsigned NOT NULL;
ALTER TABLE `Players`
  MODIFY `user_id` int(3) unsigned NOT NULL DEFAULT 0,
  MODIFY `game_id` int(4) unsigned NOT NULL DEFAULT 0,
  MODIFY `role_id` int(2) unsigned NOT NULL DEFAULT 1,
  MODIFY `loc_id` int(5) unsigned DEFAULT NULL,
  MODIFY `modchat_id` int(5) unsigned DEFAULT NULL;
ALTER TABLE `Posts`
  MODIFY `game_id` int(4) unsigned NOT NULL DEFAULT 0,
  MODIFY `user_id` int(3) unsigned NOT NULL DEFAULT 0;
ALTER TABLE `Replacements`
  MODIFY `user_id` int(3) unsigned NOT NULL DEFAULT 0,
  MODIFY `game_id` int(4) unsigned NOT NULL DEFAULT 0,
  MODIFY `replace_id` int(3) unsigned NOT NULL DEFAULT 0;
ALTER TABLE `Roles`
  MODIFY `id` int(2) unsigned NOT NULL AUTO_INCREMENT;
ALTER TABLE `Social_sites`
  MODIFY `id` smallint(4) unsigned NOT NULL AUTO_INCREMENT;
ALTER TABLE `Social_users`
  MODIFY `site_id` smallint(4) unsigned NOT NULL,
  MODIFY `user_id` smallint(4) unsigned NOT NULL;
ALTER TABLE `Stats`
  MODIFY `id` int(3) unsigned NOT NULL AUTO_INCREMENT;
ALTER TABLE `Users`
  MODIFY `id` int(3) unsigned NOT NULL AUTO_INCREMENT;
ALTER TABLE `Wolfy_awards`
  MODIFY `id` int(2) unsigned NOT NULL AUTO_INCREMENT;
ALTER TABLE `Wolfy_games`
  MODIFY `award_id` int(2) unsigned NOT NULL,
  MODIFY `game_id` int(3) unsigned NOT NULL;
ALTER TABLE `Wolfy_players`
  MODIFY `award_id` int(2) unsigned NOT NULL,
  MODIFY `user_id` int(3) unsigned NOT NULL;
ALTER TABLE `Wotw`
  MODIFY `id` int(3) unsigned NOT NULL AUTO_INCREMENT,
  MODIFY `user_id` int(3) unsigned NOT NULL;
