-- Undoes 2026-12-guests.sql. Deploy the code from before that change first
-- (the game page, chat setup and the chat permission read the table).
-- The guest lists are lost, and so is every guest's chat place: their messages
-- stay, under their own name (the alias goes with the place).

DELETE cu FROM Chat_users cu
  JOIN Chat_rooms r ON r.id = cu.room_id
  JOIN Guests g ON g.game_id = r.game_id AND g.user_id = cu.user_id
 WHERE cu.seat_id IS NULL;
DROP TABLE `Guests`;
