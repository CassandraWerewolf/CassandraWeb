<?php // common.php

include_once "db.php";
require_once __DIR__ . "/escape.php";  // self_url() and js_value(), kept there so php/remote_call.php can load them alone
dbConnect();

// The page cache. Its folder is shared by all web replicas in production (volume
// page_cache in docker-compose.prod.yml), so removing an entry clears it everywhere.
function init_cache($dir='/var/cache/cassy-pages/')
{
	require_once 'Cache/Lite.php';

	$options = array(
    	'cacheDir' => $dir,
    	'lifeTime' => 86400,
    	'writeControl' => false,
    	'fileNameProtection' => false,
    	'readControl' => false,
    	'hashedDirectoryLevel' => 1,
	    'hashedDirectoryUmask' => 0770
	);

	$cache = new Cache_Lite($options);

	return($cache);
}

function error($msg) {
?>
<html>
<head>
<script language='Javascript'>
<!--
alert (<?=js_value((string) $msg)?>);
history.back();
//-->
</script>
</head>
<body></body>
</html>
<?php 
exit;
}
function get_player_page($player,$profile=true) {
  // $player can be a name or an user_id.
  if ( is_numeric($player) and $player > 0) {
    $sql = sprintf("select name from Users where id=%s",quote_smart($player));
    $result = mysql_query($sql);
   	$player = mysql_result($result,0,0);
  }
  $output = "";
  if ( $profile ) {
    $output .= get_profile_page($player,true);
	$output .= " ";
  }
  $output .= "<a href='/player/$player'>$player</a>";

  return $output;
}
function get_profile_page($player,$icon=false) {
  // $player can be a name or an user_id.
  if ( is_numeric($player) ) {
    $id = $player;
    $sql = sprintf("select name from Users where id=%s",quote_smart($player));
    $result = mysql_query($sql);
    $player = mysql_result($result,0,0);
  } else {
    $sql = sprintf("select id from Users where name=%s",quote_smart($player));
	$result = mysql_query($sql);
	$id = mysql_result($result,0,0);
  }
  $sql = sprintf("select * from Bio where user_id=%s",quote_smart($id));
  $result = mysql_query($sql);
  $count = mysql_num_rows($result);
  if ( $count == 1 ) {
    if ( $icon ) {
      $output = "<a href='/profile/$player'><img src='/images/camera-photo.png' style='border:0' alt='View Player Profile' /></a>";
    } else {
      $output = "<a href='/profile/$player'>$player</a>";
    }
  } else {
    if ( $icon ) {
	  $output  = "";
	} else {
	  $output = $player;
	}
  }

  return $output;
}
function get_game($game_id,$parameters="title"){
  global $uid;
# This function can take a string list of paramters to describe how and what should be displayed.  The game will be displayed in the order the parameters are given.  The available parambters are:
# num : Displayes the game number with a ) after it.
# title : Displays the game title as a link to the game page.
# complex: Displays a small icon of the games complexity.
# full: Displayes (number of players/Max num of players)
# post: Displays (#of post) as a link to the full cassandra files page.
# mod: Displays (list of moderators) where they are links to the players stats page.
# mod_np: Displays list of moderators where they are links to the players stats page.
# in: Displays an icon if the person viewing the page in the game (Game_users_all)
# chat: Displays an icon if the person viewing the page has a new message in a chat room for that game.
# repl: Displays and icon if the game needs a replacement player.
# 
  $parms = explode(", ",$parameters);
  $sql = sprintf("select * from Games where id=%s",quote_smart($game_id));
  $result = mysql_query($sql);
  $game = mysql_fetch_array($result);
  $output = "";
  foreach ( $parms as $parm) {
  switch($parm){
    case "num":
	  if ( !is_numeric($game['number']) ) { $game['number'] = "*"; }
	  $output .= $game['number'].") ";
	break;
	case "title":
    if ($game['thread_id'] == null) { 
      $output .= $game['title']; 
    } else {
      $output .= "<a href='/game/".$game['thread_id']."'>".$game['title']."</a> ";
    }
	break;
	case "complex":
	  if ( $game['complex'] != "" ) {
        $output .= "<img src='/images/".$game['complex']."_small.png' /> ";
	  }
	break;
	case "full":
	  $sql = sprintf("select count(*) from Players where game_id=%s",quote_smart($game_id));
	  $result = mysql_query($sql);
	  $num_players = mysql_result($result,0,0);
	  $full = "$num_players/".$game['max_players'];
	  if ( $num_players == $game['max_players'] ) { $full = "Full/$num_players"; }
	  $output .= "($full) ";
	break;
	case "post":
	  $sql = sprintf("select count(*) from Posts where game_id=%s",quote_smart($game_id));
	  $result = mysql_query($sql);
	  $num_posts = mysql_result($result,0,0);
	  $output .= "<a href='/game/".$game['thread_id']."/all'>($num_posts posts)</a> ";
	break;
	case "mod":
	case "mod_np":
	  $sql = sprintf("select name from Users, Moderators where Users.id=Moderators.user_id and game_id=%s order by name",quote_smart($game_id));
	  $result = mysql_query($sql);
	  $mod_num = mysql_num_rows($result);
	  $count = 0;
	  $modlist = "";
	  while ( $mod = mysql_fetch_array($result) ) {
	    if ( $count == 0  && $parm != "mod_np" ) $modlist = "(";
	    if ( $count != 0  ) $modlist .= ", ";
		$modlist .= get_player_page($mod['name'],false);
	    $count++;
	    if ( $count == $mod_num && $parm != "mod_np" ) $modlist .= ")";
	  }
      $output .= $modlist." ";
	break;
	case "in":
	  if ( isset($uid) ) {
	    $sql = sprintf("select * from Users_game_all where game_id=%s and user_id=%s",quote_smart($game_id),quote_smart($uid));
	    $result = mysql_query($sql);
	    if ( mysql_num_rows($result) != 0 ) {
          $output .= "<img src='/images/calendar.png' /> ";
	    }
	  }
	break;
	case "chat":
	  if ( isset($uid) ) {
        #$sql = sprintf("select count(*) from Chat_users, Chat_rooms, Chat_messages where Chat_users.room_id=Chat_rooms.id and Chat_rooms.id=Chat_messages.room_id and Chat_messages.post_time >= Chat_users.last_view and Chat_messages.post_time > Chat_users.open and Chat_messages.post_time < if(Chat_users.close is null, now(), Chat_users.close) and Chat_rooms.game_id=%s and Chat_users.user_id=%s",quote_smart($game_id),quote_smart($uid));
        $sql = sprintf("select null from Games, Chat_users, Chat_rooms, Chat_messages where Chat_users.room_id=Chat_rooms.id and Chat_rooms.id=Chat_messages.room_id and Chat_messages.post_time >= Chat_users.last_view and Chat_messages.post_time > Chat_users.open and Chat_messages.post_time < if(Chat_users.close is null, now(), Chat_users.close) and Chat_rooms.game_id=%s and Games.id=Chat_rooms.game_id and Games.status ='In Progress' and Chat_users.user_id=%s limit 1",quote_smart($game_id),quote_smart($uid));
		$result = mysql_query($sql);
		if ( mysql_num_rows($result) == 1 ) {
          $output .= "<a href='/game/".$game['thread_id']."/chat'>";
		  $output .= "<img src='/images/new_message.png' border='0'/></a>";
		}
	  }
	break;
	case "repl":
	  $sql = sprintf("select * from Players where game_id=%s and need_replace is not null",quote_smart($game_id));
	  $result = mysql_query($sql);
	  if ( mysql_num_rows($result) > 0 ) {
        $output .= "<img src='/images/i_replace.png' border='0'/>";
	  }
	break;
  }
  }
  return $output;
}

function time_dropdown_old($name,$select='') {
  $output = "<select name='$name' id='$name' >\n";
  $selected = "";
  if ( $select == "") { 
    $selected = "selected='selected'"; 
    $select = 24;
  }
  $output .= "<option value='' $selected >None</option>\n";
  $m[0] = "am";
  $m[1] = "pm";
  for ( $i=0;$i<2;$i++ ) {
    for ( $j=0;$j<12;$j++ ) {
      $value = $j+($i*12);
      $v = $j;
      if ( $j == 0 ) { $v = 12; }
      $text = $v.":00 ".$m[$i];
	  $selected = "";
  if ( $select == $value ) { $selected = "selected='selected'"; }
      $output .= "<option value='$value' $selected>$text</option>\n";
    }
  }
  $output .= "</select>";

  return $output;
}

function time_dropdown_js($name='') {
  # If the time_dropdown is going to be used in ajax, this must be called first 
  if ( $name == "" ) {
    # one code for all dropdown on the page
    $title = "time_dropdown";
    $input = "name";
    $name = "name";
    $nhr = "name+'_hr'";
    $nmin = "name+'_min'";
    $nm = "name+'_m'";
  } else {
    # one code for each dropdown
    $title = $name;
    $input = '';
    $nhr = "'".$name."_hr'";
    $nmin = "'".$name."_min'";
    $nm = "'".$name."_m'";
    $name = "'".$name."'";
  }
  $js = "<script language='javascript'>\n";
  $js .= "<!--//\n";
#$js .= "alert('test')\n";
  $js .= "function set_$title($input) {\n";
#$js .= "alert('set_$title($input)')\n";
  $js .= "  hr = document.getElementById($nhr).value\n";
  $js .= "  min = document.getElementById($nmin).value\n";
  $js .= "  m = null\n";
  $js .= "if ( document.getElementById($nm) != null ) {\n";
  $js .= "  m = document.getElementById($nm).value\n";
  $js .= "}\n";
  $js .= "  if ( m == 'am' ) {\n";
  $js .= "    if ( hr == 12 ) { hr = 00 }\n";
  $js .= "  } else if ( m == 'pm' ) {\n";
  $js .= "    hr = parseInt(hr) + 12\n";
  $js .= "    if ( hr == 24 ) { hr = 12 }\n";
  $js .= "  }\n";
  $js .= "  v = hr+':'+min\n";
  $js .= "  document.getElementById($name).value = v\n";
#$js .= "  alert(document.getElementById($name).value)\n";
  $js .= "}\n";
  $js .= "//-->\n";
  $js .= "</script>\n";

  return $js;

}
function time_dropdown($name,$select="0:00",$mil_time=false,$need_js=true) {
  # The select value must be in 24hr time, but the display will only 
  # be in 24hr/military time if mil_time is set to true - ie removes the am/pm
  # dropdown option.
  # Needing the js is default so you don't have to remember to call 
  # time_dropdwon_js seperately.  But if putting a dropdown in an ajax call you
  # will need to call it outside of the ajax and then set need_js to false.
  list($s_hr,$s_min) = explode(":",$select);
  $s_m = "am";
  if ( $s_hr >= 12 ) { $s_m = "pm"; }
  if ( ! $mil_time ) {
    if ( $s_hr == 0 ) { $s_hr = 12;}
    if ( $s_hr > 12 ) { $s_hr = $s_hr - 12; }
  }
  $js = "";
  if ($need_js) { 
    $js = time_dropdown_js($name); 
    $onChange = "onChange='set_$name()'";
  } else {
    $onChange = "onChange='set_time_dropdown(\"$name\")'";
  }
  $output = "<input type='hidden' name='$name' value='$select' id='$name' />\n";
  $end = 12;
  if ( $mil_time ) { $end = 24; }
  for ( $i=0;$i<$end;$i++ ) {
    $v = $i;
    if ( !$mil_time ) {if ( $v == 0 ) { $v = 12; }}
    $hrs["$v"] = "$v";
  }
  for ( $i=0;$i<60;$i++ ) {
    $v = $i;
    if ( $v < 10 ) { $v = "0".$v; }
    $mins["$v"] = "$v";
  }
  $ms = array ("am" => "am", "pm" => "pm");

  $output .= create_dropdown($name."_hr",$s_hr,$hrs,$onChange);
  $output .= ":";
  $output .= create_dropdown($name."_min",$s_min,$mins,$onChange);
  if ( ! $mil_time) {
    $output .= create_dropdown($name."_m",$s_m,$ms,$onChange);
  }

  return $output.$js;
}

function time_24($hour,$min="00") {
  // Numbers only: the hour and minute can come straight from a form.
  $hour = (int) $hour;
  $min = sprintf('%02d', (int) $min);
  if ( $hour == 0 ) {
    return "12:{$min}am";
  }
  if ( $hour < 12 ) {
    return "$hour:{$min}am";
  }
  if ( $hour == 12 ) {
    return "$hour:{$min}pm";
  }
  if ( $hour > 12 ) {
    $hour-=12;
    return "$hour:{$min}pm";
  }
}

function is_moderator($user_id,$game_id) {
  $sql = sprintf("Select * from Moderators where user_id=%s and game_id=%s",quote_smart($user_id),quote_smart($game_id));
  $result=mysql_query($sql);
  $row_count = mysql_num_rows($result);
  $moderator = false;
  if ( $row_count == 1 ) $moderator = true;
  
  return $moderator;
}

function is_player($user_id,$game_id) {
  $sql = sprintf("Select * from Players where user_id=%s and game_id=%s",quote_smart($user_id),quote_smart($game_id));
  $result=mysql_query($sql);
  $row_count = mysql_num_rows($result);
  $isplayer = false;
  if ( $row_count == 1 ) $isplayer = true;

  return $isplayer;
}

// A player's own comment on a game lives in Players.user_comment, or in
// Replacements.rep_comment for a slot they replaced into. A user can hold
// two slots in one game (their own and one they replaced into), each with
// its own comment; the slot is named by its original player's id.
// Always pass the logged-in $uid as $user_id, never an id sent by the browser.
// $original_id may come from the browser: it only picks among the user's
// own slots. With no $original_id, the user's own Players slot is preferred.
// Returns the slot's original player id, or null if it isn't the user's.
function own_game_comment_slot($user_id, $game_id, $original_id = null) {
  if ( $original_id === null ) {
    $result = db_query("select original_id from Players_all where user_id=? and game_id=? order by `type`='replacement' limit 1", [$user_id, $game_id]);
  } else {
    $result = db_query("select original_id from Players_all where user_id=? and game_id=? and original_id=? limit 1", [$user_id, $game_id, $original_id]);
  }
  if ( ! $result || mysql_num_rows($result) == 0 ) {
    return null;
  }
  return (int) mysql_result($result,0,0);
}

// Returns the user's own comment for that slot ('' if none yet),
// or null if the slot isn't theirs.
function get_own_game_comment($user_id, $game_id, $original_id = null) {
  $slot = own_game_comment_slot($user_id, $game_id, $original_id);
  if ( $slot === null ) {
    return null;
  }
  if ( $slot == $user_id ) {
    $result = db_query("select user_comment from Players where user_id=? and game_id=?", [$user_id, $game_id]);
  } else {
    $result = db_query("select rep_comment from Replacements where user_id=? and replace_id=? and game_id=?", [$slot, $user_id, $game_id]);
  }
  if ( ! $result || mysql_num_rows($result) == 0 ) {
    return '';
  }
  return (string) mysql_result($result,0,0);
}

// Saves the user's own comment for that slot. Returns false if the slot
// isn't theirs or the update failed.
function set_own_game_comment($user_id, $game_id, $comment, $original_id = null) {
  $slot = own_game_comment_slot($user_id, $game_id, $original_id);
  if ( $slot === null ) {
    return false;
  }
  if ( $slot == $user_id ) {
    return (bool) db_query("update Players set user_comment=? where user_id=? and game_id=?", [$comment, $user_id, $game_id]);
  }
  return (bool) db_query("update Replacements set rep_comment=? where user_id=? and replace_id=? and game_id=?", [$comment, $slot, $user_id, $game_id]);
}

// The user id of whoever holds a seat now. A seat is named by its original
// player (Players.user_id); each Replacements row hands it to someone new,
// so the latest row wins, or the original player if there is none.
// Each new Replacements row gets a higher id, so the highest id is the
// seat's current holder.
function current_seat_occupant($game_id, $original_id) {
  $result = db_query("select replace_id from Replacements where game_id=? and user_id=? order by id desc limit 1", [$game_id, $original_id]);
  if ( $result && mysql_num_rows($result) > 0 ) {
    return (int) mysql_result($result,0,0);
  }
  return (int) $original_id;
}

function get_enum_array($field,$table) {
  $sql = "show columns from $table where field='$field'";
  $result = mysql_query($sql);
  while ($row=mysql_fetch_row($result)) {
    foreach(explode("','",substr($row[1],6,-2)) as $v) {
	  $enum_array[$v] = $v;
	}
  }

  return $enum_array;
}

function create_dropdown($name,$selected,$list,$extra="",$multiple=false) {
  $output = "<select id='$name' name='$name' $extra ";
  if ( $multiple ) { $output .= "multiple='multiple' "; }
  $output .= ">\n";
  foreach ( $list as $value => $display ) {
    $s = "";
	if ( is_array($selected) ) {
	  if( in_array($value,$selected) ) { $s = "selected='selected'"; }
	} else {
	  if( $value == $selected ) { $s = "selected='selected'"; }
	}
	$output .= "<option $s value='$value'>$display</option>\n";
  }
  $output .= "</select>\n";

  return $output;
}

/**
 * Clean HTML that a user typed, keeping only harmless formatting.
 *
 * Allowed everywhere: b, i, u, br, font, color, hr, ul, ol, li, strike. A caller
 * may allow more tags with $tags, e.g. "<a>" or "<lynch><night>".
 *
 * The text is read with PHP's HTML5 parser, the same way a browser reads it, so
 * tricks that fool pattern matching don't work. Then:
 *   - script, style, svg, object, embed and similar are removed with everything inside;
 *     <object>, <param> and <embed> (Flash) are never allowed, even if a caller asks;
 *   - any other tag that isn't allowed is removed but its text is kept (as strip_tags did);
 *   - comments are removed;
 *   - an allowed tag keeps only title (hover text) and the attributes in
 *     SAFE_HTML_ATTRIBUTES; a link or image keeps its address only when it is
 *     http, https, mailto (links only) or relative;
 *   - an <iframe>, where allowed, must be a Google Calendar embed, or it is removed.
 * Text without a "<" can't hold a tag and is returned unchanged.
 */
const SAFE_HTML_BASE_TAGS = ['b', 'i', 'u', 'br', 'font', 'color', 'hr', 'ul', 'ol', 'li', 'strike'];
const SAFE_HTML_DROP_WITH_CONTENT = ['script', 'style', 'template', 'svg', 'math', 'object', 'embed', 'param',
  'applet', 'iframe', 'frame', 'frameset', 'noscript', 'base', 'link', 'meta', 'title', 'head'];
const SAFE_HTML_ATTRIBUTES = [
  'a'      => ['href', 'target'],
  'img'    => ['src', 'alt', 'width', 'height'],
  'font'   => ['color', 'size', 'face'],
  'iframe' => ['src', 'width', 'height', 'frameborder', 'scrolling'],
];

function safe_html($text,$tags='') {
  $text = (string) $text;
  if ( strpos($text, '<') === false ) {
    return $text !== '' ? $text : " ";
  }
  $allowed = SAFE_HTML_BASE_TAGS;
  preg_match_all('/<([a-z][a-z0-9]*)>/i', (string) $tags, $m);
  foreach ( $m[1] as $tag ) {
    $allowed[] = strtolower($tag);
  }
  $allowed = array_diff(array_unique($allowed), ['object', 'param', 'embed']);

  $doc = Dom\HTMLDocument::createFromString('<!DOCTYPE html><html><body></body></html>', LIBXML_NOERROR, 'UTF-8');
  $body = $doc->body;
  $body->innerHTML = $text;
  safe_html_clean($body, $allowed);
  $safe_text = $body->innerHTML;

  return $safe_text !== '' ? $safe_text : " ";
}

/** Clean the children of $parent in place. See safe_html(). */
function safe_html_clean(Dom\Node $parent, array $allowed): void {
  foreach ( iterator_to_array($parent->childNodes) as $node ) {
    if ( $node instanceof Dom\Text ) {
      continue;
    }
    if ( ! $node instanceof Dom\Element ) {
      $node->remove(); // comments and anything else that isn't an element or text
      continue;
    }
    $name = strtolower($node->localName);
    $is_html = $node->namespaceURI === 'http://www.w3.org/1999/xhtml';
    if ( $name === 'iframe' && $is_html && in_array('iframe', $allowed, true) && safe_html_calendar_src($node->getAttribute('src') ?? '') ) {
      // An allowed Google Calendar embed: keep it, attributes checked below.
    } elseif ( ! $is_html || in_array($name, SAFE_HTML_DROP_WITH_CONTENT, true) ) {
      $node->remove();
      continue;
    } elseif ( ! in_array($name, $allowed, true) ) {
      safe_html_clean($node, $allowed);
      while ( $node->firstChild ) {
        $parent->insertBefore($node->firstChild, $node);
      }
      $node->remove();
      continue;
    }
    $keep = array_merge(['title'], SAFE_HTML_ATTRIBUTES[$name] ?? []); // title: hover text, on any allowed tag
    foreach ( iterator_to_array($node->attributes) as $attr ) {
      $attr_name = strtolower($attr->name);
      $value = $attr->value;
      $ok = in_array($attr_name, $keep, true) && match ($attr_name) {
        'href'   => safe_html_url($value, ['http', 'https', 'mailto']),
        'src'    => $name === 'iframe' ? safe_html_calendar_src($value) : safe_html_url($value, ['http', 'https']),
        'target' => in_array($value, ['_blank', '_new'], true),
        'color'  => (bool) preg_match('/^#?[a-z0-9]{1,20}$/i', $value),
        'size'   => (bool) preg_match('/^[+-]?[0-9]$/', $value),
        'face'   => (bool) preg_match('/^[a-z0-9 ,\'-]{1,100}$/i', $value),
        'width', 'height' => (bool) preg_match('/^[0-9]{1,5}%?$/', $value),
        'frameborder' => (bool) preg_match('/^[01]$/', $value),
        'scrolling'   => in_array(strtolower($value), ['yes', 'no', 'auto'], true),
        default  => true, // title, alt: plain text, the serializer escapes it
      };
      if ( ! $ok ) {
        $node->removeAttribute($attr->name);
      }
    }
    if ( $name === 'a' && $node->hasAttribute('target') ) {
      $node->setAttribute('rel', 'noopener noreferrer');
    }
    safe_html_clean($node, $allowed);
  }
}

/**
 * Is $url safe to link to: one of $schemes, or relative? Browsers ignore spaces
 * and control characters in a scheme ("java\tscript:"), so they're removed first.
 */
function safe_html_url(string $url, array $schemes): bool {
  $plain = preg_replace('/[\x00-\x20\x7f]+/', '', $url);
  if ( preg_match('/^([a-z][a-z0-9+.\-]*):/i', $plain, $m) ) {
    return in_array(strtolower($m[1]), $schemes, true);
  }
  return true;
}

/** Is $src a Google Calendar embed (the only iframe the calendar guide allows)? */
function safe_html_calendar_src(string $src): bool {
  return (bool) preg_match('#^(https?:)?//(www\.google\.com/calendar/|calendar\.google\.com/calendar/)#i', trim($src));
}

function page_header($title,$extra="") {
  $output  = "<html><head>\n";
  $output .= "<title>$title</title>\n";
  $output .= "<link rel='stylesheet' type='text/css' href='/assets/css/application.css'>\n";
  $output .= $extra;
  $output .= "</head>\n";
  $output .= "<body>\n";
  $output .= display_menu();
  $output .= "<div style='padding:10px;'>\n";

  return $output;
}

// The page for a game link whose BGG thread has no game: the game was
// deleted, or the link is wrong. Sends HTTP 404 and ends the request.
// (Carrying on with game id 0 listed orphan rows as the game's moderators.)
function game_not_found_page($thread_id) {
  http_response_code(404);
  $thread = ctype_digit((string) $thread_id) ? " for BGG thread ".htmlspecialchars((string) $thread_id, ENT_QUOTES) : "";
  print "<html><head>\n";
  print "<title>Game not found</title>\n";
  print "<link rel='stylesheet' type='text/css' href='/assets/css/application.css'>\n";
  print "</head>\n<body>\n";
  display_menu();
  print "<div style='padding:10px;'>\n";
  print "<h1>Game not found</h1>\n";
  print "<p>There is no game$thread. It may have been deleted, or the link may be wrong.</p>\n";
  print "<p><a href='/'>Go to the home page</a></p>\n";
  print "</div>\n</body></html>\n";
  exit;
}

// The page for a player link whose name has no Cassandra account (or no
// name at all). Sends HTTP 404 and ends the request.
// (Carrying on with user id 0 drew an empty stats page for any made-up name.)
function player_not_found_page($name) {
  http_response_code(404);
  $name = trim((string) $name);
  print "<html><head>\n";
  print "<title>Player not found</title>\n";
  print "<link rel='stylesheet' type='text/css' href='/assets/css/application.css'>\n";
  print "</head>\n<body>\n";
  display_menu();
  print "<div style='padding:10px;'>\n";
  print "<h1>Player not found</h1>\n";
  if ( $name === "" ) {
    print "<p>No player name was given. The link may be wrong.</p>\n";
  } else {
    print "<p>There's no player named &quot;".htmlspecialchars($name, ENT_QUOTES)."&quot; on Cassandra. Check the spelling, or the link may be wrong.</p>\n";
  }
  print "<p><a href='/'>Go to the home page</a></p>\n";
  print "</div>\n</body></html>\n";
  exit;
}

// Everyone who was in a finished game with this player (the player too), with the
// number of such games: a list of [id, name, num] rows, most games first.
// Used by the player stats page and the "has played with" page.
// Two steps on purpose: Players_all is a UNION view, so with the game ids in a
// subquery MariaDB built the whole view (~45k rows) and then checked every row,
// about 490k row reads per page. Given a list of numbers, it filters inside the view.
function played_with_counts(int $user_id): array {
  $game_ids = [];
  $result = db_query("select g.id from Players p, Games g where p.game_id=g.id and g.status='Finished' and p.user_id=? union select g.id from Replacements r, Games g where r.game_id=g.id and g.status='Finished' and r.replace_id=?", [$user_id, $user_id]);
  while ( $result && ($row = mysql_fetch_row($result)) ) {
    $game_ids[] = (int) $row[0];
  }
  if ( ! $game_ids ) {
    return [];
  }
  $rows = [];
  $result = db_query("select u.id, u.name, count(*) as num from Players_all p, Users u where p.user_id=u.id and p.game_id in (".implode(',', $game_ids).") group by u.id order by num desc, u.name");
  while ( $result && ($row = mysql_fetch_row($result)) ) {
    $rows[] = $row;
  }
  return $rows;
}

function page_footer($extra="") {
  $output = "</div>\n";
  $output .= $extra;
  $output .= "</body></html>\n";

  return $output;
}

function run_asynch($path) {
    $WshShell = new COM("WScript.Shell");
    $oExec = $WshShell->Run(addslashes($path), 7, false);
    unset($WshShell,$oExec);
}

?>
