<?php

include_once "../php/accesscontrol.php";
include_once "../php/db.php";
include_once "../php/bgg.php";
include_once "../php/common.php";
include_once "../menu.php";
include_once "social_functions.php";

$cache = init_cache();

dbConnect();

$sql = sprintf("select name, id from Users where name=%s",quote_smart((string) ($_REQUEST['username'] ?? '')));
$result = mysql_query($sql);
$user = mysql_fetch_array($result);
if ( ! $user ) {
  social_not_found("There is no player by that name.");
}

#checkLevel($level,1);

?>
<html>
<head>
<title> <?=social_h($user['name'])?> and Social Networks</title>
<link rel='stylesheet' type='text/css' href='/assets/css/application.css'>
</head>
<body>
<?php display_menu(); ?>
<div style='padding:10px;'>
<h1>Where else you can find <?=social_h($user['name'])?></h1>
<table class='forum_table'>
<tr><th>Type</th><th>Site</th><th><?=social_h($user['name'])?>'s Info</th></tr>
<?php
$sql = sprintf("select * from Social_sites, Social_users where Social_sites.id=Social_users.site_id and Social_users.user_id=%s order by category, site_name",quote_smart($user['id']));
$result = mysql_query($sql);
while ( $site = mysql_fetch_array($result) ) {
  print "<tr>";
  print "<td>".social_h($site['category'])."</td>";
  print "<td>".social_site_link($site)."</td>";
  print "<td>".social_user_info($site, (string) $site['user_info'])."</td>";
  print "</tr>";
}
?>
</table>
<?php
if ( $user['id'] == $uid ) {
?>
Go to <a href='/social'>the full list</a> to add new information.
<?php
}
?>
<br />
<h5>Please <a mailto='cassandrap.project@gmail.com'>let us know</a> if any of the links don't work properly.</h5>
</div>
</body>
</html>
