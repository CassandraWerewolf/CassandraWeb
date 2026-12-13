<?php

header("Expires: Mon, 26 Jul 1997 05:00:00 GMT" );
header("Last-Modified: " . gmdate( "D, d M Y H:i:s" ) . "GMT" );
header("Cache-Control: no-cache, must-revalidate" );
header("Pragma: no-cache" );
header("Content-Type: text/xml; charset=utf-8");

include_once "php/accesscontrol.php";
include_once "php/db.php";
include_once "php/common.php";
include_once "php/permissions.php";
include_once __DIR__ . "/php/chat_rules.php";

dbconnect();

if (isset($_GET['action']) && $_GET['action'] == "read_all") {
  csrf_require(); // changes data on GET: only from Cassy's own links or scripts (php/csrf.php)
  $read_game = perm_id($_GET['game_id'] ?? null);
  if ( is_game_participant($read_game) ) {
    mark_all_read($uid, $read_game);
  }
  exit;
}

$room_param = $_GET['room_id'] ?? ''; // the crawl and stale tabs can call without a room
$room_lp = explode(",",$room_param);
if ( isset ($_GET['game_id']) ) {
  // Brodcast message.  Create a room loop.
  $sql = sprintf ("select id from Chat_rooms where game_id=%s",quote_smart($_GET['game_id']));
  $result = mysql_query($sql);
  while ( $room = mysql_fetch_array($result) ) {
    if ( $room['id'] != $room_param ) {
      $room_lp[] = $room['id'];
    }
  }
}
// **bold** *italic* ~~strike~~ (php/chat_rules.php), once for all the rooms; safe_html runs below.
if ( isset($_POST['message']) && $_POST['message'] != '' ) {
  $_POST['message'] = chat_markup($_POST['message']);
}
foreach ( $room_lp as $room_id ) {
  if ( $room_id == "null"  || $room_id == 0) { continue; }
  //Verify that the player requesting this data has access to this room.
  $sql = sprintf("select * from Chat_users where user_id=%s and room_id=%s",quote_smart($uid),quote_smart($room_id));
  $result = mysql_query($sql);
  if ( mysql_num_rows($result) == 0 ) {
    exit;
  }

  //Check to see if a message was sent.
  if(isset($_POST['message']) && $_POST['message'] != '') {
    $_POST['message'] = safe_html($_POST['message'],"<a>");
    if ( chat_user_can_post($uid, $room_id) ) {
      db_query("insert into Chat_messages (room_id, user_id, message, post_time) values (?, ?, ?, now())", [$room_id, $uid, $_POST['message']]);
      //Find out if poster is a moderator
      $result = db_query("select `type` from Users_game_all, Chat_rooms where Users_game_all.game_id = Chat_rooms.game_id and Chat_rooms.id=? and user_id=?", [$room_id, $uid]);
      if ( mysql_result($result,0,0) != "moderator" ) {
        db_query("update Chat_rooms set remaining_post = remaining_post-1 where id=?", [$room_id]);
        db_query("update Chat_users set remaining_post = remaining_post-1 where room_id=? and user_id=?", [$room_id, $uid]);
      }
    }
  }
}

//Get the users last_visit time, and view window (php/chat_rules.php).
$window = chat_read_window((int) $uid, (int) $_GET['room_id']);
$last_view = $window['last_view'] ?? false;
$open = $window['open'] ?? false;
$close = $window['close'] ?? false;
$eye_status = $window['eye'] ?? false;

$last = (isset($_GET['last']) && $_GET['last'] != '') ? $_GET['last'] : 0;
//Figure out what the First message should be if $last = 0.
$first_message = "";
if ( $last == 0 ) {
  // Find out how many messages are new since the visiters last view of the room.
  $sql = sprintf("select count(*) from Chat_messages where room_id=%s and post_time > %s and ( post_time >= %s and post_time <= %s )",quote_smart($_GET['room_id']),quote_smart($last_view),quote_smart($open),quote_smart($close));
  $result = mysql_query($sql);
  $new_messages = mysql_result($result,0,0);

  // Find out the max new messages to show from the player profile 
  $max_messages = 0;
  $sql = sprintf("select max_messages from Bio where user_id=%s",quote_smart($uid));
  $result = mysql_query($sql);
  if(mysql_num_rows($result) > 0) { $max_messages = mysql_result($result,0,0); }
  if($max_messages <= 0 or $max_messages = '') { $max_messages = $new_messages; }
  if ( $new_messages > $max_messages ) { $new_messages = $max_messages; }

  $show_messages = 25;
  if ( $new_messages > $show_messages ) { $show_messages = $new_messages; }

  // Find the message id of the one $show_messages back from the end.
  $sql = sprintf("select id from Chat_messages where room_id=%s and ( post_time >= %s and post_time <= %s ) order by id",quote_smart($_GET['room_id']),quote_smart($open),quote_smart($close));
  $result = mysql_query($sql);
  $total_messages = mysql_num_rows($result);
  $get_message = $total_messages - $show_messages;  
  if ( $get_message <= 0 ) { 
    $get_message = 0; 
	  $first_message = "";
  } else {
    $first_message = '<message id="0">';
    $first_message .= '<user>'.htmlspecialchars('Cassandra Project').'</user>';
	  $first_message .= '<color>'.htmlspecialchars('#ffffff').'</color>';
	  $first_message .= '<bgcolor>'.htmlspecialchars('#000000').'</bgcolor>';
	  $first_message .= '<text>'.htmlspecialchars("This Chat room has been truncated for faster loading.  To see the entire chat click on the 'View Entire Chat' button below.").'</text>';
	  $first_message .= '<time>Now</time>';
	  $first_message .= '</message>';
  }
  $last = "0";
  if ($result) { $last = mysql_result($result,$get_message,0) -1; }
}
	
//Create the XML response.
$xml = '<?xml version="1.0" ?><root>';
//Check to ensure the user is in a chat room.
if(!isset($_GET['room_id'])) {
  $xml .='Your are not currently in a chat session.';
  $xml .= '<message id="0" >';
  $xml .= '<user>Cassandra Project</user>';
  $xml .= '<text>Your are not currently in a chat session.</text>';
  $xml .= '<time>' . date('h:i') . '</time>';
  $xml .= '</message>';
} else {
  $xml .= $first_message;
  $rows = $window === null ? [] : chat_window_messages((int) $_GET['room_id'], $window, (int) $last);
  $day_ago = date('Y-m-d H:i:s', strtotime('-1 day'));
  foreach ( $rows as $row ) {
    // Older than a day: "Dec 9, 05:12 PM", else "05:12 PM". Grey until seen.
    $time = strtotime($row['post_time']);
    $post_time = $row['post_time'] < $day_ago ? date('M j, h:i A', $time) : date('h:i A', $time);
    $bgcolor = $last_view <= $row['post_time'] ? '#ffffff' : '#dddddd';
    $xml .= '<message id="'.$row['id'].'">';
    $xml .= '<user>'.htmlspecialchars($row['name']).'</user>';
    $xml .= '<color>'.htmlspecialchars($row['color']).'</color>';
    $xml .= '<bgcolor>'.htmlspecialchars($bgcolor).'</bgcolor>';
    $xml .= '<text>'.htmlspecialchars($row['message']).'</text>';
    $xml .= '<time>'.$post_time.'</time>';
    $xml .= '</message>';
  }
}
$xml .= '</root>';
print $xml;

//Update last_view to now.
if ( $eye_status == "open" ) {
  $sql = sprintf("update Chat_users set last_view=now() where user_id=%s and room_id=%s",quote_smart($uid),quote_smart($_GET['room_id']));
  $result = mysql_query($sql);
} else {
  $sql = sprintf("update Chat_users set last_view=%s where user_id=%s and room_id=%s",quote_smart($close),quote_smart($uid),quote_smart($_GET['room_id']));
  $result = mysql_query($sql);

}

// chat_user_can_post() and mark_all_read() are in php/chat_rules.php.
?>
