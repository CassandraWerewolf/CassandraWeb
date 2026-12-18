<?php
require_once 'setup.php';
include_once 'php/accesscontrol.php';
include_once 'menu.php';

// Controller
require_once('src/Games/Games.php');
$games = new Games();

// ?type= picks the list; without one (or with an unknown one) it shows all games.
$type = $_REQUEST['type'] ?? 'all';
if ($type == 'missing_info') {
    $games_list = $games->filter_games_by_missing_info();
} else {
    if (!in_array($type, Games::STATUSES, true)) {
        $type = 'all';
    }
    $games_list = $games->filter_games_by_type($type);
}

// Render View
require_once 'templates/shared/header.php'; 
require_once 'templates/games/list.php'; 
require_once 'templates/shared/footer.php'; 
?>