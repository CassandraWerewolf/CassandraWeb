<?php

include "php/accesscontrol.php";
include_once "php/common.php";

if ( isset($_POST['newPass']) ) {
if ( $_POST['password1'] != $_POST['password2'] ) {
  error("Passwords do not match, please try again.");
}
$result = db_query("Update Users set password = MD5(?) where id = ?", [(string) $_POST['password1'], $uid]);
$_SESSION['pwd'] = $_POST['password1'];
if ( isset($_COOKIE['cassy_pwd']) ) { $_COOKIE['cassy_pwd'] = $_POST['password1']; }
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
<form method='post' action='<?=htmlspecialchars($_SERVER['PHP_SELF'], ENT_QUOTES)?>' >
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
