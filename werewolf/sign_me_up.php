<?php
// This is used to sign a player up for a game

include_once "php/accesscontrol.php";
include_once "php/db.php";
include_once "php/bgg.php";
include_once "php/common.php";
include_once "php/permissions.php";

$cache = init_cache();

// Typed password, or the remembered one if the field was left blank (POST only).
$bgg_password = bgg_password_from_post();

dbConnect();

// Joining, confirming and leaving are only for games still in Sign-up, the
// same rules the game page uses to show the links.
$action = $_GET['action'] ?? '';
if ( in_array($action, array('add', 'confirm', 'remove'), true) ) {
  csrf_require(); // changes data on GET: only from Cassy's own links (php/csrf.php)
  $game_id = perm_id($_GET['game_id'] ?? null);
  $game = perm_game($game_id);
  if ( $game === null || $game['status'] !== 'Sign-up' ) {
    error("You can only sign up for, confirm or leave a game during Sign-up.");
  }
  if ( $action === 'add' ) {
    // A game with no player limit set counts as not full.
    $result = db_query("select coalesce((select count(*) from Players where game_id = ?) >= max_players, 0) as is_full,
        exists(select 1 from Players where game_id = ? and user_id = ?) as joined
      from Games where id = ?", [$game_id, $game_id, (int) $uid, $game_id]);
    $row = mysql_fetch_assoc($result);
    if ( $row['is_full'] || $row['joined'] || perm_is_moderator((int) $uid, $game_id) ) {
      error("You can't sign up for this game.");
    }
  }
}

if ( $_GET['action'] == "add" ) {
  $sql = sprintf ("insert into Players ( user_id, game_id, update_time ) values ( %s, %s, now() )",quote_smart($uid),quote_smart($_GET['game_id']));
  $result = mysql_query($sql);
	$cache->clean('front-signup-' . quote_smart($_GET['game_id']));
	$cache->clean('front-signup-fast-' . quote_smart($_GET['game_id']));
	$cache->clean('front-signup-swf-' . quote_smart($_GET['game_id']));
	$cache->remove('games-signup-swf-list', 'front');
	$cache->remove('games-signup-fast-list', 'front');

  
  $sql = sprintf("select thread_id from Games where id=%s",quote_smart($_GET['game_id']));
  $result = mysql_query($sql);
  $thread_id = mysql_result($result,0,0);

  print "<!--\n";
  edit_playerlist_post($_GET['game_id']);
  notify_moderator($_GET['game_id'],"added",$username);
  print "-->\n";
?>
<html>
<head>
<title>Sign Me Up</title>
<link rel='stylesheet' type='text/css' href='/assets/css/application.css'>
<script language='javascript'>
<!--
function bgg_pwd_note() {
  alert("This will be stored encrypted in a cookie on your computer, not in the Cassandra database. Logging out of Cassandra forgets it.")
}
//-->
</script>
<body>
<h1>Post a message in the sign-up thread</h1>
<form name='post_message' method='post' action='<?=self_url()?>' ><?=csrf_field()?>
<input type='hidden' name='thread_id' value='<?=bgg_html($thread_id);?>' />
<table class='forum_table'>
<tr><td>BGG Password:</td><td><input type='password' name='bggpwd' value=''<?=bgg_password_placeholder();?> /></td></tr>
<tr><td></td><td><input type='checkbox' name='remember' />
<?php
if ($uid == 1525) {
 echo "Reme<b>M</b>ber BGG password. This is for you, Tim.";
} else {
 echo "Remember BGG password.";
}
?>
<a href='javascript:bgg_pwd_note()'>Read First</a></td></tr>
<tr><td>Message:</td><td><textarea name='message' rows='10' cols='50'>I just signed up on Cassandra.</textarea></td></tr>
<tr><td colspan='2' align='center'><input type='submit' name='submit' value='submit' /></td></tr>
</table></form>
<h3>or</h3>
<p>Return to <a href='/game/<?=$thread_id;?>'>Game Page</a></p>
</body>
</html>
<?php
}
if ( $_GET['action'] == "confirm") {
  $sql = sprintf("update Players set need_to_confirm = null where user_id=%s and game_id=%s",quote_smart($uid),quote_smart($_GET['game_id']));
  $result = mysql_query($sql);
  error("You have been confirmed");
}
if ( $_GET['action'] == "remove" ) {
  $sql = sprintf ("delete from Players where user_id=%s and game_id=%s",quote_smart($uid),quote_smart($_GET['game_id']));
  $result = mysql_query($sql);
	$cache->clean('front-signup-' . quote_smart($_GET['game_id']));
	$cache->clean('front-signup-fast-' . quote_smart($_GET['game_id']));
	$cache->clean('front-signup-swf-' . quote_smart($_GET['game_id']));
	$cache->remove('games-signup-swf-list', 'front');
	$cache->remove('games-signup-fast-list', 'front');
  
  $sql = sprintf("select thread_id from Games where id=%s",quote_smart($_GET['game_id']));
  $result = mysql_query($sql);
  $thread_id = mysql_result($result,0,0);

  edit_playerlist_post($_GET['game_id']);
  notify_moderator($_GET['game_id'],"removed",$username);
?>
<html>
<head>
<script language='javascript'>
<!--
location.href='/game/<?=$thread_id;?>'
//-->
</script>
<body>
Return to <a href='/game/<?=$thread_id;?>'>Game Page</a>
</body>
</html>
<?php
}
if ( isset($_REQUEST['submit']) ) {
$thread_id = (string) ($_REQUEST['thread_id'] ?? '');
// BGG thread ids are digits; anything else is treated as missing.
$thread_id = ctype_digit($thread_id) ? (string) (int) $thread_id : "";
$message = $_REQUEST['message'];
print "<!--";
$bgg_user = BGG::auth($username, $bgg_password);
$bgg_user->reply_thread_quick($_REQUEST['thread_id'],$message);
print "-->";

?>
<html>
<head>
<script language='javascript'>
<!--
location.href='/game/<?=$thread_id;?>'
//-->
</script>
</head>
<body>
<?=bgg_html($message);?><br />
Return to <a href='/game/<?=$thread_id;?>'>Game Page</a>
</body>
</html>
<?php
}
