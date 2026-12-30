# Review a change for permission and secrecy leaks

Copy this into your AI coding tool and fill in the blanks.

---

**Change to review:** <a branch, a pull request, or "the working tree">.

**Read first:** `AGENTS.md`, `docs/dev/api.md`, `docs/dev/database.md`.

Werewolf is a game of hidden information, so a leak spoils games. For every changed endpoint,
procedure, live event, notification and page, check:

1. **Who may call it:** the route's `login` or `maxLevel`, the procedure's `Access:` line, and
   the game rules inside the procedure (moderator, seat holder, alive, phase, read window).
   Anyone who knows a game's roles stays out of its seats and guest list: its moderators and
   former moderators (`perm_was_moderator`) are refused by every way to join (sign-up, adding a
   player, a replacement) and by the guest list.
2. **What it answers:** roles, sides, aliases' owners, hidden messages and moderator comments
   only to those allowed, per game state (Sign-up, In Progress, Finished, a sub-thread).
3. **Ids from the browser:** "who is asking" comes from the session, never the request.
4. **Not found and not allowed look the same** (404), so ids can't be probed.
5. **Presence:** nothing tells anyone that a player is online, typing elsewhere, or active in
   a room they can't read (counts, timestamps, badges, notifications).
6. **Avatars and names:** no avatar under an alias; an alias never shown next to a real name.
   A removed chat member's old lines keep their alias: anything that deletes a `Chat_users` place
   while its messages stay goes through `chat_place_delete`, and anything that names a message's
   author falls back to `Chat_former_places` as `chat_message_rows` does.
7. **Text:** stored HTML is cleaned (`safeHtml`); nothing is shown as raw HTML.
8. **Tests:** a permission-matrix test covers each new rule.

**Report:** each problem with the file and line, the viewer who sees too much, and the fix.
Say plainly if you found none.
