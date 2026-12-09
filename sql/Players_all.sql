CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_all` AS
select p.game_id AS game_id, p.user_id AS user_id, 'player' AS `type`, p.user_id AS original_id, p.player_alias AS player_alias, p.alias_color AS alias_color
  from Players p
 where not exists (select 1 from Replacements r where r.game_id = p.game_id and r.user_id = p.user_id)
union
select r.game_id, r.replace_id, 'replacement', r.user_id, p.player_alias, p.alias_color
  from Replacements r join Players p on p.game_id = r.game_id and p.user_id = r.user_id
 where not exists (select 1 from Replacements later where later.game_id = r.game_id and later.user_id = r.user_id and later.id > r.id)
union
select r.game_id, r.replace_id, 'replaced', r.user_id, p.player_alias, p.alias_color
  from Replacements r join Players p on p.game_id = r.game_id and p.user_id = r.user_id
 where exists (select 1 from Replacements later where later.game_id = r.game_id and later.user_id = r.user_id and later.id > r.id)
union
select r.game_id, r.user_id, 'replaced', r.user_id, p.player_alias, p.alias_color
  from Replacements r join Players p on p.game_id = r.game_id and p.user_id = r.user_id
order by game_id, user_id;
