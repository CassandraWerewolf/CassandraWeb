# Cassandra desktop site (web/)

The rebuilt desktop site: Vue 3, Vuetify 4, Pinia and Vue Router, in the classic look
(the old site's colours, fonts and plain bordered tables), with every table a
Vuetify data table players can sort and customize. Part of the main-site rebuild
(phase 2: mockups).

## Run the mockup

The mockup reads a snapshot of real data from the dev VM. The snapshot is real data,
so it is git-ignored and stays on this Mac.

```sh
cd web
npm install
# Take the snapshot (re-run it for fresh data):
ssh todd@172.16.69.50 'cd ~/cassy-test && docker compose exec -T web php' \
  < mock/export-front-page.php > public/mock/front-page.json
# A game's page, tally and vote log (any BGG thread id; 3526360 is game 3612):
ssh todd@172.16.69.50 'cd ~/cassy-test && docker compose exec -T web php -- 3526360' \
  < mock/export-game.php > public/mock/game-3526360.json
# A player's stats, games played and games modded (the mockup lists xandryyte and Beowulf):
for p in xandryyte Beowulf; do
  ssh todd@172.16.69.50 "cd ~/cassy-test && docker compose exec -T web php -- $p" \
    < mock/export-player.php > public/mock/player-$p.json
done
npm run dev          # http://localhost:5180, /game/3526360, /player/Beowulf
npm run typecheck
```

## Vuetify first

Every piece is a Vuetify component, except these, which are hand-written on purpose:

- **The old 16 px marker icons** (signed up, new chat, needs a replacement, complexity
  badges) are plain `<img>` tags inside table cells. `v-img` is a block-level,
  responsive image with wrappers; it doesn't sit inline beside text.
- **The footer's Discord badge** is a plain `<img>` in its link, for the same reason:
  it sits in a line of text. (The "Powered by BGG" logo stands alone, so it is a `v-img`.)
- **Action links** (`ActionLink`: sign up, replace a player, moderator tools) are a plain
  `<a href="#">` with a click handler, so they look like the classic links but send a
  request instead of opening an address (no action is a GET link, and no `javascript:`
  URLs, which the Content Security Policy blocks).
- **Text links** are plain `<a>`, as in the mobile app, so they keep the classic
  blue / navy / red-on-hover look.
- **The footer's link lists** are plain `<ul>`: a `v-list` draws menu rows, not a
  classic link list.
- **Column resizing** (`src/vuetify-ext/`): Vuetify 4 has no resizable columns, so
  the drag handle is hand-written. Everything around it is built the way Vuetify builds
  its own table features, to offer upstream later (see `src/vuetify-ext/README.md`).
- **The Notes column's cell preview** is a plain `<a href="#">` that opens a `v-menu`,
  like the action links.
- **`src/styles/classic.css`** sets the classic colours and sizes on Vuetify's own
  table variables; it adds no components.

## Versions

Exact versions, the latest when added. TypeScript stays on 6.0.3 because `vue-tsc`
3.4.4 can't run with TypeScript 7 (`ERR_PACKAGE_PATH_NOT_EXPORTED ./lib/tsc`), as in
mobile/. Re-check when a new `vue-tsc` ships.

## Mockup-only parts

- The game page's "Mockup view" bar picks who is looking (`?as=player|mod|admin`) and
  can show a finished game as if it were running (`?status=progress`) or in sign-up
  (`?status=signup`), so the rules for hidden roles and the sign-up tools can be seen.
  The Moderator Controls' "(mockup: show the tally as off)" link shows the form that
  turns the auto tally on, since game 3612's tally is already on. On the real site the API sends each viewer only what they
  may see.
- The game page's editors (`FieldEditor`, `GameDetailsTable`, `SeatEditor`, "Edit all
  seats", `ModControls`) change the loaded game until you reload, and a snackbar shows the request the
  real site would send (`src/lib/gameEdits.ts`, `src/stores/mockSave.ts`). Nothing is sent.
- Action links, and the comment pencils on the player pages, open "Not in the mockup",
  saying what they would do.
- The player pages' "Mockup view" bar shows them as the player themself or as someone
  else (`?as=self|other`; without it, your own page is Beowulf's).
- Player notes (the players table's Notes column) are kept in this browser
  (localStorage `cassandra.notes`); the real site keeps them in `Player_notes`.
