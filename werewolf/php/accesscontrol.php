<?php // accesscontrol.php
// Every logged-in page includes this. The login rules live in auth.php; this
// file only decides what to show: the page itself, the login form, "Access
// Denied", or the blocked page. Afterwards $uid, $username and $level are set.

include_once 'common.php';
include_once 'db.php';
include_once 'auth.php';
include_once 'bgg_cookie.php';
include_once 'csrf.php';
include_once 'mobile_device_detect.php';

dbConnect();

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
<form name='login_cassy' method='post' action='<?=request_url()?>'>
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
<p>Your user ID or password is incorrect, or you are not registered user on this site.  You can either <a href='<?=request_url()?>'>try again</a> or <a href='signup.php'>request a (new) password</a>.</p>
</body>
</html>
<?php
exit;
}

// Too many failed logins (auth.php): the password wasn't checked.
function access_throttled(int $wait): never {
  http_response_code(429);
  header('Retry-After: ' . ($wait * 60));
?>
<html>
<head>
<title>Too Many Logins</title>
</head>
<body>
<h1>Too Many Logins</h1>
<p><?=htmlspecialchars(auth_throttled_message($wait))?> If you've forgotten your password, you can <a href='signup.php'>request a new one</a>.</p>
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

$is_post = ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST';

if ( isset($_POST['login']) ) {
  // Another site may not log you in (to an account of its choosing) either.
  if ( csrf_is_cross_site() ) {
    csrf_refuse('cross-site login');
  }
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
  if ( $login['status'] === 'throttled' ) {
    access_throttled($login['wait']);
  }
  // Logged in: load the same address again as a normal GET. The page then starts
  // fresh with the new cookie, and reloading it won't send the password again.
  // (If a page already printed something, a redirect is impossible; it then just
  // carries on, logged in, as before.)
  if ( ! headers_sent() ) {
    header('Location: ' . request_path(), true, 303);
    exit;
  }
}

$user = auth_user();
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

// The old "Remember BGG password" cookie held the password in plain text: encrypt it
// now (TODO remove after 2027-12-01).
bgg_upgrade_legacy_cookie($uid);

// Every logged-in POST must come from a Cassy page (see php/csrf.php). The login form
// itself is exempt: it was shown before there was a login to derive a token from.
if ( $is_post && ! isset($_POST['login']) ) {
  if ( csrf_is_cross_site() ) {
    csrf_refuse('cross-site request');
  }
  if ( ! csrf_has_proof() ) {
    csrf_refuse('missing or wrong token');
  }
}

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
