<?php
// Exports one game's page data (what werewolf/show_game_stats.php, show_game_tally.php
// and show_game_votes.php show) as JSON, for the web/ game page mockup. Run it in the
// dev VM's web container with the game's BGG thread id:
//   ssh todd@172.16.69.50 'cd ~/cassy-test && docker compose exec -T web php -- 3526360' \
//     < web/mock/export-game.php > web/public/mock/game-3526360.json
// web/public/mock/*.json is git-ignored: it is real data and stays on this Mac.
// Read-only: every statement is a SELECT. It exports everything the page could show
// (roles too); the mockup hides what the viewer it pretends to be may not see.
chdir('/var/www/html');
require_once 'setup.php';
require_once 'php/db.php';
dbConnect();

$thread = (string) ($argv[1] ?? '');
if ( ! ctype_digit($thread) ) {
  fwrite(STDERR, "Usage: php -- <thread_id>\n");
  exit(1);
}

function rows(string $sql, array $params = []): array {
  $result = db_query($sql, $params);
  $out = [];
  while ( $row = mysql_fetch_array($result, MYSQLI_ASSOC) ) { $out[] = $row; }
  return $out;
}
function one(string $sql, array $params = []) {
  $r = rows($sql, $params);
  return $r ? reset($r[0]) : null;
}

$game = rows("select id, number, title, thread_id, status, phase, day, deadline_speed,
    time_format(lynch_time, '%l:%i %p') lynch_time, time_format(na_deadline, '%l:%i %p') na_deadline,
    time_format(day_length, '%H:%i') day_length, time_format(night_length, '%H:%i') night_length,
    date_format(start_date, '%b %e, %Y') start, date_format(end_date, '%b %e, %Y') end, swf,
    -- For the calendar links, as google_calendar_functions.php: an all-day event from the
    -- start to the day after the end (or start + aprox_length days while there is no end).
    date_format(start_date, '%Y-%m-%d') start_day,
    -- The raw values the editing mockup's forms start from.
    date_format(end_date, '%Y-%m-%d') end_day, date_format(start_date, '%H:%i') start_time,
    time_format(lynch_time, '%H:%i') dusk, time_format(na_deadline, '%H:%i') dawn,
    date_format(if(end_date is null or end_date = '0000-00-00', date_add(start_date, interval aprox_length day),
      date_add(end_date, interval 1 day)), '%Y-%m-%d') end_day_after,
    max_players, complex, winner, description, auto_vt, alias_display, automod_id, parent_game_id, missing_hr,
    -- For the Moderator Controls mockups: alias, game order and vote tally settings.
    vote_by_alias, phys_by_alias, game_order, allow_nightfall, allow_nolynch
  from Games where thread_id=?", [$thread])[0] ?? null;
if ( ! $game ) {
  fwrite(STDERR, "No game with thread $thread\n");
  exit(1);
}
$gid = (int) $game['id'];
$posts = fn(int $uid) => (int) one("select count(*) from Posts where game_id=? and user_id=?", [$gid, $uid]);

$mods = array_map(fn($m) => ['name' => $m['name'], 'posts' => $posts((int) $m['id'])],
  rows("select Users.id, name from Users join Moderators on Users.id=Moderators.user_id where game_id=? order by name", [$gid]));

$players = [];
foreach ( rows("select Users.id uid, name, role_name, `type`, side, result_override, death_phase, death_day, mod_comment, user_comment,
    game_action, ga_desc, ga_text, ga_group, need_replace, player_alias, alias_color
  from Users join Players on Users.id=Players.user_id join Roles on Players.role_id=Roles.id
  where game_id=? order by name", [$gid]) as $p ) {
  $uid = (int) $p['uid'];
  $replacements = array_map(fn($r) => ['name' => $r['name'], 'posts' => $posts((int) $r['id']), 'on' => $r['p'] . $r['number']],
    rows("select name, replace_id id, substring(period,1,1) p, number from Users join Replacements on Users.id=Replacements.replace_id
      where game_id=? and user_id=? order by Replacements.id", [$gid, $uid]));
  $last = one("select max(time_stamp) from Posts where game_id=? and user_id=?", [$gid, $uid]);
  $players[] = [
    'name' => $p['name'],
    'posts' => $posts($uid),
    'replacements' => $replacements,
    'last_post' => $last,
    'need_replace' => $p['need_replace'] !== null && $p['need_replace'] !== '',
    'alias' => $p['player_alias'],
    'alias_color' => $p['alias_color'],
    'role_name' => $p['role_name'],
    'role_type' => $p['type'],
    'team' => $p['side'],
    'result_override' => $p['result_override'],
    'death_phase' => $p['death_phase'],
    'death_day' => $p['death_day'],
    'mod_comment' => $p['mod_comment'],
    // The player's own comment ("My Comments"; public on their page once the game is Finished).
    'user_comment' => $p['user_comment'],
    // The Game Order Assistant's setup for this seat.
    'orders' => ['choices' => $p['game_action'], 'description' => $p['ga_desc'] ?? '', 'own_text' => ($p['ga_text'] ?? '') !== '', 'group' => $p['ga_group'] ?? ''],
  ];
}

// "Puavo(13)" or "<strike>Puavo(13)</strike>": a voter and the vote's place in the day's
// order; struck through = taken back; "*" = a nightfall vote.
function voters(string $html): array {
  $out = [];
  foreach ( array_filter(array_map('trim', explode(',', $html))) as $part ) {
    $withdrawn = str_contains($part, '<strike>');
    $text = strip_tags($part);
    if ( preg_match('/^(.*?)(\*?)\((\d+)\)(\*?)$/', $text, $m) ) {
      $out[] = ['name' => $m[1], 'post' => (int) $m[3], 'nightfall' => ($m[2] . $m[4]) !== '', 'withdrawn' => $withdrawn];
    } else {
      $out[] = ['name' => $text, 'post' => null, 'nightfall' => false, 'withdrawn' => $withdrawn];
    }
  }
  return $out;
}

$tiebreak = in_array($game['auto_vt'], ['lhv', 'lhlv'], true) ? $game['auto_vt'] : 'lhlv';
$tally = [];
$votes = [];
if ( $game['auto_vt'] !== 'No' ) {
  foreach ( rows("select distinct day from Tally_display_$tiebreak where game_id=? order by day desc", [$gid]) as $d ) {
    $day = (int) $d['day'];
    $tally[] = [
      'day' => $day,
      'rows' => array_map(fn($r) => ['votee' => $r['votee'], 'total' => (int) $r['total'], 'voters' => voters((string) $r['votes_html'])],
        rows("select votee, total, votes_html from Tally_display_$tiebreak where game_id=? and day=?", [$gid, $day])),
      'not_voting' => one("select get_non_voters(?, ?)", [$gid, $day]),
    ];
  }
  $votes = rows("select day, voter, `type`, votee, misc, time_stamp, article_id, valid, edited from Votes_log
    where game_id=? order by day desc, time_stamp", [$gid]);
}

$out = [
  'exported_at' => gmdate('c'),
  'game' => $game,
  'game_days' => one("select concat_ws(', ', if(sun,'Sun',null), if(mon,'Mon',null), if(tue,'Tue',null), if(wed,'Wed',null),
      if(thu,'Thu',null), if(fri,'Fri',null), if(sat,'Sat',null)) from Auto_dusk where game_id=?", [$gid]),
  'parent' => $game['parent_game_id'] ? (rows("select title, thread_id from Games where id=?", [$game['parent_game_id']])[0] ?? null) : null,
  'sub_threads' => rows("select title, thread_id from Games where parent_game_id=?", [$gid]),
  'moderators' => $mods,
  'players' => $players,
  'players_alive' => (int) one("select sum(death_phase is null or death_phase in ('', 'Alive')) from Players_r where game_id=?", [$gid]),
  'total_posts' => (int) one("select count(*) from Posts where game_id=?", [$gid]),
  'last_article_id' => one("select max(article_id) from Posts where game_id=?", [$gid]),
  'chat_rooms' => (int) one("select count(*) from Chat_rooms where game_id=?", [$gid]),
  'wolfy_awards' => rows("select award, year, award_post from Wolfy_games join Wolfy_awards on Wolfy_games.award_id=Wolfy_awards.id
      where game_id=? order by Wolfy_awards.id, year", [$gid]),
  'non_players' => array_map(fn($r) => ['name' => $r['name'], 'posts' => $posts((int) $r['user_id'])],
    rows("select distinct Posts.user_id, name from Posts join Users on Posts.user_id=Users.id where Posts.game_id=?
      and Posts.user_id not in (select user_id from Players where game_id=?)
      and Posts.user_id not in (select user_id from Moderators where game_id=?)
      and Posts.user_id not in (select replace_id from Replacements where game_id=?) order by name", [$gid, $gid, $gid, $gid])),
  // For the editing mockup's pickers: every role type, and everyone who can log in.
  'role_types' => array_column(rows("select distinct `type` from Roles order by `type`"), 'type'),
  'users' => array_column(rows("select name from Users where level != '0' order by name"), 'name'),
  // The Game Order Assistant's choice lists: the values of Players.game_action.
  'order_choices' => array_map(fn($v) => trim($v, "'"),
    explode(',', preg_replace('/^enum\((.*)\)$/', '$1', (string) one("select column_type from information_schema.columns
      where table_schema=database() and table_name='Players' and column_name='game_action'")))),
  'tiebreak' => $tiebreak,
  'last_dumped' => one("select last_dumped from Post_collect_slots where game_id=?", [$gid]),
  'tally' => $tally,
  'votes' => $votes,
];
echo json_encode($out, JSON_PRETTY_PRINT | JSON_INVALID_UTF8_SUBSTITUTE), "\n";
