<?php // accesscontrol.php
// Every logged-in page includes this. The login rules live in auth.php; this
// file only decides what to show: the page itself, the login form, "Access
// Denied", or the blocked page. Afterwards $uid, $username and $level are set.

// index.php starts the session itself before including this file.
if ( session_status() !== PHP_SESSION_ACTIVE ) {
  session_start();
}

include_once 'common.php';
include_once 'db.php';
include_once 'auth.php';
include_once 'mobile_device_detect.php';

dbConnect();

$_SESSION['url'] = $_SERVER['REQUEST_URI'];

function access_login_form(): never {
?>
<html>
<head>
<title>Cassandra Werewolf Login Page</title>
</head>
<body>
<center>
<h1>Login Required</h1>
Cookies must be enabled for the login to work.
<form name='login_cassy' method='post' action='<?=self_url()?>'>
<table border='0'>
<tr><td>User Name:</td><td><input type='text' name="uname" /></td></tr>
<tr><td>Password:</td><td><input type='password' name='pwd' /></td></tr>
<tr><td colspan='2'><input type='checkbox' name='remember'>Permanent Login (less secure)</td></tr>
<tr><td colspan='2' align='center'><input type='submit' name='login' value='Log In' /></td></tr>
</table>
<p>You must log in to access this area of the site.<br />  If you do not have a password or have forgotten your<br /> password please <a href='/signup.php'>request a password</a> for instant access.</p>
</form>
</center>
</body>
</html>
<?php
exit;
}

// Wrong password or unknown user: the same page for both.
function access_denied(): never {
?>
<html>
<head>
<title>Access Denied</title>
</head>
<body>
<h1>Access Denied</h1>
<p>Your user ID or password is incorrect, or you are not registered user on this site.  You can either <a href='<?=self_url()?>'>try again</a> or <a href='signup.php'>request a (new) password</a>.</p>
</body>
</html>
<?php
exit;
}

function access_blocked(): never {
?>

<html>
<head>
<script language='javascript'>
<!--
<?php
if ( $_SERVER['PHP_SELF'] != 'logout.php') {
print " alert('This user id has been blocked from the Cassandra System')\n\n";
}
?>
location.href='/logout.php'
//-->
</script>
</head>
<body>
<p>Return to <a href='/logout.php'>log out</a></p>
</body>
</html>
<?php
// Stop here: the redirect above only works in a browser that runs JavaScript.
exit;
}

if ( isset($_POST['login']) ) {
  $login = auth_attempt_login(
    (string) ($_POST['uname'] ?? ''),
    (string) ($_POST['pwd'] ?? ''),
    ($_POST['remember'] ?? '') == "on",
  );
  if ( $login['status'] === 'bad_credentials' ) {
    access_denied();
  }
  if ( $login['status'] === 'blocked' ) {
    access_blocked();
  }
}

$user = auth_current_user();
if ( $user === null ) {
  access_login_form();
}
// Blocked after logging in (an admin set level 0): log out and say so.
if ( $user['level'] === '0' ) {
  auth_logout();
  access_blocked();
}

$uid = $user['id'];
$username = $user['name'];
$level = $user['level'];
// Still read directly by index.php, schedule_a_game.php, create_a_game.php and
// src/Games/Games.php.
$_SESSION['uid'] = $uid;

function checkLevel($level,$num) {
if ( $level <= 0 || $level > $num ) {
?>
<html>
<head>
<title>Pemission Denied</title>
</head>
<body>
<p>You do not have high enough clearence level to access this page.</p>
</body>
</html>
<?php
exit;
}
}

function upgrading() {
global $level;
if ( $level <= 0 || $level > 1 ) {
?>
<html>
<head>
<title>Page being Upgraded</title>
</head>
<body>
<p>This page is being upgraded, please be patient and try again later.</p>
</body>
</html>
<?php
exit;
}
}
?>
