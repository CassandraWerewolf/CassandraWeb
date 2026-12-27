<?php
include_once "../setup.php";

include_once ROOT_PATH . "/php/accesscontrol.php";
include_once "edit_profile_functions.php";
include_once ROOT_PATH . "/php/bgg.php";
include_once ROOT_PATH . "/php/avatar.php";

if ( ! isset($_REQUEST['q']) ) {
clear_editSpace($username);
exit;
}

// Players edit only their own profile, whatever user_id the browser sends.
$id = $uid;

// "Refresh from BGG" (edit_profile.js). A POST, so accesscontrol.php has already
// checked it came from a Cassy page. One refresh a minute per player, so the button
// can't be used to flood BGG. Answers JSON: the message for the edit box and the
// new avatar row.
if ( $_REQUEST['q'] == "avatar_refresh" ) {
  if ( $_SERVER['REQUEST_METHOD'] !== 'POST' ) {
    http_response_code(405);
    exit;
  }
  header('Content-Type: application/json');
  $stamp = sys_get_temp_dir() . '/avatar-refresh-' . (int) $id;
  if ( is_file($stamp) && filemtime($stamp) > time() - 60 ) {
    $status = 'wait';
  } else {
    touch($stamp);
    $result = db_query('select name from Users where id = ?', [$id]);
    $name = $result ? mysqli_fetch_row($result)[0] : '';
    $status = avatar_refresh((int) $id, $name);
  }
  $messages = array(
    'updated' => "Your avatar was updated from BGG.",
    'unchanged' => "Your avatar already matches BGG.",
    'none' => "You don't have an avatar on BGG, so none is shown here.",
    'deleted' => "BGG has no account with your name any more, so your avatar can't be refreshed. "
               . "The last one stays.",
    'error' => "BGG couldn't be reached just now. Please try again later.",
    'wait' => "Please wait a minute before refreshing again.",
  );
  print json_encode(array(
    'message' => htmlspecialchars($messages[$status]) . "<br />" . avatar_edit_box($id),
    'row' => show_field($id, 'avatar'),
  ));
  exit;
}

$field = $_REQUEST['field'];
// $field is used as a column name in SQL, so only allow known Bio columns.
$allowed_fields = array('avatar', 'max_messages', 'rl_name', 'location', 'Nemesis',
  'mbti', 'email_addr', 'chat_color', 'name_origin', 'free_hours', 'job', 'family',
  'religion', 'comments', 'b_date', 'gender', 'time_zone', 'twitter_name');
if ( ! in_array($field, $allowed_fields, true) ) {
  http_response_code(400);
  exit("Unknown profile field.");
}
$sql = "show full columns from Bio";
$result = mysql_query($sql);
while ( $bio = mysql_fetch_array($result) ) {
  $comment[$bio['Field']] = $bio['Comment'];
}


if ( $_REQUEST['q'] == "edit" ) {
  if ( $field == "avatar" ) {
    print avatar_edit_box($id);
    exit;
  }
  print "Please enter your ".$comment[$field].".<br />\n";
  print "<form name='edit_form'>\n";
  print "<input type='hidden' name='field' value='$field' />\n";
  $sql_field = sprintf("select %s from Bio where user_id=%s",$field,quote_smart($id));
  $result_field = mysql_query($sql_field);
  $value = mysql_result($result_field,0,0);
  switch ( $field ) {
  case 'max_messages':
    print "<input type='text' size='6' name='$field' value='$value' />\n";
  break;
  case 'rl_name':
  case 'location':
  case 'Nemesis':
  case 'mbti':
  case 'email_addr':
    print "<input type='text' size='36' name='$field' value='$value' />\n";
  break;
  case 'chat_color':
    print "<input type='text' size='8' name='$field' value='$value' /><a href='#' onClick='cp.select(document.edit_form.$field,\"pick\"); return false;' name='pick' id='pick'><img src='/images/color_pick.gif' border='0' /></a>\n";
  break;
  case 'name_origin':
  case 'free_hours':
  case 'job':
  case 'family':
  case 'religion':
  case 'comments':
    print "<textarea cols='50' rows='6' name='$field' >$value</textarea>\n";
  break;
  case 'b_date':
    if ( $value == "" ) { $value = "yyyy-mm-dd"; }
    print "<input type='text' size='10' name='$field' value='$value' />\n";
  break;
  case 'gender':
	$select_m = "";
	$select_f = "";
	if ( $value == "M" ) { $select_m = "selected"; } 
	if ( $value == "F" ) { $select_f = "selected"; } 
    print "<select name='$field'><option value='' /><option $select_m value='M' />M<option $select_f value='F' />F</select>\n";
  break;
  case 'time_zone':
    print "<select name='$field'><option value=''/>\n";
    $sql_tz = "select zone, concat('(GMT',if(GMT>0,' +',''),if(GMT=0,'',concat(if(GMT<0,' ',''),GMT)),') ',description) as text from Timezones order by zone DESC";
    $result_tz = mysql_query($sql_tz);
    while ( $tz = mysql_fetch_array($result_tz) ) {
	  $selected = "";
	  if ( $tz['zone'] == $value ) { $selected = "selected"; }
      print "<option $selected value='".$tz['zone']."' />".$tz['text']."\n";
    }
    print "</select>\n";
  break;
  case 'twitter_name':
    print "<input type='text' size='50' name='$field' value='$value' />\n";
  break;
  }
  print "<br /><input type='button' name='submit' value='submit' onClick='submit_field()' />\n";
  print "</form>\n";
} else if ( $_REQUEST['q'] == "submit" ) {
  csrf_require(); // changes data on GET: only from Cassy's own links or scripts (php/csrf.php)
  // The avatar is never typed in: it comes only from BGG (q=avatar_refresh above).
  // Its value names a file, so a typed one could inject script into the profile page.
  if ( $field == "avatar" ) {
    http_response_code(400);
    exit("The avatar comes from BGG: use Refresh from BGG.");
  }
  $_REQUEST['value'] = safe_html($_REQUEST['value'],"<img><object><param><embed><a>");
  $sql = sprintf("update Bio set %s = %s where user_id=%s",$field,quote_smart($_REQUEST['value']),quote_smart($id));
  $result = mysql_query($sql);
  print show_field($id,$field);
}
?>
