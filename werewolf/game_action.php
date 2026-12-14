<?php

include_once "php/accesscontrol.php";
include_once "php/db.php";
include_once "php/common.php";
include_once "configure_physics_functions.php";
include_once "php/permissions.php";
include_once "php/game_orders.php";

dbConnect();

// Every request here is a player's own order or lock, so it always uses the
// logged-in user, never a user ID from the form, and only someone who holds
// a seat in a game that is In Progress may send one.
$ga_user_id = (int) $uid;
$ga_game_id = perm_id($_REQUEST['game_id'] ?? null);
if ( ! is_current_player($ga_game_id) || game_effective_status($ga_game_id) !== 'In Progress' ) {
  error("Only a player in this game can send orders while it is in progress.");
}


/**
 * Like error(): show $msg and go back to the chat page. It also leaves a flag
 * that game_chat.js reads on its way back, so the Game Orders tab is redrawn and
 * shows the change at once. Refusals use error(), which keeps what was typed.
 */
function order_done(string $msg): never {
?>
<html>
<head>
<script>
alert(<?=json_encode($msg)?>);
try { sessionStorage.setItem("cassy_orders_changed", "1"); } catch (e) {}
history.back();
</script>
</head>
<body></body>
</html>
<?php
  exit;
}

if ( isset($_POST['submit']) || isset($_POST['cancel'])) {
  // The order rules are shared with the mobile app (php/game_orders.php), which
  // checks each choice against what the order form offers. The day is always the
  // game's current day; the form's own day field is no longer used.
  // The action list holds the actions and a "Cancel <action>" choice for each
  // order that counts today (value "cancel:<action>"). A form left open from
  // before may still send the old cancel button instead.
  $desc = (string) ($_POST['desc'] ?? '');
  $cancel = isset($_POST['cancel']);
  $seat = game_order_seat($ga_user_id, $ga_game_id);
  if ( $seat !== null && ! in_array($desc, $seat['actions'], true) && str_starts_with($desc, ORDER_CANCEL_PREFIX) ) {
    $desc = substr($desc, strlen(ORDER_CANCEL_PREFIX));
    $cancel = true;
  }
  $target_id = null;
  if ( isset($_POST['target_id']) && $_POST['target_id'] !== '' ) {
    $target_id = ctype_digit((string) $_POST['target_id']) ? (int) $_POST['target_id'] : -1;
  }
  $room_ids = [];
  foreach ( game_order_rooms($ga_user_id, $ga_game_id) as $room ) {
    if ( isset($_POST['room_'.$room['id']]) ) {
      $room_ids[] = $room['id'];
    }
  }
  $done = game_order_submit($ga_user_id, $ga_game_id, $desc, $target_id,
    isset($_POST['user_text']) ? (string) $_POST['user_text'] : null, $room_ids, $cancel);
  if ( isset($done['refusal']) ) {
    error(ORDER_REFUSALS[$done['refusal']]);
  }
  if ( $cancel ) {
    order_done("Your Game Order has been canceled.");
  } else {
    order_done("Your Game Order has been recorded.");
  }
} elseif ( $_SERVER['REQUEST_METHOD'] === 'POST' && in_array($_POST['action'] ?? '', ['lock', 'unlock'], true) ) {
  // A POST, so the site's CSRF check (php/accesscontrol.php) covers it.
  $lock = $_POST['action'] === 'lock';
  $refusal = game_order_set_lock($ga_user_id, $ga_game_id, $lock);
  if ( $refusal !== null ) {
    error(ORDER_REFUSALS[$refusal]);
  }
  if ( $lock ) {
    order_done("Your game actions have been locked.  They will be unlocked at dawn, unless you manually unlock them first.");
  } else {
    order_done("Your game actions have been unlocked.  You may modify your orders, however in order to hasten processing of dawn you must relock them.");
  }
} else { # possibly physics orders
  $game_id = $ga_game_id;
  $sub_id = $ga_user_id;
  $sql = sprintf("select original_id from Players_all where user_id=%s and game_id=%s and type in ('player','replacement')",quote_smart($sub_id),quote_smart($game_id));
  $result = mysql_query($sql);
  $user_id = mysql_result($result,0,0);  
  $sql = sprintf("select modchat_id from Players where user_id=%s and game_id=%s",quote_smart($user_id),quote_smart($game_id));
  $result = mysql_query($sql);
  if (mysql_num_rows($result) > 0) {
    $modchat = mysql_result($result,0,0);
  }
  
  if ( isset($_POST['submit_move']) || isset($_POST['cancel_move'])) {
    # cancel previous move order
    $sql = sprintf("update Move_orders set status='canceled' where status='active' and user_id=%s and game_id=%s",quote_smart($user_id),quote_smart($game_id));
    $result = mysql_query($sql);
    if (isset($_POST['submit_move'])) {
	  $sql_imm = sprintf("select frequency from Physics_processing where game_id=%s and type='movement'",quote_smart($game_id));
	  $result_imm = mysql_query($sql_imm);
	  $processing = 'none';
	  if (mysql_num_rows($result_imm) > 0) {
	    $processing = mysql_result($result_imm,0,0);
	  }
      if ($modchat != "") {
        $sql = sprintf("select name from Exits where id=%s",quote_smart($_POST['exit']));
        $result = mysql_query($sql);
        $exit_name = mysql_result($result,0,0);
        $sql = sprintf("insert into Chat_messages (id, room_id, user_id, message, post_time) values (NULL, %s,%s,%s, now() )",quote_smart($modchat),quote_smart($sub_id),quote_smart(sprintf("<b>Move: %s</b>",$exit_name)));
        $result = mysql_query($sql);    
      }	  
	  if ($processing == "immediate")
	  {
		$order['user_id'] = $user_id;
		$order['game_id'] = $game_id;
		$order['exit_id'] = $_POST['exit'];
		process_movement_order_ex($game_id, $order);
		error("Your Move Order has been processed.");
	  }
	  else
	  {
		$sql = sprintf("insert into Move_orders (id, user_id, game_id, exit_id) values (NULL, %s, %s, %s)",quote_smart($user_id),quote_smart($game_id),quote_smart($_POST['exit']));
		$result = mysql_query($sql);
		error("Your Move Order has been recorded.");
	  }      
    } else {
      if ($modchat != "") {
        $sql = sprintf("insert into Chat_messages (id, room_id, user_id, message, post_time) values (NULL, %s,%s,%s, now() )",quote_smart($modchat),quote_smart($sub_id),quote_smart("<b>Move order canceled</b>"));
        $result = mysql_query($sql);       
      }
      error("Your Move Order has been canceled.");
    }
  } elseif ( isset($_POST['submit_pickup']) || isset($_POST['cancel_pickup'])) {
    # cancel previous pickup order
    $item_id = $_POST['rem_item'];
    $sql = sprintf("update Item_orders set status='canceled' where status='active' and user_id=%s and game_id=%s and item_id=%s",quote_smart($user_id),quote_smart($game_id),quote_smart($item_id));
    $result = mysql_query($sql);
    if ($modchat != "") {
      $sql = sprintf("select name from Items where id=%s",quote_smart($item_id));
      $result = mysql_query($sql);
      $item_name = mysql_result($result,0,0);
    }
    if (isset($_POST['submit_pickup'])) {
	  $sql_imm = sprintf("select frequency from Physics_processing where game_id=%s and type='item'",quote_smart($game_id));
	  $result_imm = mysql_query($sql_imm);
	  $processing = 'none';
	  if (mysql_num_rows($result_imm) > 0) {
	    $processing = mysql_result($result_imm,0,0);
	  }	
      if ($modchat != "") {
        $sql = sprintf("insert into Chat_messages (id, room_id, user_id, message, post_time) values (NULL, %s,%s,%s, now() )",quote_smart($modchat),quote_smart($sub_id),quote_smart("<b>Pickup $item_name</b>"));
        $result = mysql_query($sql);       
      }
	  if ($processing == "immediate")
	  {
	    $order_b["user_id"] = $user_id;
		$order_b["game_id"] = $game_id;
		$order_b["item_id"] = quote_smart($item_id);
		$order_b["target_id"] = $user_id;
		$order_b["target_type"] = 'user';
		process_item_order_ex($game_id, $order_b);
		error("Your Pickup Order has been processed.");
	  }	  
	  else {
        $sql = sprintf("insert into Item_orders (id, user_id, game_id, item_id, target_id, target_type) values (NULL, %s, %s, %s, %s,'user')",quote_smart($user_id),quote_smart($game_id),quote_smart($item_id),quote_smart($user_id));
        $result = mysql_query($sql);    
        error("Your Pickup Order has been recorded.");
	  }
    } else {     
      if ($modchat != "") {
        $sql = sprintf("insert into Chat_messages (id, room_id, user_id, message, post_time) values (NULL, %s,%s,%s, now() )",quote_smart($modchat),quote_smart($sub_id),quote_smart("<b>Pickup $item_name canceled</b>"));
        $result = mysql_query($sql);       
      }
      error("Your Pickup Order has been canceled.");    
    }
    $result = mysql_query($sql);
  } elseif ( isset($_POST['submit_inv']) || isset($_POST['cancel_inv'])) {
	  $sql_imm = sprintf("select frequency from Physics_processing where game_id=%s and type='item'",quote_smart($game_id));
	  $result_imm = mysql_query($sql_imm);
	  $processing = 'none';
	  if (mysql_num_rows($result_imm) > 0) {
	    $processing = mysql_result($result_imm,0,0);
	  }  
    $inv_sql = sprintf("select * FROM Items where game_id=%s and owner_type='user' and owner_ref_id=%s", quote_smart($game_id), quote_smart($user_id));  
    $inv_result = mysql_query($inv_sql);
    while ($item = mysql_fetch_array($inv_result)) {
      $sql_order = sprintf("update Item_orders set status='canceled' where status='active' and user_id=%s and game_id=%s and item_id=%s",quote_smart($user_id),quote_smart($game_id),quote_smart($item['id']));
      $result_order = mysql_query($sql_order);    
      $item_name = $item['name'];  
      $item_id = $item['id'];
      if (isset($_POST['submit_inv']) && isset($_POST["item_$item_id"]) && $_POST["item_$item_id"] != 'keep') {
        $order = $_POST["item_$item_id"];
        $target_id = $order == 'drop' ? $_POST['loc_id'] : $_POST["target_$item_id"];
        $target_type = $order == 'drop' ? 'loc' : 'user';      
		if ($processing == "immediate") {
	      $order_a["user_id"] = $user_id;
		  $order_a["game_id"] = $game_id;
		  $order_a["item_id"] = quote_smart($item_id);
		  $order_a["target_id"] = $target_id;
		  $order_a["target_type"] = $target_type;
		  process_item_order_ex($game_id, $order_a);
		} else {
          $sql_order = sprintf("insert into Item_orders (id, user_id, game_id, item_id, target_id, target_type) values (NULL, %s, %s, %s, %s, %s)",quote_smart($user_id), quote_smart($game_id),quote_smart($item_id),quote_smart($target_id), quote_smart($target_type));
          $result_order = mysql_query($sql_order);
		}
        if ($modchat != "") {
          $target_name = "";
          if ($order == 'pass') {
		    $target_name = get_alias($game_id, $target_id);
          }
          $sql = sprintf("insert into Chat_messages (id, room_id, user_id, message, post_time) values (NULL, %s,%s,%s, now() )",quote_smart($modchat),quote_smart($sub_id),quote_smart("<b>$order $item_name $target_name</b>"));
          $result = mysql_query($sql);       
        }             
      } else {          
        if ($modchat != "") {
          $sql = sprintf("insert into Chat_messages (id, room_id, user_id, message, post_time) values (NULL, %s,%s,%s, now() )",quote_smart($modchat),quote_smart($sub_id),quote_smart("<b>Keep $item_name</b>"));
          $result = mysql_query($sql);       
        }
      }
    }  
	if ($processing == "immediate") {
	  error("Your Inventory Orders have been processed.");           
	} else {
      error("Your Inventory Orders have been recorded.");           
	}
  } else {
    error("Invalid page request.");
  }
}
?>
