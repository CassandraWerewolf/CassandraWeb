-- game_delete_rows: delete a set of games (a game and its sub-threads) and
-- every row that belongs to them.
--
-- Access: none
-- Called by: game_delete and game_subthread_delete, inside their transactions.
--   The caller fills the temporary table games_to_delete (id, depth: 0 for the
--   game, 1 for its sub-threads, 2 for theirs) and drops it afterward.
-- Parameters: none (the set comes from games_to_delete)
-- Returns: nothing
-- Errors: none of its own; a foreign-key refusal (1451) if a row of another
--   game still points at one of these (a player of another game standing in
--   one of their locations, say), which rolls back the caller's whole delete.
--
-- The whole set goes table by table, children before parents, so a link
-- between games of the set (a game's item template opening a sub-thread's
-- chat room) never blocks a step; the Games rows go last, deepest first. The
-- old delete triggers (Games_bd, Chat_rooms_bd) still fire but find
-- nothing left. Another game's location that opens into one of these games
-- (Locations.subgame_id) loses that link.
--
-- Each statement names games_to_delete once: MariaDB can't open a temporary
-- table twice in one statement.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_delete_rows`()
  COMMENT 'Delete a set of games (a game and its sub-threads) and every row that belongs to them.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Delete the games in games_to_delete and every row that belongs to them'
BEGIN
  DECLARE v_id int unsigned;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_games CURSOR FOR SELECT id FROM games_to_delete ORDER BY depth DESC, id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

  -- Orders (they point at items, exits and players).
  DELETE FROM Item_orders WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Move_orders WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Game_orders WHERE game_id IN (SELECT id FROM games_to_delete);

  -- Chat, before the seats (places and lines point at seats): what hangs off
  -- messages, read pointers, places, then the messages newest first (a reply
  -- or quote points at an earlier message). The rooms go after the seats (a
  -- seat points at its mod chat room).
  DELETE x FROM Chat_thread_reads x JOIN Chat_rooms r ON r.id = x.room_id
   WHERE r.game_id IN (SELECT id FROM games_to_delete);
  DELETE x FROM Chat_message_edits x JOIN Chat_messages cm ON cm.id = x.message_id JOIN Chat_rooms r ON r.id = cm.room_id
   WHERE r.game_id IN (SELECT id FROM games_to_delete);
  DELETE x FROM Chat_reactions x JOIN Chat_messages cm ON cm.id = x.message_id JOIN Chat_rooms r ON r.id = cm.room_id
   WHERE r.game_id IN (SELECT id FROM games_to_delete);
  DELETE x FROM Chat_mentions x JOIN Chat_messages cm ON cm.id = x.message_id JOIN Chat_rooms r ON r.id = cm.room_id
   WHERE r.game_id IN (SELECT id FROM games_to_delete);
  DELETE x FROM Chat_reads x JOIN Chat_rooms r ON r.id = x.room_id
   WHERE r.game_id IN (SELECT id FROM games_to_delete);
  -- What Web Push told each person about these rooms (rebuild migration 42).
  DELETE x FROM Push_room_state x JOIN Chat_rooms r ON r.id = x.room_id
   WHERE r.game_id IN (SELECT id FROM games_to_delete);
  DELETE cu FROM Chat_users cu JOIN Chat_rooms r ON r.id = cu.room_id
   WHERE r.game_id IN (SELECT id FROM games_to_delete);
  DELETE f FROM Chat_former_places f JOIN Chat_rooms r ON r.id = f.room_id
   WHERE r.game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Chat_messages
   WHERE room_id IN (SELECT r.id FROM Chat_rooms r WHERE r.game_id IN (SELECT id FROM games_to_delete))
   ORDER BY id DESC;

  -- Items, before the seats and locations that hold them (rebuild migration 36).
  DELETE FROM Items WHERE game_id IN (SELECT id FROM games_to_delete);

  -- Automod's log of these games (rebuild migration 39), and the outbox post
  -- an automod game waits for (Games.automod_wait_action_id points at it).
  DELETE FROM AM_game_log WHERE game_id IN (SELECT id FROM games_to_delete);
  UPDATE Games SET automod_wait_action_id = NULL
   WHERE automod_wait_action_id IS NOT NULL AND id IN (SELECT id FROM games_to_delete);
  -- What BGG was to be told about these games (rebuild migration 30), sent
  -- or not: it points at their seats.
  DELETE FROM Bgg_actions WHERE game_id IN (SELECT id FROM games_to_delete);
  -- Seats: what their handovers moved (rebuild migration 31), who held them,
  -- then the seats (they point at locations, chat rooms and automod roles).
  DELETE m FROM Seat_vote_moves m JOIN Players p ON p.id = m.holder_id
   WHERE p.game_id IN (SELECT id FROM games_to_delete);
  -- Players' private notes on the seats (rebuild migration 38).
  DELETE n FROM Player_notes n JOIN Seats s ON s.id = n.seat_id
   WHERE s.game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Players WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Seats WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Moderators WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Guests WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Former_moderators WHERE game_id IN (SELECT id FROM games_to_delete);

  -- The physics world (its items went before the seats): exit links, exits,
  -- locations, item templates.
  DELETE le FROM Loc_exits le JOIN Locations l ON l.id = le.loc_from_id
   WHERE l.game_id IN (SELECT id FROM games_to_delete);
  DELETE le FROM Loc_exits le JOIN Locations l ON l.id = le.loc_to_id
   WHERE l.game_id IN (SELECT id FROM games_to_delete);
  DELETE le FROM Loc_exits le JOIN Exits e ON e.id = le.exit_id
   WHERE e.game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Exits WHERE game_id IN (SELECT id FROM games_to_delete);
  UPDATE Locations SET subgame_id = NULL WHERE subgame_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Locations WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Item_templates WHERE game_id IN (SELECT id FROM games_to_delete);

  -- Settings, physics runs, competition and award rows.
  DELETE FROM Auto_dusk WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Physics_processing WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM CC_info WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Wolfy_games WHERE game_id IN (SELECT id FROM games_to_delete);
  -- Web Push: the games' mutes and the reminders sent (rebuild migration 42).
  DELETE FROM Push_game_mutes WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Push_reminders WHERE game_id IN (SELECT id FROM games_to_delete);

  -- The threads: day log and votes point at posts, so they go first.
  DELETE FROM Game_day_log WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Votes WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Tally WHERE game_id IN (SELECT id FROM games_to_delete);
  DELETE FROM Posts WHERE game_id IN (SELECT id FROM games_to_delete);

  -- The chat rooms.
  DELETE FROM Chat_rooms WHERE game_id IN (SELECT id FROM games_to_delete);

  -- The games themselves, sub-threads before their parents.
  OPEN c_games;
  each_game: LOOP
    FETCH c_games INTO v_id;
    IF v_done THEN
      LEAVE each_game;
    END IF;
    DELETE FROM Games WHERE id = v_id;
  END LOOP;
  CLOSE c_games;
END
