<?php
// test_close_game.php: a level 1 admin closing an abandoned game from the game
// page (show_game_stats.php, edit_game.php, can_close_game in php/permissions.php),
// run against the real data in the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_close_game.php
//
// It picks a game In Progress, a level 1 admin and a level 3 player who don't
// moderate it, and checks who gets the Status link and what the save may change.
// The game's status, phase, day, end_date and Physics_processing rows are put
// back by restore(), even after a failure. CASSY_ROOT and CASSY_URL: see
// api_test_lib.php.

include_once __DIR__ . '/api_test_lib.php';

echo "Close an abandoned game ($base)\n";

const NOT_MOD = "and not exists(select 1 from Moderators m where m.user_id = u.id and m.game_id = ?)";

$game = one("select id, thread_id, status, phase, day, end_date from Games
              where status = 'In Progress' and thread_id is not null order by id desc limit 1");
if ( ! $game ) {
  exit("No game In Progress in this data.\n");
}
$gid = (int) $game['id'];
$physics = rows('select * from Physics_processing where game_id = ?', [$gid]);

function restore(): void {
  global $game, $gid, $physics;
  db_query('update Games set status = ?, phase = ?, day = ?, end_date = ? where id = ?',
           [$game['status'], $game['phase'], $game['day'], $game['end_date'], $gid]);
  db_query('delete from Physics_processing where game_id = ?', [$gid]);
  foreach ( $physics as $row ) {
    $cols = array_keys($row);
    db_query('insert into Physics_processing (`' . implode('`, `', $cols) . '`) values (' .
             implode(', ', array_fill(0, count($cols), '?')) . ')', array_values($row));
  }
}
register_shutdown_function('restore');

$admin = (int) one("select u.id from Users u where u.level = '1' " . NOT_MOD . " order by u.id limit 1", [$gid])['id'];
$player = (int) one("select u.id from Users u where u.level = '3' and u.id <> 306 " . NOT_MOD . " order by u.id limit 1", [$gid])['id'];
echo "Game $gid ({$game['status']}, {$game['phase']} {$game['day']}): admin $admin, player $player\n\n";

$admin_login = login_as($admin);
$player_login = login_as($player);

const STATUS_LINK = "<div onMouseOver='show_hint(\"Click to Change Status\")'";
const NAME_HIDDEN = "<div id='name_span' ><!--";

/** The game page as $login sees it. */
function page(array $g, string $login): string {
  return call("/game/{$g['thread_id']}", $login)[2];
}

/** An edit_game.php request; $q and the rest go in the query string. */
function edit(string $login, int $game_id, string $q, array $more = []): array {
  return call('/edit_game.php?' . http_build_query(['q' => $q, 'game_id' => $game_id] + $more), $login);
}

// --- The admin: the Status link only, and only Finished --------------------------
$html = page($game, $admin_login);
check('admin: the game page has the Status link', str_contains($html, STATUS_LINK));
check('admin: and the edit box and script it needs', str_contains($html, "id='edit_space'") && str_contains($html, 'edit_game.js'));
check('admin: but no other edit link (Name stays commented out)', str_contains($html, NAME_HIDDEN));

[$s, , $raw] = edit($admin_login, $gid, 'e_status');
check('admin: the status form opens', $s === 200, "got $s: $raw");
preg_match_all("/<option[^>]*value='([^']*)'/", $raw, $m);
check('admin: Finished is its only choice', $m[1] === ['Finished'], $raw);
check('admin: with a Close game button that asks first', str_contains($raw, "value='Close game'") && str_contains($raw, 'confirm('));

[$s] = edit($admin_login, $gid, 'e_moderator');
check('admin: any other edit form is refused (403)', $s === 403, "got $s");

[$s, , $raw] = call('/edit_game.php?' . http_build_query(['q' => 's_status', 'game_id' => $gid,
                    'status' => 'Sign-up', 'phase' => 'day', 'day' => 99]), $admin_login, 'GET', null, []);
check('admin: a save without the Cassy request header is refused', $s === 403, "got $s");
$now = one('select status, phase, day from Games where id = ?', [$gid]);
check('admin: and changes nothing', $now['status'] === 'In Progress' && $now['day'] == $game['day'], json_encode($now));

[$s, , $raw] = edit($admin_login, $gid, 's_status', ['status' => 'Sign-up', 'phase' => 'day', 'day' => 99]);
check('admin: a save is accepted', $s === 200, "got $s: $raw");
$now = one('select status, phase, day, end_date from Games where id = ?', [$gid]);
check('admin: even with a forged status, the game is Finished', $now['status'] === 'Finished', json_encode($now));
check('admin: phase and day are left as they were', $now['phase'] === $game['phase'] && (int) $now['day'] === (int) $game['day'], json_encode($now));
check('admin: the trigger set end_date', $now['end_date'] !== null && $now['end_date'] !== $game['end_date'], json_encode($now));
restore();

// --- A player: nothing -----------------------------------------------------------
$html = page($game, $player_login);
check('player: no Status link', ! str_contains($html, STATUS_LINK));
[$s] = edit($player_login, $gid, 'e_status');
check('player: the status form is refused (403)', $s === 403, "got $s");
[$s] = edit($player_login, $gid, 's_status', ['status' => 'Finished', 'phase' => $game['phase'], 'day' => $game['day']]);
check('player: a save is refused (403)', $s === 403, "got $s");
check('player: and the game is still In Progress', one('select status from Games where id = ?', [$gid])['status'] === 'In Progress');

// --- The admin, on games that aren't In Progress themselves ----------------------
$others = [
  'Sign-up'    => one("select id, thread_id from Games g where status = 'Sign-up' and thread_id is not null
                         and not exists(select 1 from Moderators m where m.game_id = g.id and m.user_id = ?) limit 1", [$admin]),
  'Sub-Thread' => one("select g.id, g.thread_id from Games g join Games p on p.id = g.parent_game_id
                        where g.status = 'Sub-Thread' and p.status = 'In Progress' and g.thread_id is not null
                          and not exists(select 1 from Moderators m where m.game_id in (g.id, p.id) and m.user_id = ?) limit 1", [$admin]),
];
foreach ( $others as $kind => $other ) {
  if ( ! $other ) {
    echo "  skip  no $kind game in this data that the admin doesn't moderate\n";
    continue;
  }
  $html = page($other, $admin_login);
  check("admin, $kind game {$other['id']}: no Status link", ! str_contains($html, STATUS_LINK));
  [$s] = edit($admin_login, (int) $other['id'], 'e_status');
  check("admin, $kind game {$other['id']}: the status form is refused (403)", $s === 403, "got $s");
}

restore();
$now = one('select status, phase, day, end_date from Games where id = ?', [$gid]);
check('the game is back as it was', $now['status'] === $game['status'] && $now['phase'] === $game['phase']
      && (int) $now['day'] === (int) $game['day'] && $now['end_date'] === $game['end_date'], json_encode($now));
check('its Physics_processing rows are back', count(rows('select * from Physics_processing where game_id = ?', [$gid])) === count($physics));

finish();
