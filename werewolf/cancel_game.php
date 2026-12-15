<?php
// Cancel a game in Sign-up, for good (issue #91).
//
// Before this, moderators "canceled" a game by moving its start date into the
// past; it stayed in Sign-up and players could still join. A Canceled game
// drops off every sign-up list, can't be joined (sign_me_up.php wants
// Sign-up) and can't be edited (php/permissions.php), so there's no way back.
// The moderator types CANCEL to confirm, so a stray tap can't do it.
//
// Who may cancel: the game's moderators and level 1 admins, the same people
// delete_game.php allows.

include_once "php/accesscontrol.php";
include_once "php/db.php";
include_once "php/common.php";
include_once "php/permissions.php";

$cache = init_cache();

dbConnect();

$game_id = perm_id($_REQUEST['game_id'] ?? null);
$result = db_query("select title, thread_id, status from Games where id = ?", [$game_id]);
$game = $result ? mysql_fetch_assoc($result) : null;
if ( ! $game ) {
  error("There is no such game.");
}
if ( ! perm_logged_in() || ( (int) $level !== 1 && ! perm_is_moderator((int) $uid, $game_id) ) ) {
  error("You must be a moderator of this game to cancel it.");
}
if ( $game['status'] !== 'Sign-up' ) {
  error("Only a game in Sign-up can be canceled.");
}

$game_url = '/game/' . (int) $game['thread_id'];
$typed_wrong = false;

// accesscontrol.php has already checked this POST's csrf field (php/csrf.php).
if ( $_SERVER['REQUEST_METHOD'] === 'POST' ) {
  $typed = $_POST['confirm_word'] ?? '';
  if ( is_string($typed) && strtoupper(trim($typed)) === 'CANCEL' ) {
    // "and status" keeps a double submit from doing anything twice.
    db_query("update Games set status = 'Canceled' where id = ? and status = 'Sign-up'", [$game_id]);

    // The front page's cached lists and this game's cached rows.
    foreach ( array('game-counts', 'games-signup-list', 'games-signup-fast-list', 'games-signup-swf-list') as $list ) {
      $cache->remove($list, 'front');
    }
    foreach ( array('front-signup-', 'front-signup-fast-', 'front-signup-swf-') as $prefix ) {
      $cache->clean($prefix . quote_smart($game_id));
    }

    header('Location: ' . $game_url);
    exit;
  }
  $typed_wrong = true;
}

$title = htmlspecialchars($game['title'], ENT_QUOTES);
?>
<html>
<head>
<title>Cancel <?=$title;?>?</title>
</head>
<body>
<h2>Cancel "<?=$title;?>"?</h2>
<p>Players will no longer see this game on the sign-up lists,<br />
and nobody will be able to join it.</p>
<p><b>This can't be undone. A canceled game can't be reopened.</b></p>
<?php if ( $typed_wrong ) { ?>
<p style='color:red'>Type CANCEL in the box to cancel the game.</p>
<?php } ?>
<form action='/cancel_game.php' method='post'>
<?=csrf_field();?>
<input type='hidden' name='game_id' value='<?=$game_id;?>' />
<p><label for='confirm_word'>Type CANCEL to confirm:</label><br />
<input type='text' id='confirm_word' name='confirm_word' autocomplete='off' autocapitalize='characters' spellcheck='false' /></p>
<p><input type='submit' id='cancel_button' value='Cancel game' disabled />
&nbsp; <a href='<?=$game_url;?>'>Go back to the game page</a></p>
</form>
<script>
// The button wakes up once the box says CANCEL; the server checks it again.
var word = document.getElementById('confirm_word');
var button = document.getElementById('cancel_button');
word.addEventListener('input', function () {
  button.disabled = word.value.trim().toUpperCase() !== 'CANCEL';
});
</script>
</body>
</html>
