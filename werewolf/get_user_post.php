<?php

include_once "php/accesscontrol.php";
include_once "php/db.php";
include_once "php/common.php";
include_once "menu.php";

dbConnect();

$thread_id = (string) ($_REQUEST['thread_id'] ?? '');
$player = (string) ($_REQUEST['player'] ?? '');
// Safe copies for the page: text, and the thread id inside links.
$player_html = htmlspecialchars($player, ENT_QUOTES);
$thread_url = htmlspecialchars(rawurlencode($thread_id), ENT_QUOTES);

if ( $thread_id == "" || $player == "" ) {
?>
<html>
<head>
<script language='javascript'>
<!--
window.history.back();
//-->
</script>
</head>
<body>
Please hit your browsers back button.
</body>
</html>
<?php
exit;
}

$result = db_query("Select id, title from Games where thread_id=?", [(string) $thread_id]);
if (mysql_num_rows($result) == 1 ) { 
  $game_id = mysql_result($result,0,0);
  $game_name = mysql_result($result,0,1);
} else {
  $game_id = 0;
  $game_name = "Invalid Game";
}

$result = db_query("Select last_dumped from Post_collect_slots where game_id=?", [$game_id]);
$num_rows = mysql_num_rows($result);
if($num_rows <= 0)
{
	$last_dumped = "";
}	
else
{
	$dumped_time = mysql_result($result,0,0);
	$last_dumped = "Last dumped on " . $dumped_time;
}

if ( $player != 'all' && $player != 'users' ) {
$result = db_query("Select id from Users where name=?", [(string) $player]);
if ( mysql_num_rows($result) == 0 ) {
  player_not_found_page($player);
}
$user_id = (int) mysql_result($result,0,0);

}
// Find game start post
$result = db_query("SELECT MIN(article_id) AS first_game_post FROM Posts WHERE game_id = ? AND user_id = 306 AND text LIKE '%The Cassandra Automatic Vote Tally System%'", [$game_id]);
$first_game_post_article_id = mysql_result($result,0,0);
?>
<html>
<head>
<title>Cassandra Files for <?=$player_html;?> in "<?=htmlspecialchars($game_name, ENT_QUOTES);?>" <?=$last_dumped;?></title>
<link rel='stylesheet' type='text/css' href='/assets/css/application.css'>
</head>
<body>
<?php display_menu(); ?>
<div class="content-wrap"><div class="content content--wide_screen">
<h2>Cassandra Files for <?=$player_html;?> in "<?=htmlspecialchars($game_name, ENT_QUOTES);?>" <?=$last_dumped;?></h2>
<p>Return to <a href="/game/<?=$thread_url;?>">Game Page</a></p>
<?php
$where_user = "";
if ( $player == 'all' ) { echo "<p><a href=\"/game/$thread_url/users\">Remove System posts</a></p>"; }
if ( $player == 'users' ) { echo "<p><a href=\"/game/$thread_url/all\">Add System posts</a></p>"; }
$where_params = [];
if ( $player == 'users' ) { $where_user = " and Posts.user_id not in (306,749) "; }
elseif ( $player != 'all' ) { $where_user = " and Posts.user_id=? "; $where_params = [$user_id]; }
$result = db_query("Select Users.name, article_id, text, date_format(time_stamp, '%a %b %e,%Y %l:%i %p') as post_date from Users, Posts where Users.id=Posts.user_id and Posts.game_id=? $where_user order by article_id", array_merge([$game_id], $where_params));
$rownum = mysql_num_rows($result);
if ( $rownum < 1 ) {
  print "<p>$player_html did not post in this game.</p>\n";
} else {
?>
<?php
while ( $row = mysql_fetch_array($result) ) {
?>
<table cellpadding="1" cellspacing="1" border="0" width="100%" class='forum_table <?php if ($first_game_post_article_id > $row['article_id']) { ?>forum_table--pregame<?php } ?>'>
<?php
if ( $player == 'all'  || $player == 'users' ) {
?>
<tr>
<th align='left'><?=$row['name'];?> wrote:</th>
</tr>
<?php
}
?>
<tr>
<td valign='top'>
<?=$row['text'];?>
</td>
</tr>
<tr>
<td align='right'>
<span class='forum_date'>
<a href='https://www.boardgamegeek.com/article/<?=$row['article_id'];?>#<?=$row['article_id'];?>'><img src="//cf.geekdo-static.com/images/icon_minipost.gif" border=0></a>
Posted <?=$row['post_date'];?> 
[<A href="https://www.boardgamegeek.com/article/reply/<?=$row['article_id'];?>">Reply</A>]
[<A href="https://www.boardgamegeek.com/article/quote/<?=$row['article_id'];?>">Quote</A>]
</span>
</td>
</tr>
</table>
<br />
<?php
}
?>
</div> <!-- end .content -->
</div> <!-- end .content-wrap -->
</body>
</html>
<?php
}
?>
