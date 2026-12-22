<?php

include "php/accesscontrol.php";
include_once "php/common.php";

if ( isset($_POST['newPass']) ) {
$current = (string) ($_POST['current'] ?? '');
$new = (string) ($_POST['password1'] ?? '');
if ( $new !== (string) ($_POST['password2'] ?? '') ) {
  error("Passwords do not match, please try again.");
}
$problem = auth_password_problem($new, $username);
if ( $problem !== null ) {
  error($problem);
}
// Someone else at a logged-in browser mustn't be able to lock the owner out.
$check = auth_check_own_password($uid, $current);
if ( $check['status'] === 'throttled' ) {
  error(auth_throttled_message($check['wait']));
}
if ( $check['status'] !== 'ok' ) {
  error("Your current password is wrong, please try again.");
}
$result = db_query("Update Users set password = ? where id = ?", [auth_hash_password($new), $uid]);
// Log out your other browsers and devices; this one stays logged in.
auth_password_changed($uid);
?>
<html>
<head>
<title>Password Changed</title>
</head>
<body>
Password Succesfully Changed.
Return to <a href='index.php'>Main Page</a>
</body>
</html>
<?php
} else {
?>
<html>
<head>
<title>Change Password</title>
</head>
<body>
<center>
<form method='post' action='<?=self_url()?>' ><?=csrf_field()?>
Current Password: <input type='password' name='current' autocomplete='current-password' required /><br />
Please Enter a New Password: <input type='password' name='password1' autocomplete='new-password' minlength='<?=AUTH_PASSWORD_MIN_CHARS?>' required /><br />
Confirm Password: <input type='password' name='password2' autocomplete='new-password' minlength='<?=AUTH_PASSWORD_MIN_CHARS?>' required /><br />
<small>At least <?=AUTH_PASSWORD_MIN_CHARS?> characters, and not your user name.</small><br />
<input type='submit' name='newPass' value=' Change Password ' />
</form>
</center>
</body>
</html>
<?php
}
?>
