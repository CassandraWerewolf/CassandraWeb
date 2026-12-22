<?php // signup.php

include_once "php/common.php";
include_once "php/db.php";
include_once "php/bgg.php";
include_once "php/auth.php";
include_once "php/throttle.php";
//include_once "php/accesscontrol.php";

//checkLevel($level,2);

// Anyone can ask for any user's password, so: at most 5 requests an hour from one
// connection, and at most one password GeekMail an hour to one name.
const SIGNUP_IP_LIMIT = 5;
const SIGNUP_IP_MINUTES = 60;
const SIGNUP_NAME_MINUTES = 60;

if ( isset($_POST['request']) ) {
dbConnect();

$ip = throttle_ip();
$wait = throttle_wait('signup', 'ip', $ip, SIGNUP_IP_LIMIT, SIGNUP_IP_MINUTES);
if ( $wait > 0 ) {
  error("There have been too many password requests from your connection. Please try again in ".throttle_minutes_text($wait).".");
}
throttle_record('signup', null, $ip);

$bggid = trim((string) ($_POST['bggid'] ?? ''));

// Anyone with a BGG account can get a password, even before their first game.
$result = db_query("Select name from Users where name=?", [$bggid]);
if ( !$result) {
  error("Database error # 100 occurred in proccessing your submission.\nIf this error persists, please e-mail cassandra.project@gmail.com");
}
$user = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
if ( $user ) {
  // An existing user: use the name as stored, so the cooldown counts every spelling.
  $bggid = (string) $user['name'];
} else {
  // A new user: only a name that exists on BGG, stored the way BGG spells it.
  $bgg_name = bgg_user_name($bggid);
  if ( $bgg_name === null ) {
    error("We couldn't reach BoardGameGeek to check that name. Please try again in a few minutes.");
  }
  if ( $bgg_name === false ) {
    error("There's no BoardGameGeek user with that name. Please check the spelling of your BGG username.");
  }
  $bggid = $bgg_name;
  $result = db_query("insert into Users set name=?, password='none'", [$bggid]);
}
$wait = throttle_wait('password_sent', 'name', $bggid, 1, SIGNUP_NAME_MINUTES);
if ( $wait > 0 ) {
  error("A password was sent to $bggid's BGG GeekMail in the last hour. Please check your GeekMail, or try again in ".throttle_minutes_text($wait).".");
}
// Random, so nobody can work out the new password from the time of the request.
$newpass = bin2hex(random_bytes(6));
// Anyone can request a password for any user, so this doesn't log the owner out
// of other devices (that would let anyone do it); it only replaces the password.
if ( !db_query("update Users set password = ? where name=?", [auth_hash_password($newpass), $bggid]) ) {
  error("Database error #200 occurred in processing your submission.\nIf this error persists, please contact cassandra.project@gmail.com");
}
throttle_record('password_sent', $bggid, $ip);
$to = $bggid;
$subject = "Cassandra Project Password";
$message = "Welcome to Cassandra Werewolf.\n\nYou can now log in and edit your data, and have access to some very cool, fun, and useful tools for playing BGG Werewolf.\n\nYour username is $bggid \n and your password is = $newpass\n\nPlease [url=https://cassandrawerewolf.com/password.php]login and change[/url] it to something easier to remember. Feel free to swing by [url=https://boardgamegeek.com/thread/1897478]this thread[/url] and say hi.\n\nEnjoy,\nMelsana, Pilotbob\n";
    BGG::authAsCassy()->send_geekmail($to, $subject, $message);
?>
<html>
<head>
<title>Password Created</title>
</head>
<body>
<h3>Welcome to the Cassandra Werewolf Site</h3>
<p>A GeekMail has just been sent to you with your password.  If you don't get one please <a href='https://boardgamegeek.com/geekmail/compose?touser=Cassandra%20Project&subject=Cassandra%20New%20User%20Password%20Problems'>Click Here</a>
<p>Our “new player” liasons are TFang and nolemonplease. If you have any questions about BGG Werewolf, please feel free to reach out to them!
<p>To sign up for a game, go to the <a href='index.php'>Main Page</a>. There are three categories of games on the right side in tables: Fast games (run in less than 2 hours), Standard (scheduled to start on a certain date), and Standard- Starts When Full (moderators will launch these as soon as the player count is reached).
<p>We have a series of games intended for new players called “Hi, I want to play Werewolf online”. Feel free to sign up for the next one, usually in the Standard- Starts When Full category. To join, simply click on the game name and then click on the “Sign Me UP!!!” link at the top of the page.
</body>
</html>
<?php
} else {
?>
<html>
<head>
<title>Request Password </title>
</head>
<body>
<center>
<h3>Request Password Access to Cassandra Werewolf</h3>
<form method='post' action='<?=self_url()?>'>
BGG UserID: <input type='text' name='bggid' value='' />
<br /><br />
<input type='submit' name='request' value=" Request Access " />
</form>
</center>
</body>
</html>
<?php
}
?>
