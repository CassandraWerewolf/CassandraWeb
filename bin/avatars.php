<?php
// avatars.php: once a day, keep players' BGG avatars current (werewolf/php/avatar.php).
//
//   1. Refresh: for each active player, ask BGG for their avatar. Usually nothing has
//      changed (the file name already matches BGG's avatar id) and nothing is
//      downloaded. A changed or removed avatar replaces or removes ours.
//      Active = logged in within ACTIVE_DAYS, or in a game in Sign-up or In Progress.
//      That's a few dozen players; there's no need to visit the other 3,000+ users.
//      Players whose BGG account was deleted (Users.bgg_deleted_at, set the first time
//      BGG answers 404 for the name) are skipped: BGG has nothing for them any more, and
//      their last avatar is kept.
//   2. Sweep: delete files no Bio row names any more, and clear old Bio values that
//      aren't our files (the "Name.jpg" avatars from long ago).
//
// In the scripts container:
//     php /opt/werewolf/avatars.php            dry run: lists the players, changes nothing
//     php /opt/werewolf/avatars.php --apply    do it
// With --apply it does nothing if it ran in the last MIN_HOURS_BETWEEN_RUNS hours. The
// scripts loop (docker-compose.prod.yml) checks LAST_RUN_FILE's age itself and starts PHP
// only when a run is due, so this runs once a day.

if ( PHP_SAPI !== 'cli' ) {
  exit("Run this from the command line.\n");
}

require_once '/var/www/html/php/db.php';
require_once '/var/www/html/php/avatar.php';

const ACTIVE_DAYS = 90;
const BGG_READ_PAUSE_SECONDS = 2;
const LOCK_FILE = '/tmp/avatars.lock';
// In the scripts-state volume (docker-compose.prod.yml), so a deploy doesn't reset it.
const LAST_RUN_FILE = '/var/lib/cassy-scripts/avatars.last';
const MIN_HOURS_BETWEEN_RUNS = 23;

date_default_timezone_set(getenv('TZ') ?: 'America/Chicago');
$apply = in_array('--apply', $argv, true);

function say(string $line): void {
  echo '[avatars ' . date('c') . '] ' . $line . "\n";
}

if ( $apply ) {
  // One run at a time, at most once every MIN_HOURS_BETWEEN_RUNS hours.
  $lock = fopen(LOCK_FILE, 'c');
  if ( $lock === false || ! flock($lock, LOCK_EX | LOCK_NB) ) {
    exit(0);
  }
  clearstatcache();
  if ( file_exists(LAST_RUN_FILE) && filemtime(LAST_RUN_FILE) > time() - MIN_HOURS_BETWEEN_RUNS * 3600 ) {
    exit(0);
  }
}

dbConnect();

// Mark the run only now that the database answered: dbConnect() stops the script when
// it can't connect (say, just after a restart, before the name "db" resolves), and the
// scripts loop then tries again a minute later instead of skipping a whole day.
if ( $apply ) {
  touch(LAST_RUN_FILE);
}

if ( ! getenv('BGG_API_TOKEN') ) {
  say('BGG_API_TOKEN is not set: skipping the refresh (BGG answers 401 without it).');
  $players = [];
} else {
  $result = db_query("select u.id, u.name from Users u
                       where u.level <> '0' and trim(u.name) <> '' and u.name <> 'Cassandra Project'
                         and u.bgg_deleted_at is null
                         and ( u.id in (select user_id from Remember_tokens where created > now() - interval ? day)
                            or u.id in (select p.user_id from Players p join Games g on g.id = p.game_id
                                         where g.status in ('Sign-up', 'In Progress')) )
                       order by u.name", [ACTIVE_DAYS]);
  $players = $result ? mysqli_fetch_all($result, MYSQLI_ASSOC) : [];
}

$counts = ['updated' => 0, 'unchanged' => 0, 'none' => 0, 'deleted' => 0, 'error' => 0];
foreach ( $players as $i => $p ) {
  if ( ! $apply ) {
    say("would check {$p['name']}");
    continue;
  }
  if ( $i > 0 ) {
    sleep(BGG_READ_PAUSE_SECONDS);
  }
  $status = avatar_refresh((int) $p['id'], $p['name']);
  $counts[$status]++;
  if ( $status !== 'unchanged' && $status !== 'none' ) {
    say("{$p['name']}: " . ( $status === 'deleted' ? 'BGG account deleted; skipped from now on' : $status ));
  }
}
if ( $apply ) {
  say(count($players) . " active players: {$counts['updated']} updated, {$counts['unchanged']} unchanged, "
      . "{$counts['none']} with no avatar, {$counts['deleted']} BGG accounts deleted, {$counts['error']} errors");
} else {
  say(count($players) . ' active players would be checked');
}

$swept = avatar_sweep($apply);
say(( $apply ? 'deleted' : 'would delete' ) . " {$swept['files_deleted']} unused files, "
    . ( $apply ? 'cleared' : 'would clear' ) . " {$swept['old_values_cleared']} old Bio values");
