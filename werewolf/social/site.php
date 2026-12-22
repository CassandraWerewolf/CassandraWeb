<?php

include_once "../php/accesscontrol.php";
include_once "../php/db.php";
include_once "../menu.php";
include_once "social_functions.php";

dbConnect();

$site_name = urldecode((string) ($_REQUEST['site_name'] ?? ''));
$sql = sprintf("select * from Social_sites where site_name=%s",quote_smart($site_name));
$result = mysql_query($sql);
$site = mysql_fetch_array($result);
if ( ! $site ) {
  social_not_found("There is no site by that name.");
}

?>
<html>
<head>
<title>WW on <?=social_h($site['site_name'])?></title>
<link rel='stylesheet' type='text/css' href='/assets/css/application.css'>
</head>
<body>
<?php print display_menu(); ?>
<div style='padding:10px;'>
<h2>Werewolf Players on
<?=social_site_link($site)?>
</h2>
<?php
$sql_users = sprintf("select * from Social_users, Users where Social_users.user_id = Users.id and site_id=%s order by name",quote_smart($site['id']));
$result_users = mysql_query($sql_users);
if ( mysql_num_rows($result_users) == 0 ) {
  print "There are no users that use this service.";
} else {
  print "<table class='forum_table'>";
  print "<tr><th>Werewolf Player</th><th>".social_h($site['site_name'])." Information</th></tr>";
  while ( $user = mysql_fetch_array($result_users) ) {
    print "<tr>";
    print "<td>".get_player_page($user['id'])."</td>";
    print "<td>".social_user_info($site, (string) $user['user_info'])."</td>";
    print "</tr>";
  }
  print "</table>";
}
?>
</div>
</body>
</html>

