-- Undo 2026-12-rebuild-07-views-functions.sql: recreate the views and
-- functions exactly as they were before it (utf8mb3 client settings, the
-- charset prefixes, latin1 results), the three dropped functions included.
--
-- The functions took their text parameters' collation from the database
-- default when they were made (utf8mb4_general_ci then), so the database
-- default is switched to that while they are recreated, then back.
--
-- Run as root, with the site stopped.

SET NAMES utf8mb3 COLLATE utf8mb3_general_ci;
SET @skip_triggers = 1;
ALTER DATABASE CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Moderators_active` AS select `Users`.`name` AS `name` from `Users` where exists(select NULL AS `NULL` from `Moderators` where `Moderators`.`user_id` = `Users`.`id` and exists(select NULL AS `NULL` from `Games` where `Moderators`.`game_id` = `Games`.`id` and `Games`.`status` = _latin1'In Progress' limit 1) limit 1) order by `Users`.`name`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_active` AS select `Users`.`name` AS `name` from `Users` where exists(select NULL AS `NULL` from `Players_all` where `Players_all`.`user_id` = `Users`.`id` and exists(select NULL AS `NULL` from `Games` where `Players_all`.`game_id` = `Games`.`id` and `Games`.`status` = _latin1'In Progress' limit 1) limit 1) order by `Users`.`name`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_all` AS select `p`.`game_id` AS `game_id`,`p`.`user_id` AS `user_id`,'player' AS `type`,`p`.`user_id` AS `original_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from `Players` `p` where !exists(select 1 from `Replacements` `r` where `r`.`game_id` = `p`.`game_id` and `r`.`user_id` = `p`.`user_id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,'replacement' AS `replacement`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) where !exists(select 1 from `Replacements` `later` where `later`.`game_id` = `r`.`game_id` and `later`.`user_id` = `r`.`user_id` and `later`.`id` > `r`.`id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,'replaced' AS `replaced`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) where exists(select 1 from `Replacements` `later` where `later`.`game_id` = `r`.`game_id` and `later`.`user_id` = `r`.`user_id` and `later`.`id` > `r`.`id` limit 1) union select `r`.`game_id` AS `game_id`,`r`.`user_id` AS `user_id`,'replaced' AS `replaced`,`r`.`user_id` AS `user_id`,`p`.`player_alias` AS `player_alias`,`p`.`alias_color` AS `alias_color` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) order by `game_id`,`user_id`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_r` AS (select `p`.`game_id` AS `game_id`,`p`.`user_id` AS `user_id`,`p`.`death_phase` AS `death_phase`,`p`.`death_day` AS `death_day`,`p`.`player_alias` AS `player_alias` from `Players` `p` where !exists(select 1 from `Replacements` `r` where `r`.`game_id` = `p`.`game_id` and `r`.`user_id` = `p`.`user_id` limit 1)) union (select `r`.`game_id` AS `game_id`,`r`.`replace_id` AS `replace_id`,`p`.`death_phase` AS `death_phase`,`p`.`death_day` AS `death_day`,`p`.`player_alias` AS `player_alias` from (`Replacements` `r` join `Players` `p` on(`p`.`game_id` = `r`.`game_id` and `p`.`user_id` = `r`.`user_id`)) where !exists(select 1 from `Replacements` `later` where `later`.`game_id` = `r`.`game_id` and `later`.`user_id` = `r`.`user_id` and `later`.`id` > `r`.`id` limit 1)) order by `game_id`,`user_id`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_result` AS select `g`.`id` AS `game_id`,`pa`.`user_id` AS `user_id`,`pa`.`original_id` AS `original_id`,case when `p`.`result_override` is not null then `p`.`result_override` when `g`.`winner` = _latin1'' or `p`.`side` = _latin1'' or `p`.`side` is null then _latin1'Unknown' when `g`.`winner` = _latin1'Other' then _latin1'Other' when `g`.`winner` = `p`.`side` then _latin1'Won' else _latin1'Lost' end AS `result` from (((`Games` `g` join `Players_all` `pa` on(`pa`.`game_id` = `g`.`id`)) join `Players` `p` on(`p`.`game_id` = `pa`.`game_id` and `p`.`user_id` = `pa`.`original_id`)) join `Users` `u` on(`u`.`id` = `pa`.`user_id`)) where `g`.`number` is not null and `g`.`number` <> 0 order by `g`.`id`,`pa`.`user_id`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_display_inverted` AS select `Tally_votes`.`game_id` AS `game_id`,`Tally_votes`.`day` AS `day`,`Tally_votes`.`voter` AS `voter`,count(0) AS `total`,group_concat(if(`Tally_votes`.`unvoted` = _latin1'Yes',concat(_latin1'[-]',concat(`Tally_votes`.`votee`,_latin1'(',`Tally_votes`.`vote_count`,_latin1')'),_latin1'[/-]'),concat(`Tally_votes`.`votee`,if(`Tally_votes`.`nightfall` = _latin1'Yes',_latin1'*',_latin1''),_latin1'(',`Tally_votes`.`vote_count`,_latin1')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_bgg`,group_concat(if(`Tally_votes`.`unvoted` = _latin1'Yes',concat(_latin1'<strike>',concat(`Tally_votes`.`votee`,_latin1'(',`Tally_votes`.`vote_count`,_latin1')'),_latin1'</strike>'),concat(`Tally_votes`.`votee`,if(`Tally_votes`.`nightfall` = _latin1'Yes',_latin1'*',_latin1''),_latin1'(',`Tally_votes`.`vote_count`,_latin1')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_html` from `Tally_votes` group by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`voter` order by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`voter`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_display_lhlv` AS select `Tally_votes`.`game_id` AS `game_id`,`Tally_votes`.`day` AS `day`,`Tally_votes`.`votee` AS `votee`,sum(if(`Tally_votes`.`unvoted` = _latin1'Yes',0,1)) AS `total`,group_concat(if(`Tally_votes`.`unvoted` = _latin1'Yes',concat(_latin1'[-]',concat(`Tally_votes`.`voter`,_latin1'(',`Tally_votes`.`vote_count`,_latin1')'),_latin1'[/-]'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = _latin1'Yes',_latin1'*',_latin1''),_latin1'(',`Tally_votes`.`vote_count`,_latin1')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_bgg`,group_concat(if(`Tally_votes`.`unvoted` = _latin1'Yes',concat(_latin1'<strike>',concat(`Tally_votes`.`voter`,_latin1'(',`Tally_votes`.`vote_count`,_latin1')'),_latin1'</strike>'),concat(`Tally_votes`.`voter`,if(`Tally_votes`.`nightfall` = _latin1'Yes',_latin1'*',_latin1''),_latin1'(',`Tally_votes`.`vote_count`,_latin1')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_html` from `Tally_votes` group by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`votee` order by `Tally_votes`.`game_id`,`Tally_votes`.`day`,if(`Tally_votes`.`votee` = _latin1'nightfall',NULL,1) desc,sum(if(`Tally_votes`.`unvoted` = _latin1'Yes',0,1)) desc,max(if(`Tally_votes`.`unvoted` = _latin1'Yes',NULL,`Tally_votes`.`vote_count`));
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_display_lhv` AS select `Tally_votes`.`game_id` AS `game_id`,`Tally_votes`.`day` AS `day`,`Tally_votes`.`votee` AS `votee`,sum(if(`Tally_votes`.`unvoted` = _latin1'Yes',0,1)) AS `total`,group_concat(if(`Tally_votes`.`unvoted` = _latin1'Yes',convert(concat('[-]',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'[/-]') using latin1),concat(`Tally_votes`.`voter`,convert(if(`Tally_votes`.`nightfall` = _latin1'Yes',_utf8mb3'*',_utf8mb3'') using latin1),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_bgg`,group_concat(if(`Tally_votes`.`unvoted` = _latin1'Yes',convert(concat('<strike>',concat(`Tally_votes`.`voter`,'(',`Tally_votes`.`vote_count`,')'),'</strike>') using latin1),concat(`Tally_votes`.`voter`,convert(if(`Tally_votes`.`nightfall` = _latin1'Yes',_utf8mb3'*',_utf8mb3'') using latin1),'(',`Tally_votes`.`vote_count`,')')) order by `Tally_votes`.`vote_count` ASC separator ', ') AS `votes_html` from `Tally_votes` group by `Tally_votes`.`game_id`,`Tally_votes`.`day`,`Tally_votes`.`votee` order by `Tally_votes`.`game_id`,`Tally_votes`.`day`,if(`Tally_votes`.`votee` = _latin1'nightfall',NULL,1) desc,sum(if(`Tally_votes`.`unvoted` = _latin1'Yes',0,1)) desc,min(if(`Tally_votes`.`unvoted` = _latin1'Yes',NULL,`Tally_votes`.`vote_count`));
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Tally_votes` AS (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`u2`.`name` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,_latin1'No',_latin1'Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,_latin1'No',_latin1'Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from ((`Tally` join `Users` `u1`) join `Users` `u2`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` = `u2`.`id`) union (select `Tally`.`game_id` AS `game_id`,`Tally`.`day` AS `day`,`u1`.`name` AS `voter`,`Tally`.`misc` AS `votee`,`Tally`.`vote_count` AS `vote_count`,if(`Tally`.`unvote` = 0,_latin1'No',_latin1'Yes') AS `unvoted`,if(`Tally`.`nightfall` = 0,_latin1'No',_latin1'Yes') AS `nightfall`,`Tally`.`vote_article` AS `vote_article`,`Tally`.`unvote_article` AS `unvote_article`,`Tally`.`nightfall_article` AS `nightfall_article` from (`Tally` join `Users` `u1`) where `Tally`.`voter` = `u1`.`id` and `Tally`.`votee` = 0) order by `game_id`,`day`,`vote_count`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_all` AS select `Players`.`game_id` AS `game_id`,`Players`.`user_id` AS `user_id`,_utf8mb3'player' AS `type` from `Players` union select `Moderators`.`game_id` AS `game_id`,`Moderators`.`user_id` AS `user_id`,_utf8mb3'moderator' AS `type` from `Moderators` union select `Replacements`.`game_id` AS `game_id`,`Replacements`.`replace_id` AS `user_id`,_utf8mb3'replacement' AS `type` from `Replacements` order by `game_id`,`user_id`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_ranks` AS select `t`.`user_id` AS `user_id`,`t`.`name` AS `name`,`t`.`games_played` AS `games_played`,rank() over ( order by `t`.`games_played` desc) AS `rank` from `Users_game_totals` `t` order by `t`.`games_played` desc,`t`.`name`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_totals` AS select `Players_all`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_played` from ((`Users` join `Players_all`) join `Games`) where `Games`.`number` <> 0 and `Users`.`id` = `Players_all`.`user_id` and `Players_all`.`game_id` = `Games`.`id` and `Games`.`status` in (_latin1'In Progress',_latin1'Finished') group by `Users`.`name` order by count(0) desc;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_modded_ranks` AS select `t`.`user_id` AS `user_id`,`t`.`name` AS `name`,`t`.`games_moderated` AS `games_moderated`,rank() over ( order by `t`.`games_moderated` desc) AS `rank` from `Users_modded_totals` `t` order by `t`.`games_moderated` desc,`t`.`name`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_modded_totals` AS select `Moderators`.`user_id` AS `user_id`,`Users`.`name` AS `name`,count(0) AS `games_moderated` from ((`Users` join `Moderators`) join `Games`) where `Moderators`.`user_id` <> 306 and `Games`.`number` <> 0 and `Users`.`id` = `Moderators`.`user_id` and `Moderators`.`game_id` = `Games`.`id` and `Games`.`status` in (_latin1'In Progress',_latin1'Finished') group by `Users`.`name` order by count(0) desc;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_result_count` AS (select `Players_result`.`user_id` AS `user_id`,`Players_result`.`result` AS `result`,count(0) AS `count` from `Players_result` group by `Players_result`.`user_id`,`Players_result`.`result`) union (select `Players_result`.`user_id` AS `user_id`,_utf8mb3'Total' AS `result`,count(0) AS `count` from `Players_result` where `Players_result`.`result` = _latin1'Won' or `Players_result`.`result` = _latin1'Lost' group by `Players_result`.`user_id`) order by `user_id`,`result` = _utf8mb3'Unknown',`result` = _utf8mb3'Other',`result` = _utf8mb3'Lost',`result` = _utf8mb3'Won';
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_result_side_count` AS (select `Players_result`.`user_id` AS `user_id`,`Players_result`.`result` AS `result`,`Players`.`side` AS `side`,count(0) AS `count` from (`Players_result` join `Players`) where `Players_result`.`original_id` = `Players`.`user_id` and `Players_result`.`game_id` = `Players`.`game_id` and `Players_result`.`result` <> _latin1'Unknown' group by `Players_result`.`result`,`Players`.`side`,`Players_result`.`user_id`) union (select `Players_result`.`user_id` AS `user_id`,_latin1'Total' AS `result`,`Players`.`side` AS `side`,count(0) AS `count( * )` from (`Players_result` join `Players`) where `Players_result`.`original_id` = `Players`.`user_id` and `Players_result`.`game_id` = `Players`.`game_id` and `Players_result`.`result` <> _latin1'Unknown' and (`Players_result`.`result` = _latin1'Won' or `Players_result`.`result` = _latin1'Lost') group by `Players`.`side`,`Players_result`.`user_id`) order by `user_id`,`side`,`result` = _latin1'Unknown',`result` = _latin1'Other',`result` = _latin1'Lost',`result` = _latin1'Won';
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_series_result` AS select `g`.`series_id` AS `series_id`,`p`.`user_id` AS `user_id`,`po`.`side` AS `side`,`g`.`winner` AS `winner` from ((`Players_all` `p` join `Players` `po`) join `Games` `g`) where `g`.`series_id` is not null and `g`.`status` = _latin1'Finished' and `p`.`game_id` = `g`.`id` and `po`.`user_id` = `p`.`original_id` and `po`.`game_id` = `p`.`game_id`;
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Votes_log` AS select `Votes`.`game_id` AS `game_id`,`Votes`.`article_id` AS `article_id`,`Votes`.`day` AS `day`,`u1`.`name` AS `voter`,`Votes`.`type` AS `type`,`u2`.`name` AS `votee`,`Votes`.`misc` AS `misc`,`Posts`.`time_stamp` AS `time_stamp`,if(`Votes`.`valid` = 1,_utf8mb3'Yes',_utf8mb3'No') AS `valid`,if(`Votes`.`edited` = 1,_utf8mb3'Yes',_utf8mb3'No') AS `edited` from ((`Posts` join `Users` `u1`) join (`Votes` left join `Users` `u2` on(`Votes`.`votee` = `u2`.`id`))) where `Votes`.`voter` = `u1`.`id` and `Votes`.`article_id` = `Posts`.`article_id` order by `Votes`.`day`,`Votes`.`article_id`,`Votes`.`type`;

SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION';
DELIMITER //
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `Get_name`(gid int(11), uid int(6)) RETURNS char(50) CHARSET latin1 COLLATE latin1_swedish_ci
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
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `get_non_voters`(game int, game_day int) RETURNS text CHARSET latin1 COLLATE latin1_swedish_ci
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
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `Get_tally`(gid int(11), nday int(3), tallytype char(5), tallysource char(4)) RETURNS text CHARSET latin1 COLLATE latin1_swedish_ci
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
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `Get_name_phys`(gid int(11), uid int(6)) RETURNS char(50) CHARSET latin1 COLLATE latin1_swedish_ci
    DETERMINISTIC
BEGIN
 DECLARE ret char(50);
 IF ((select phys_by_alias from Games where id=gid) = 'Yes') THEN
   select player_alias into ret from Players_r p where p.user_id=uid and p.game_id=gid;
 END IF;
 IF (ret is null) THEN
   select name into ret from Users u where u.id=uid;
 END IF;
 return ret;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `LEVENSHTEIN`(s1 VARCHAR(255), s2 VARCHAR(255)) RETURNS int(11)
    DETERMINISTIC
BEGIN
        DECLARE s1_len, s2_len, i, j, c, c_temp, cost INT;
        DECLARE s1_char CHAR;
        DECLARE cv0, cv1 VARBINARY(256);
        SET s1_len = CHAR_LENGTH(s1), s2_len = CHAR_LENGTH(s2), cv1 = 0x00, j = 1, i = 1, c = 0;
        IF s1 = s2 THEN
          RETURN 0;
        ELSEIF s1_len = 0 THEN
          RETURN s2_len;
        ELSEIF s2_len = 0 THEN
          RETURN s1_len;
        ELSE
          WHILE j <= s2_len DO
            SET cv1 = CONCAT(cv1, UNHEX(HEX(j))), j = j + 1;
          END WHILE;
          WHILE i <= s1_len DO
            SET s1_char = SUBSTRING(s1, i, 1), c = i, cv0 = UNHEX(HEX(i)), j = 1;
            WHILE j <= s2_len DO
                SET c = c + 1;
                IF s1_char = SUBSTRING(s2, j, 1) THEN SET cost = 0; ELSE SET cost = 1; END IF;
                SET c_temp = CONV(HEX(SUBSTRING(cv1, j, 1)), 16, 10) + cost;
                IF c > c_temp THEN SET c = c_temp; END IF;
                SET c_temp = CONV(HEX(SUBSTRING(cv1, j+1, 1)), 16, 10) + 1;
                IF c > c_temp THEN SET c = c_temp; END IF;
                SET cv0 = CONCAT(cv0, UNHEX(HEX(c))), j = j + 1;
            END WHILE;
            SET cv1 = cv0, i = i + 1;
          END WHILE;
        END IF;
        RETURN c;
      END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` FUNCTION `split`(input TEXT,  delimiter VARCHAR(10), trim_type int, col int) RETURNS varchar(255) CHARSET latin1 COLLATE latin1_swedish_ci
    DETERMINISTIC
BEGIN





  DECLARE cur_position INT DEFAULT 1 ;
  DECLARE remainder TEXT;
  DECLARE cur_string VARCHAR(1000);
  DECLARE result_string VARCHAR(1000);
  DECLARE delimiter_length TINYINT UNSIGNED;
  DECLARE loop_count TINYINT UNSIGNED;
  SET loop_count=0;
  SET remainder = input;
  SET delimiter_length = CHAR_LENGTH(delimiter);
  WHILE CHAR_LENGTH(remainder) > 0 AND cur_position > 0 AND loop_count<col DO
    SET cur_position = INSTR(remainder, delimiter);
    IF cur_position = 0 THEN
      SET cur_string = remainder;
    ELSE
      SET cur_string = LEFT(remainder, cur_position - 1);
    END IF;
    SET result_string=cur_string;
    SET remainder = SUBSTRING(remainder, cur_position + delimiter_length);
    SET loop_count=loop_count+1;
  END WHILE;
  CASE trim_type
    WHEN 1 THEN RETURN TRIM(BOTH ' ' FROM result_string);
    WHEN 2 THEN RETURN TRIM(LEADING ' ' FROM result_string);
    WHEN 3 THEN RETURN TRIM(TRAILING ' ' FROM result_string);
    ELSE RETURN result_string;
  END CASE;
  RETURN result_string;
END
//
DELIMITER ;

ALTER DATABASE CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
