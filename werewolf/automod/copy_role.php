<?php

include_once "../php/accesscontrol.php";
csrf_require(); // changes data on GET: only from Cassy's own links (php/csrf.php)
include_once "../php/db.php";
include_once "../php/permissions.php";

dbConnect();

// Only the template's owner may copy a role, and only while the template is
// in Edit mode (the same time the template page shows the copy icon).
$old_role_id = perm_id($_REQUEST['role_id'] ?? null);
$result = db_query("select r.*, t.owner_id, t.mode from AM_roles r join AM_template t on t.id = r.template_id where r.id = ?", [$old_role_id]);
$roles = $result ? mysql_fetch_array($result) : null;
if ( ! $roles || (int) $roles['owner_id'] !== (int) $uid || $roles['mode'] !== 'Edit' ) {
  error("You can only copy roles in your own template while it is in Edit mode.");
}
$template_id = (int) $roles['template_id'];

$sql = sprintf("insert into AM_roles (id, template_id, role_id, side, game_action, action_desc, group_name, n0_knows, n0_view, view_result, reveal_as, attribute, a_hidden, parity, promotion, promotion_parity, require_role) VALUES ( null, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s )",quote_smart($roles['template_id']),quote_smart($roles['role_id']),quote_smart($roles['side']),quote_smart($roles['game_action']),quote_smart($roles['action_desc']),quote_smart($roles['group_name']),quote_smart($roles['n0_knows']),quote_smart($roles['n0_view']),quote_smart($roles['view_result']),quote_smart($roles['reveal_as']),quote_smart($roles['attribute']),quote_smart($roles['a_hidden']),quote_smart($roles['parity']),quote_smart($roles['promotion']),quote_smart($roles['promotion_parity']),quote_smart($roles['require_role']));
$result = mysql_query($sql);

?>

<html>
<head>
<script language='javascript'>
<!--
location.href='/automod/template/<?=$template_id;?>'
//-->
</script>
</head>
<body>
<a href="/automod/template/<?=$template_id;?>">Go To Template Page</a>
</body>
</html>

