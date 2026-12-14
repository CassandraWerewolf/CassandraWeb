<?php

include "php/accesscontrol.php";
include_once "php/common.php";

if ( isset($_POST['newPass']) ) {
if ( $_POST['password1'] != $_POST['password2'] ) {
  error("Passwords do not match, please try again.");
}
$result = db_query("Update Users set password = ? where id = ?", [auth_hash_password((string) $_POST['password1']), $uid]);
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
Please Enter a New Password: <input type='password' name='password1' /><br />
Confirm Password: <input type='password' name='password2' /><br />
<input type='submit' name='newPass' value=' Change Password ' />
</form>
</center>
</body>
</html>
<?php
}
?>
