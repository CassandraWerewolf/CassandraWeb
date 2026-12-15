<?php
// stale_games.php: warn the moderators of stale games, then cancel the games
// nobody fixes (issue #91).
//
// A game is stale when it is in Sign-up, has a start date (not "starts when
// full"), isn't an automod game, and its start date is more than
// STALE_AFTER_DAYS days past. The front page hides exactly these games
// (werewolf/src/Games/Games.php); keep the two rules the same.
//
// Each run, in this order:
//   1. Forget: a warned game that isn't stale any more (new start date, or it
//      started or was canceled) loses its warning. If it goes stale again, it
//      gets a fresh warning and a fresh GRACE_DAYS.
//   2. Cancel: a game still stale GRACE_DAYS after its warning is canceled
//      (game_cancel(): status, and Cassandra's sign-up post says so), and its
//      moderators get a geekmail saying so.
//   3. Warn: a stale game with no warning gets one: a geekmail to its
//      moderators with the date it will be canceled.
// At most MAX_MAILS_PER_RUN geekmails go out per run, MAIL_PAUSE_SECONDS
// apart, so a backlog is worked off over several runs without upsetting BGG.
//
// In the scripts container:
//     php /opt/werewolf/stale_games.php            dry run: shows what it would do
//     php /opt/werewolf/stale_games.php --apply    do it
// With --apply it does nothing if it ran in the last hour, so the scripts loop
// can call it every minute. Nothing calls it until its line is added to the
// loop in the Portainer stack.

if ( PHP_SAPI !== 'cli' ) {
  exit("Run this from the command line.\n");
}

require_once '/var/www/html/php/db.php';
require_once '/var/www/html/php/game_cancel.php';

const STALE_AFTER_DAYS = 3;
const GRACE_DAYS = 14;
const MAX_MAILS_PER_RUN = 5;
const MAIL_PAUSE_SECONDS = 20;
const SITE = 'https://cassandrawerewolf.com';
const LOCK_FILE = '/tmp/stale_games.lock';
const LAST_RUN_FILE = '/tmp/stale_games.last';

date_default_timezone_set(getenv('TZ') ?: 'America/Chicago');
$apply = in_array('--apply', $argv, true);

function say(string $line): void {
  echo '[stale_games ' . date('c') . '] ' . $line . "\n";
}

if ( $apply ) {
  // One run at a time, at most once an hour.
  $lock = fopen(LOCK_FILE, 'c');
  if ( $lock === false || ! flock($lock, LOCK_EX | LOCK_NB) ) {
    exit(0);
  }
  clearstatcache();
  if ( file_exists(LAST_RUN_FILE) && filemtime(LAST_RUN_FILE) > time() - 3600 ) {
    exit(0);
  }
  touch(LAST_RUN_FILE);
}

dbConnect();

// The stale rule, as SQL on Games g. coalesce: a missing start date is not stale.
$stale = "g.status = 'Sign-up' and g.swf = 'No' and g.automod_id is null
          and coalesce(datediff(now(), g.start_date) > " . STALE_AFTER_DAYS . ", 0)";

/** The game's moderators' BGG names, without Cassandra herself. */
function moderators(int $game_id): array {
  $result = db_query("select u.name from Moderators m join Users u on u.id = m.user_id
                       where m.game_id = ? and u.name <> 'Cassandra Project' order by u.name", [$game_id]);
  $names = [];
  while ( $result && ( $row = mysqli_fetch_assoc($result) ) ) {
    $names[] = $row['name'];
  }
  return $names;
}

function start_text(array $game): string {
  return date('F j, Y', strtotime($game['start_date']));
}

function warning_mail(array $game, string $deadline): array {
  $title = $game['title'];
  return [
    "Your game \"$title\" will be canceled on $deadline",
    "Your game \"$title\" was set to start on " . start_text($game) . ", and that date has passed. "
    . "It no longer shows on Cassandra's sign-up list, but players can still find it and join.\n\n"
    . "If the game is still going ahead, set a new start date on its game page. "
    . "If it isn't, you can cancel it there now: Moderator Controls, \"Cancel this game\".\n\n"
    . "If nothing changes, Cassandra will cancel the game on $deadline.\n\n"
    . SITE . "/game/" . $game['thread_id'] . "\n",
  ];
}

function canceled_mail(array $game): array {
  $title = $game['title'];
  return [
    "Your game \"$title\" has been canceled",
    "Cassandra has canceled your game \"$title\". Its start date, " . start_text($game) . ", had passed, "
    . "and the game wasn't updated in the " . GRACE_DAYS . " days after her notice.\n\n"
    . "Her sign-up post in the game thread now says the game is canceled, and nobody can join it.\n\n"
    . SITE . "/game/" . $game['thread_id'] . "\n",
  ];
}

$mails = 0;
$bgg = null;
/** Send one geekmail to the game's moderators. False when this run's limit is reached. */
function send(array $to, array $mail): bool {
  global $mails, $bgg, $apply;
  if ( $to === [] ) {
    return true; // nobody to tell; the game is still handled
  }
  if ( ! $apply ) {
    return true;
  }
  if ( $mails >= MAX_MAILS_PER_RUN ) {
    return false;
  }
  if ( $mails > 0 ) {
    sleep(MAIL_PAUSE_SECONDS);
  }
  $bgg ??= BGG::authAsCassy();
  $bgg->send_geekmail(implode(', ', $to), $mail[0], $mail[1]);
  $mails++;
  return true;
}

$shown = ['warning' => false, 'canceled' => false];
function show_sample(string $kind, array $to, array $mail): void {
  global $shown, $apply;
  if ( $apply || $shown[$kind] ) {
    return;
  }
  $shown[$kind] = true;
  echo "\n----- Sample $kind geekmail -----\nTo: " . implode(', ', $to) . "\nSubject: $mail[0]\n\n$mail[1]-----\n\n";
}

// 1. Forget warnings on games that aren't stale any more.
$result = db_query("select g.id, g.title from Games g where g.stale_notice_at is not null and not ($stale)");
while ( $result && ( $game = mysqli_fetch_assoc($result) ) ) {
  say("no longer stale, warning cleared: game {$game['id']} \"{$game['title']}\"");
  if ( $apply ) {
    db_query("update Games set stale_notice_at = null where id = ?", [(int) $game['id']]);
  }
}

// 2. Cancel games still stale GRACE_DAYS after their warning.
$result = db_query("select g.id, g.title, g.thread_id, g.start_date from Games g
                     where $stale and g.stale_notice_at <= now() - interval " . GRACE_DAYS . " day
                     order by g.stale_notice_at");
$due = $result ? mysqli_fetch_all($result, MYSQLI_ASSOC) : [];
foreach ( $due as $game ) {
  $id = (int) $game['id'];
  $to = moderators($id);
  $mail = canceled_mail($game);
  show_sample('canceled', $to, $mail);
  if ( $apply && $mails >= MAX_MAILS_PER_RUN && $to !== [] ) {
    say("mail limit reached; the rest wait for the next run");
    exit(0);
  }
  if ( $apply && ! game_cancel($id) ) {
    continue; // it started or was canceled meanwhile
  }
  send($to, $mail);
  say(( $apply ? 'canceled' : 'would cancel' ) . ": game $id \"{$game['title']}\" (moderators: " . implode(', ', $to) . ")");
}

// 3. Warn about newly stale games.
$deadline_time = strtotime('+' . GRACE_DAYS . ' days');
$deadline = date('l, F j', $deadline_time);
$result = db_query("select g.id, g.title, g.thread_id, g.start_date from Games g
                     where $stale and g.stale_notice_at is null
                     order by g.start_date desc");
$new = $result ? mysqli_fetch_all($result, MYSQLI_ASSOC) : [];
foreach ( $new as $game ) {
  $id = (int) $game['id'];
  $to = moderators($id);
  $mail = warning_mail($game, $deadline);
  show_sample('warning', $to, $mail);
  if ( ! send($to, $mail) ) {
    say("mail limit reached; the rest wait for the next run");
    break;
  }
  if ( $apply ) {
    db_query("update Games set stale_notice_at = now() where id = ?", [$id]);
  }
  say(( $apply ? 'warned' : 'would warn' ) . ": game $id \"{$game['title']}\", started " . start_text($game)
      . " (moderators: " . ( $to === [] ? 'none' : implode(', ', $to) ) . ")");
}

if ( ! $apply ) {
  say(count($due) . " to cancel, " . count($new) . " to warn. Dry run: nothing was changed or sent.");
}
