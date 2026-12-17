<?php

include_once "../setup.php";
include_once ROOT_PATH . "/php/db.php";
include_once ROOT_PATH . "/php/avatar.php";

dbConnect();

$here = "/";
$player = "${here}player/";
$game_page = "${here}game/";
$posts = "";

function setPostsPath($game_id) {
global $here, $posts;
$sql = sprintf("select thread_id from Games where id=%s",quote_smart($game_id));
$result = mysql_query($sql);
$thread_id = mysql_result($result,0,0);
$posts = "${here}game/$thread_id/";
}

function clear_editSpace($player) {
  global $here;
  print "Welcome $player, please click on something you wish to edit.  Everything is optional and only those that you have filled in will be shown to other werewolf players.  The edit dialoge will appear here.";
}

// The edit box for the avatar row: what it is and the refresh button.
function avatar_edit_box($id) {
  $has = avatar_url(avatar_current((int) $id)) !== null;
  $output = "Your avatar is your BoardGameGeek avatar. " . ( $has
    ? "If you've changed it on BGG, refresh it here. It also updates by itself once a day while you're active on the site."
    : "If you have one on BGG, get it here." );
  $output .= "<br /><input type='button' value='Refresh from BGG' onClick='refresh_avatar()' />\n";
  return $output;
}

function show_field($id,$field,$text="none") {
  $sql = sprintf("show full columns from Bio where Field=%s",quote_smart($field));
  $result = mysql_query($sql);
  $comment = mysql_result($result,0,8);
  $hint_comment = $comment;
  if ( $field == "mbti" ) { $hint_comment = "MBTI"; }
  if ( $text == "none" ) {
    $s = $field;
	if ( $field == 'b_date' ) { $s = "TIMESTAMPDIFF(YEAR, b_date, CURDATE()) as b_date"; }
    $sql = sprintf("select %s from Bio where user_id=%s",$s,quote_smart($id));
	$result = mysql_query($sql);
	$text = mysql_result($result,0,0);
	if ( $field == 'time_zone' ) { 
	  $sql = sprintf("select concat('(GMT',if(GMT>0,' +',''),if(GMT=0,'',concat(if(GMT<0,' ',''),GMT)),') ',description) as text from Timezones where zone=%s",quote_smart($text));
	  $result = mysql_query($sql);
	  $text = mysql_result($result,0,0);
	}
  }
  if ( $field == 'avatar' ) {
    // Only our own file names become a picture (see php/avatar.php); old values show nothing.
    $url = avatar_url($text === null ? null : (string) $text);
    $text = $url === null ? "" : "<img height='64' width='64' alt='' src='" . htmlspecialchars($url, ENT_QUOTES) . "' />";
  }
  $output = "<div onMouseOver='show_hint(\"Click to Edit $hint_comment\")' onMouseOut='hide_hint()' onClick='edit_field(\"$field\")'>";
  $output .= $text;
  $output .= "</div>";

  return $output;
}
