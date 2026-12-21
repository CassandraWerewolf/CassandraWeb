<?php
// Remote calls: the site's JavaScript runs a PHP function of the page it is on and
// gets its result back, for example the player search box in the menu, the chat
// pages and the game editing dialogs. In the browser it is agent.call() in
// /assets/js/remote_call.js; this file is the server side.
//
// Every page with the menu loads this file (menu.php -> autocomplete.php). When the
// request is a remote call (a POST with aa_afunc=call), it runs the named function,
// if the permission map below allows it for this user, prints the result and stops;
// otherwise it does nothing and the page is shown as usual.
//
// The request (form fields, unchanged from the Ajax Agent library this replaces):
//   aa_afunc=call, aa_sfunc=<function name>, aa_sfunc_args[]=<argument> (repeated).
// An argument starting with [ or { is JSON. The answer is the function's return
// value: arrays and objects as JSON (Content-Type application/json), anything else
// as text, and whatever the function prints.

// js_value() and self_url(). Loaded here, not through common.php, because a page can
// load this file (menu.php -> autocomplete.php) before common.php, and common.php
// connects to the database.
require_once __DIR__ . '/escape.php';

final class RemoteCall {

  // Runs the call if this request is one; returns otherwise.
  static function handle_request () : void {
    if (($_POST['aa_afunc'] ?? '') !== 'call') return;

    $requested = $_POST['aa_sfunc'] ?? '';
    $raw_args = $_POST['aa_sfunc_args'] ?? array();
    if (!is_array($raw_args)) $raw_args = array();

    $args = array();
    foreach ($raw_args as $arg) {
      if (!is_string($arg)) {
        http_response_code(400);
        exit();
      }
      if ($arg !== '' && ($arg[0] === '[' || $arg[0] === '{')) {
        $decoded = json_decode($arg);
        $args[] = (json_last_error() === JSON_ERROR_NONE) ? $decoded : $arg;
      } else {
        $args[] = $arg;
      }
    }

    // The name comes from the permission map, never from the request: a function
    // that isn't listed there is refused, and one this page doesn't have does nothing.
    $fn = self::known_function($requested);
    if ($fn === null) {
      http_response_code(403);
      exit();
    }
    if (!function_exists($fn)) exit();
    if (!(new self)->permitted($fn, $args)) {
      http_response_code(403);
      exit();
    }

    $ret = $fn(...$args);
    if (is_array($ret) || is_object($ret)) {
      if (!headers_sent()) header('Content-Type: application/json; charset=utf-8');
      echo json_encode($ret, JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
    } else {
      echo $ret;
    }
    exit();
  }

  // The listed function whose name is $name, or null.
  private static function known_function (mixed $name) : ?string {
    if (!is_string($name)) return null;
    foreach (self::FUNCTIONS as $known) {
      if ($known === $name) return $known;
    }
    return null;
  }

  // Every function the browser may call: the keys of the permission map below.
  private const FUNCTIONS = array(
    'clear_editSpace', 'display_chat', 'display_all', 'display_chat_room', 'list_players',
    'room_list', 'show_tab', 'display_tabs', 'broadcast_form', 'room_edit_form',
    'list_chat_rooms', 'delete_chat_room', 'lock_room', 'lock_player', 'eye_player',
    'reset_room', 'reset_user', 'change_dawn_reset', 'display_add_dialog',
    'display_edit_dialog', 'display_eye_dialog', 'delete_loc', 'delete_exit', 'delete_item',
    'delete_item_temp', 'list_locs', 'list_exits', 'list_items', 'list_item_temps',
    'display_add_locs', 'display_add_exits', 'display_add_items', 'display_add_item_temps',
    'display_add_players', 'display_edit_locs', 'display_edit_exits', 'display_edit_items',
    'display_edit_item_temps', 'display_edit_players', 'show_physics_tab',
    'display_physics_tabs', 'display_goa', 'vote_table', 'getPlayer', 'getGame', 'get_stat',
    'calcTime', 'timezone_chart', 'edit_dialog', 'update_comment',
  );

  // The permission map: every function the browser may call, with the rule
  // that decides who may call it. A function that isn't listed is refused.
  // To add a new AJAX function, list it here with its rule.
  //
  // The rules follow the secrecy pledge; the helpers are in permissions.php.
  // $args are the function's arguments as sent by the browser. A rule may
  // replace some of them (a user ID becomes the logged-in user's ID) before
  // the function runs. IDs are checked but passed on unchanged, because some
  // functions echo them back into the page with their zero padding.
  function permitted (string $fn, array &$args) : bool {
    global $uid;
    require_once __DIR__ . '/permissions.php';

    $id = fn (array $a, int $i) : int => perm_id($a[$i] ?? null);

    // Anyone logged in.
    $public = fn (array &$a) : bool => perm_logged_in();
    // An editor of the game whose ID is argument $g.
    $editor = fn (int $g) => fn (array &$a) : bool => can_edit_game($id($a, $g));
    // An editor of the game that the record in argument $r belongs to.
    $editor_of = fn (string $table, int $r) =>
      fn (array &$a) : bool => can_edit_game(record_game_id($table, $id($a, $r)));
    // An editor of game $g, where the record in argument $r belongs to that game.
    $editor_with = fn (string $table, int $g, int $r) =>
      fn (array &$a) : bool => can_edit_game($id($a, $g))
        && record_game_id($table, $id($a, $r)) === $id($a, $g);
    // A player or moderator of the game whose ID is argument $g.
    $participant = fn (int $g) => fn (array &$a) : bool => is_game_participant($id($a, $g));
    // Someone who may read the chat room in argument $r.
    $reader = fn (int $r) => fn (array &$a) : bool => can_read_chat_room($id($a, $r));
    // About the logged-in user only: argument $u becomes their ID.
    $self = function (int $u) use ($uid) {
      return function (array &$a) use ($u, $uid) : bool {
        if (!perm_logged_in() || !array_key_exists($u, $a)) return false;
        $a[$u] = (int) $uid;
        return true;
      };
    };
    // Every one of these rules, in order.
    $all = fn (callable ...$rules) => function (array &$a) use ($rules) : bool {
      foreach ($rules as $rule) {
        if (!$rule($a)) return false;
      }
      return true;
    };

    // edit_dialog and update_comment have three versions. The ones on
    // show_game_stats.php and show_user_games_played.php already use the
    // logged-in user; the moderator one takes the user ID from the browser.
    $mod_comment = fn (string $name) : bool => function_exists($name)
      && str_ends_with((string) (new ReflectionFunction($name))->getFileName(), '/players/show_user_games_modded.php');

    $rules = array(
      // Game editing (edit_game_functions.php, players/edit_profile_functions.php)
      'clear_editSpace'   => $public,

      // Chat (game_chat_functions.php, configure_chat_functions.php)
      'display_chat'      => function (array &$a) use ($id, $uid) : bool {
        $room_id = $id($a, 0);
        if (!can_read_chat_room($room_id)) return false;
        // The real status and the logged-in user, not the browser's.
        $status = game_effective_status(record_game_id('Chat_rooms', $room_id));
        $a = array($a[0], $status, (int) $uid);
        return true;
      },
      'display_all'       => function (array &$a) use ($id) : bool {
        $game_id = $id($a, 0);
        return perm_logged_in()
          && (game_effective_status($game_id) === 'Finished' || can_edit_game($game_id));
      },
      'display_chat_room' => $all($reader(0), $self(1)),
      'list_players'      => $all($reader(0), $self(2)),
      'room_list'         => $all($participant(0), $self(1)),
      'show_tab'          => function (array &$a) use ($id, $self) : bool {
        // Only the game's players and moderators use these tabs.
        if (!is_game_participant($id($a, 2))) return false;
        // Tab 4 is the moderator's controls.
        if ($id($a, 0) === 4 && !can_edit_game($id($a, 2))) return false;
        return $self(1)($a);
      },
      'display_tabs'      => $public,
      'broadcast_form'    => $editor(0),
      'room_edit_form'    => $editor_with('Chat_rooms', 0, 1),
      'list_chat_rooms'   => $editor(0),
      'delete_chat_room'  => $editor_of('Chat_rooms', 0),
      'lock_room'         => $editor_of('Chat_rooms', 0),
      'lock_player'       => $editor_of('Chat_rooms', 0),
      'eye_player'        => $editor_of('Chat_rooms', 0),
      'reset_room'        => $editor_of('Chat_rooms', 0),
      'reset_user'        => $editor_of('Chat_rooms', 0),
      'change_dawn_reset' => $editor(0),
      'display_add_dialog'  => $editor(0),
      'display_edit_dialog' => $editor_with('Chat_rooms', 0, 1),
      'display_eye_dialog'  => $editor_with('Chat_rooms', 0, 1),

      // Physics (configure_physics_functions.php)
      'delete_loc'        => $editor_of('Locations', 0),
      'delete_exit'       => $editor_of('Exits', 0),
      'delete_item'       => $editor_of('Items', 0),
      'delete_item_temp'  => $editor_of('Item_templates', 0),
      'list_locs'         => $editor(0),
      'list_exits'        => $editor(0),
      'list_items'        => $editor(0),
      'list_item_temps'   => $editor(0),
      'display_add_locs'       => $editor(0),
      'display_add_exits'      => $editor(0),
      'display_add_items'      => $editor(0),
      'display_add_item_temps' => $editor(0),
      'display_add_players'    => $editor(0),
      'display_edit_locs'       => $editor_with('Locations', 0, 1),
      'display_edit_exits'      => $editor_with('Exits', 0, 1),
      'display_edit_items'      => $editor_with('Items', 0, 1),
      'display_edit_item_temps' => $editor_with('Item_templates', 0, 1),
      'display_edit_players'    => $editor(0),
      'show_physics_tab'  => $all($editor(2), $self(1)),
      'display_physics_tabs' => $public,

      // Other pages
      'display_goa'       => $editor(0),
      'vote_table'        => $public,
      // Name and title search, also used on show_active.php and
      // show_ranks.php, which don't require a login.
      'getPlayer'         => fn (array &$a) : bool => true,
      'getGame'           => fn (array &$a) : bool => true,
      'get_stat'          => $public,
      'calcTime'          => $public,
      'timezone_chart'    => $public,
      'edit_dialog'       => $mod_comment('edit_dialog') ? $self(0) : $public,
      'update_comment'    => $mod_comment('update_comment') ? $self(0) : $public,
    );

    return isset($rules[$fn]) && $rules[$fn]($args);
  }

  // The script tag for the browser side, after this page's address (where calls go).
  // ?v= is the file's time: browsers keep the script for a year (assets/js/.htaccess),
  // and a changed file gets a new address.
  static function init () : void {
    // The real script and query string: on a pretty URL (/player/<name>) Apache has
    // already rewritten both.
    $url = (string) ($_SERVER['SCRIPT_NAME'] ?? '');
    if (($_SERVER['QUERY_STRING'] ?? '') !== '') {
      $url .= '?' . $_SERVER['QUERY_STRING'];
    }
    $script = '/assets/js/remote_call.js?v=' . (int) @filemtime(__DIR__ . '/../assets/js/remote_call.js');
?>
<script type="text/javascript">var this_url = <?=js_value($url)?>;</script>
<script type="text/javascript" src="<?=$script?>"></script>
<?php
  }
}

RemoteCall::handle_request();
