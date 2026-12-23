<?php
// Exports the front page's data (what werewolf/index.php shows to a visitor who isn't
// logged in) as JSON, for the web/ mockups. Run it in the dev VM's web container:
//   ssh todd@172.16.69.50 'cd ~/cassy-test && docker compose exec -T web php' \
//     < web/mock/export-front-page.php > web/public/mock/front-page.json
// web/public/mock/*.json is git-ignored: it is real data and stays on this Mac.
chdir('/var/www/html');
require_once 'setup.php';
require_once 'Cache/Lite.php';
require_once 'src/Games/Games.php';
dbConnect();
$games = new Games();
$out = [
  'exported_at' => gmdate('c'),
  'stats' => $games->get_stats(),
  'in_progress_fast' => $games->get_games_in_fast_progress(),
  'in_progress_standard' => $games->get_games_in_standard_progress(),
  'recently_ended' => $games->get_games_recently_ended(),
  'signup_fast' => $games->games_in_fast_signup(),
  'signup_standard_date' => $games->games_in_standard_signup_as_date(),
  'signup_standard_swf' => $games->games_in_standard_signup_as_swf(),
];
echo json_encode($out, JSON_PRETTY_PRINT | JSON_INVALID_UTF8_SUBSTITUTE), "\n";
