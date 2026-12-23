-- Rebuild migration 07: views and functions in utf8mb4, and the unused
-- functions dropped.
--
--   Views (18)       recreated with the same code, owner and security, but
--                    without the charset prefixes on their text literals
--                    (_latin1'Yes', _utf8'player'), under utf8mb4 /
--                    utf8mb4_uca1400_ai_ci. The six view columns that came out
--                    latin1 or utf8mb3 (Players_all.type, Users_game_all.type,
--                    Tally_votes.unvoted and .nightfall, Votes_log.valid and
--                    .edited) are now utf8mb4 like the tables. Tally_display_lhv
--                    also loses its four convert(... using latin1) wrappers
--                    (a latin1-era leftover; Tally_display_lhlv never had
--                    them), so struck-out votes keep any character.
--   Functions (4)    Get_name, get_non_voters, get_non_voters_count and
--                    Get_tally recreated with the same code; their results and
--                    text parameters are utf8mb4 / uca1400, not latin1 or
--                    utf8mb4_general_ci, so a name latin1 can't hold no longer
--                    turns into '?' in tallies. SQL mode stays
--                    NO_ENGINE_SUBSTITUTION (strict mode is a later step).
--   Dropped (3)      Get_name_phys, LEVENSHTEIN and split: nothing calls them
--                    (no code, trigger or view, in the repo or its history).
--
-- No data changes. The rollback (2026-12-rebuild-07-views-functions-rollback.sql)
-- recreates every definition as it was, the dropped functions included.
--
-- Run as root, with the site stopped, after migration 06.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05); nothing here writes rows

-- 1. Views.
-- Moderators_active: 1 prefix removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Moderators_active` AS select `Users`.`name` AS `name` from `Users` where exists(select NULL AS `NULL` from `Moderators` where `Moderators`.`user_id` = `Users`.`id` and exists(select NULL AS `NULL` from `Games` where `Moderators`.`game_id` = `Games`.`id` and `Games`.`status` = 'In Progress' limit 1) limit 1) order by `Users`.`name`;
-- Players_active: 1 prefix removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_active` AS select `Users`.`name` AS `name` from `Users` where exists(select NULL AS `NULL` from `Players_all` where `Players_all`.`user_id` = `Users`.`id` and exists(select NULL AS `NULL` from `Games` where `Players_all`.`game_id` = `Games`.`id` and `Games`.`status` = 'In Progress' limit 1) limit 1) order by `Users`.`name`;
-- Players_all: 0 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_all` AS select `p`.`game_id` AS `game_id`,`p`.`user_id` AS `user_id`,'player' AS `type`,`p`.`user_id` AS `original_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from `Players` `p` where !exists(select 1 from `Replacements` `r` where `r`.`game_id` = `p`.`game_id` and `r`.`user_id` = `p`.`user_id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,'replacement' AS `replacement`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) where !exists(select 1 from `Replacements` `later` where `later`.`game_id` = `r`.`game_id` and `later`.`user_id` = `r`.`user_id` and `later`.`id` > `r`.`id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,'replaced' AS `replaced`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) where exists(select 1 from `Replacements` `later` where `later`.`game_id` = `r`.`game_id` and `later`.`user_id` = `r`.`user_id` and `later`.`id` > `r`.`id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`user_id` AS `user_id`,'replaced' AS `replaced`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) order by `game_id`,`user_id`;
-- Players_r: 0 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_r` AS (select `p`.`game_id` AS `game_id`,`p`.`user_id` AS `user_id`,`p`.`death_phase` AS `death_phase`,`p`.`death_day` AS `death_day`,`p`.`player_alias` AS `player_alias` from `Players` `p` where !exists(select 1 from `Replacements` `r` where `r`.`game_id` = `p`.`game_id` and `r`.`user_id` = `p`.`user_id` limit 1)) union (select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,`p`.`death_phase` AS `death_phase`,`p`.`death_day` AS `death_day`,`p`.`player_alias` AS `player_alias` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) where !exists(select 1 from `Replacements` `later` where `later`.`game_id` = `r`.`game_id` and `later`.`user_id` = `r`.`user_id` and `later`.`id` > `r`.`id` limit 1)) order by `game_id`,`user_id`;
-- Players_result: 7 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_result` AS select `g`.`id` AS `game_id`,`pa`.`user_id` AS `user_id`,`pa`.`original_id` AS `original_id`,case when `p`.`result_override` is not null then `p`.`result_override` when `g`.`winner` = '' or `p`.`side` = '' or `p`.`side` is null then 'Unknown' when `g`.`winner` = 'Other' then 'Other' when `g`.`winner` = `p`.`side` then 'Won' else 'Lost' end AS `result` from (((`Games` `g` join `Players_all` `pa` on(`pa`.`game_id` = `g`.`id`)) join `Players` `p` on(`p`.`game_id` = `pa`.`game_id` and `p`.`user_id` = `pa`.`original_id`)) join `Users` `u` on(`u`.`id` = `pa`.`user_id`)) where `g`.`number` is not null and `g`.`number` <> 0 order by `g`.`id`,`pa`.`user_id`;
-- Tally_display_inverted: 20 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_display_inverted` AS select `Tally_votes`.`game_id` AS `game_id`,`Tally_votes`.`day` AS `day`,`Tally_votes`.`voter` AS `voter`,count(0) AS `total`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('[-]',concat(`Tally_votes`.`votee`,'(',`Tally_votes`.`vote_count`,')'),'[/-]'),concat(`Tally_votes`.`votee`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_bgg`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('<strike>',concat(`Tally_votes`.`votee`,'(',`Tally_votes`.`vote_count`,')'),'</strike>'),concat(`Tally_votes`.`votee`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_html` from `Tally_votes` group by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`voter` order by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`voter`;
-- Tally_display_lhlv: 24 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_display_lhlv` AS select `Tally_votes`.`game_id` AS `game_id`,`Tally_votes`.`day` AS `day`,`Tally_votes`.`votee` AS `votee`,sum(if(`Tally_votes`.`unvoted` = 'Yes',0,1)) AS `total`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('[-]',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'[/-]'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_bgg`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('<strike>',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'</strike>'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_html` from `Tally_votes` group by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`votee` order by `Tally_votes`.`game_id`,`Tally_votes`.`day`,if(`Tally_votes`.`votee` = 'nightfall',NULL,1) desc,sum(if(`Tally_votes`.`unvoted` = 'Yes',0,1)) desc,max(if(`Tally_votes`.`unvoted` = 'Yes',NULL,`Tally_votes`.`vote_count`));
-- Tally_display_lhv: 12 prefixes removed, 4 convert(... using latin1) removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_display_lhv` AS select `Tally_votes`.`game_id` AS `game_id`,`Tally_votes`.`day` AS `day`,`Tally_votes`.`votee` AS `votee`,sum(if(`Tally_votes`.`unvoted` = 'Yes',0,1)) AS `total`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('[-]',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'[/-]'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_bgg`,group_concat(if(`Tally_votes`.`unvoted` = 'Yes',concat('<strike>',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'</strike>'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = 'Yes','*',''),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_html` from `Tally_votes` group by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`votee` order by `Tally_votes`.`game_id`,`Tally_votes`.`day`,if(`Tally_votes`.`votee` = 'nightfall',NULL,1) desc,sum(if(`Tally_votes`.`unvoted` = 'Yes',0,1)) desc,min(if(`Tally_votes`.`unvoted` = 'Yes',NULL,`Tally_votes`.`vote_count`));
-- Tally_votes: 8 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_votes` AS (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`u2`.`name` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,'No','Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,'No','Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from ((`Tally` join `Users` `u1`) join `Users` `u2`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` = `u2`.`id`) union (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`Tally`.`misc` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,'No','Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,'No','Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from (`Tally` join `Users` `u1`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` = 0) order by `game_id`,`day`,`vote_count`;
-- Users_game_all: 3 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_all` AS select `Players`.`game_id` AS `game_id`,`Players`.`user_id` AS `user_id`,'player' AS `type` from `Players` union select `Moderators`.`game_id` AS `game_id`,`Moderators`.`user_id` AS `user_id`,'moderator' AS `type` from `Moderators` union select `Replacements`.`game_id` AS `game_id`,`Replacements`.`replace_id` AS `user_id`,'replacement' AS `type` from `Replacements` order by `game_id`,`user_id`;
-- Users_game_ranks: 0 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_ranks` AS select `t`.`user_id` AS `user_id`,`t`.`name` AS `name`,`t`.`games_played` AS `games_played`,rank() over ( order by `t`.`games_played` desc) AS `rank` from `Users_game_totals` `t` order by `t`.`games_played` desc,`t`.`name`;
-- Users_game_totals: 2 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_totals` AS select `Players_all`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_played` from ((`Users` join `Players_all`) join `Games`) where `Games`.`number` <> 0 and `Users`.`id` = `Players_all`.`user_id` and `Players_all`.`game_id` = `Games`.`id` and `Games`.`status` in ('In Progress','Finished') group by `Users`.`name` order by count(0) desc;
-- Users_modded_ranks: 0 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_modded_ranks` AS select `t`.`user_id` AS `user_id`,`t`.`name` AS `name`,`t`.`games_moderated` AS `games_moderated`,rank() over ( order by `t`.`games_moderated` desc) AS `rank` from `Users_modded_totals` `t` order by `t`.`games_moderated` desc,`t`.`name`;
-- Users_modded_totals: 2 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_modded_totals` AS select `Moderators`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_moderated` from ((`Users` join `Moderators`) join `Games`) where `Moderators`.`user_id` <> 306 and `Games`.`number` <> 0 and `Users`.`id` = `Moderators`.`user_id` and `Moderators`.`game_id` = `Games`.`id` and `Games`.`status` in ('In Progress','Finished') group by `Users`.`name` order by count(0) desc;
-- Users_result_count: 7 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_result_count` AS (select `Players_result`.`user_id` AS `user_id`,`Players_result`.`result` AS `result`,count(0) AS `count` from `Players_result` group by `Players_result`.`user_id`,`Players_result`.`result`) union (select `Players_result`.`user_id` AS `user_id`,'Total' AS `result`,count(0) AS `count` from `Players_result` where `Players_result`.`result` = 'Won' or `Players_result`.`result` = 'Lost' group by `Players_result`.`user_id`) order by `user_id`,`result` = 'Unknown',`result` = 'Other',`result` = 'Lost',`result` = 'Won';
-- Users_result_side_count: 9 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_result_side_count` AS (select `Players_result`.`user_id` AS `user_id`,`Players_result`.`result` AS `result`,`Players`.`side` AS `side`,count(0) AS `count` from (`Players_result` join `Players`) where `Players_result`.`original_id` = `Players`.`user_id` and `Players_result`.`game_id` = `Players`.`game_id` and `Players_result`.`result` <> 'Unknown' group by `Players_result`.`result`,`Players`.`side`,`Players_result`.`user_id`) union (select `Players_result`.`user_id` AS `user_id`,'Total' AS `result`,`Players`.`side` AS `side`,count(0) AS `count( * )` from (`Players_result` join `Players`) where `Players_result`.`original_id` = `Players`.`user_id` and `Players_result`.`game_id` = `Players`.`game_id` and `Players_result`.`result` <> 'Unknown' and (`Players_result`.`result` = 'Won' or `Players_result`.`result` = 'Lost') group by `Players`.`side`,`Players_result`.`user_id`) order by `user_id`,`side`,`result` = 'Unknown',`result` = 'Other',`result` = 'Lost',`result` = 'Won';
-- Users_series_result: 1 prefix removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_series_result` AS select `g`.`series_id` AS `series_id`,`p`.`user_id` AS `user_id`,`po`.`side` AS `side`,`g`.`winner` AS `winner` from ((`Players_all` `p` join `Players` `po`) join `Games` `g`) where `g`.`series_id` is not null and `g`.`status` = 'Finished' and `p`.`game_id` = `g`.`id` and `po`.`user_id` = `p`.`original_id` and `po`.`game_id` = `p`.`game_id`;
-- Votes_log: 4 prefixes removed
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Votes_log` AS select `Votes`.`game_id` AS `game_id`,`Votes`.`article_id` AS `article_id`,`Votes`.`day` AS `day`,`u1`.`name` AS `voter`,`Votes`.`type` AS `type`,`u2`.`name` AS `votee`,`Votes`.`misc` AS `misc`,`Posts`.`time_stamp` AS `time_stamp`,if(`Votes`.`valid` = 1,'Yes','No') AS `valid`,if(`Votes`.`edited` = 1,'Yes','No') AS `edited` from ((`Posts` join `Users` `u1`) join (`Votes` left join `Users` `u2` on(`Votes`.`votee` = `u2`.`id`))) where `Votes`.`voter` = `u1`.`id` and `Votes`.`article_id` = `Posts`.`article_id` order by `Votes`.`day`,`Votes`.`article_id`,`Votes`.`type`;

-- 2. Functions.
SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION';
DROP FUNCTION Get_name_phys;
DROP FUNCTION LEVENSHTEIN;
DROP FUNCTION split;
DELIMITER //
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `Get_name`(gid int(11), uid int(6)) RETURNS char(50) CHARSET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci
    DETERMINISTIC
BEGIN
 DECLARE ret char(50);
 IF ((select vote_by_alias from Games where id=gid) = 'Yes') THEN
   select player_alias into ret from Players_r p where p.user_id=uid and p.game_id=gid;
 END IF;
 IF (ret is null) THEN
   select name into ret from Users u where u.id=uid;
 END IF;
 return ret;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `get_non_voters`(game int, game_day int) RETURNS text CHARSET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci
    READS SQL DATA
begin
declare nonvoters text;

select group_concat(Get_name(game,p.user_id) order by Get_name(game,p.user_id) separator ', ') into nonvoters from Players_r p where p.game_id = game and (p.death_day is null or p.death_day >= game_day) and p.user_id not in (select voter from Tally t where t.game_id = p.game_id and t.unvote=0 and t.day = game_day);
return nonvoters;
end
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `get_non_voters_count`(game int, game_day int) RETURNS int(11)
    READS SQL DATA
begin
declare nonvoters integer;
select count(*) into nonvoters from Players_r p, Users u where p.game_id = game and (p.death_day is null or p.death_day >= game_day) and p.user_id = u.id and p.user_id not in (select voter from Tally t where t.game_id = p.game_id and t.unvote=0 and t.day = game_day);
return nonvoters;
end
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `Get_tally`(gid int(11), nday int(3), tallytype char(5), tallysource char(4)) RETURNS text CHARSET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci
    DETERMINISTIC
BEGIN
 DECLARE ret text;
 DECLARE strikeBegin char(8);
 DECLARE strikeEnd char(9);

 drop temporary table if exists T_Tally;
 CREATE TEMPORARY TABLE T_Tally
   SELECT * from Tally where game_id=gid and day = nday;

 IF tallysource = 'bgg'
 THEN
   SET strikeBegin = '[-]';
   SET strikeEnd = '[/-]';
 ELSE
   SET strikeBegin = '<strike>';
   SET strikeEnd = '</strike>';
 END IF;

 IF tallytype = 'lhv' THEN
     SELECT CAST( GROUP_CONCAT( '[b]', votee,  '[/b] - ', total,  ' - ', vote_str,  '\n' SEPARATOR  '' ) AS CHAR ) into ret
       FROM (
         SELECT
           1 AS dummy,
           IF(votee, Get_name(game_id, votee), misc) AS votee,
           SUM( IF( unvote, 0, 1 ) ) AS total,
           GROUP_CONCAT( IF( unvote,
             CONCAT(strikeBegin, CONCAT(Get_name(game_id, voter), '(',vote_count,')'), strikeEnd),
             CONCAT(Get_name(game_id, voter), IF(nightfall,'*',''), '(',vote_count, ')') )
             ORDER BY vote_count
             SEPARATOR  ', ') AS vote_str
         FROM T_Tally
         GROUP BY votee
         ORDER BY total DESC , MIN( IF( unvote, NULL , vote_count ) ) ASC
       ) AS tab
       GROUP BY dummy;
 ELSEIF tallytype = 'lhlv' THEN
     SELECT CAST( GROUP_CONCAT( '[b]', votee,  '[/b] - ', total,  ' - ', vote_str,  '\n' SEPARATOR  '' ) AS CHAR ) into ret
       FROM (
         SELECT
           1 AS dummy,
           IF(votee, Get_name(game_id, votee), misc) AS votee,
           SUM( IF( unvote, 0, 1 ) ) AS total,
           GROUP_CONCAT( IF( unvote,
             CONCAT(strikeBegin, CONCAT(Get_name(game_id, voter), '(',vote_count,')'), strikeEnd),
             CONCAT(Get_name(game_id, voter), IF(nightfall,'*',''), '(',vote_count, ')') )
             ORDER BY vote_count
             SEPARATOR  ', ') AS vote_str
         FROM T_Tally
         GROUP BY votee
         ORDER BY total DESC , MAX( IF( unvote, NULL , vote_count ) ) ASC
       ) AS tab
       GROUP BY dummy;
 ELSEIF tallytype = 'inv' THEN
     SELECT CAST( GROUP_CONCAT( '[b]', voter,  '[/b] - ', total,  ' - ', vote_str,  '\n' SEPARATOR  '' ) AS CHAR ) into ret
       FROM (
         SELECT
           1 AS dummy,
           Get_name(game_id, voter) AS voter,
           Count(1) AS total,
           GROUP_CONCAT( IF( unvote,
             CONCAT(strikeBegin, CONCAT(IF(votee, Get_name(game_id, votee), misc), '(',vote_count,')'), strikeEnd),
             CONCAT(IF(votee, Get_name(game_id, votee), misc), IF(nightfall,'*',''), '(',vote_count, ')') )
             ORDER BY vote_count
             SEPARATOR  ', ') AS vote_str
         FROM T_Tally
         GROUP BY voter
         ORDER BY voter ASC
       ) AS tab
       GROUP BY dummy;
 END IF;

 return ret;
END
//
DELIMITER ;

-- 3. Check: every view and function is utf8mb4 now.
SELECT 'view' AS kind, table_name AS name, character_set_client, collation_connection
  FROM information_schema.views WHERE table_schema = DATABASE()
UNION ALL SELECT 'function', routine_name, character_set_client, collation_connection
  FROM information_schema.routines WHERE routine_schema = DATABASE() ORDER BY 1, 2;
SELECT COUNT(*) AS `old-charset text in views and functions (want 0)`
  FROM (SELECT character_set_name FROM information_schema.columns c
          JOIN information_schema.views v ON v.table_schema = c.table_schema AND v.table_name = c.table_name
         WHERE c.table_schema = DATABASE() AND c.collation_name <> 'utf8mb4_uca1400_ai_ci'
        UNION ALL SELECT character_set_name FROM information_schema.parameters
         WHERE specific_schema = DATABASE() AND collation_name <> 'utf8mb4_uca1400_ai_ci') x;
