# Building pages

Rules for the desktop site (`web/`) and the mobile app (`mobile/`). Each app's README has its
own layout: [web/README.md](../../web/README.md), [mobile/README.md](../../mobile/README.md).

## Both apps

- **Vuetify components first.** Before hand-building anything, look for a component or prop
  that does it: Vuetify's documented API (the Vuetify MCP server, `https://mcp.vuetifyjs.com/mcp`,
  or the docs), then `node_modules/vuetify/lib/components/` for behavior the docs leave out.
  Hand-written markup only where Vuetify has nothing, and say why in a comment.
- **Screens never call the API.** They read Pinia stores and Pinia Colada queries
  (`shared/src/queries/`), which use the shared client (`shared/src/client/`). The query keys are
  fixed there, so the live stream knows what to refresh: a game's queries start with
  `['game', id, …]`.
- **The server decides.** A page shows what the API sent and the server's refusal message; it
  never works out a permission itself. A route declares only what it needs
  (`meta: { login: true }` or `meta: { maxLevel: 2 }`) and the page gate does the rest.
- **Actions are not links to addresses.** A change is a POST, PUT or DELETE sent from a click
  handler. On the desktop it looks like a classic link (a plain `<a href="#">` with a click
  handler). Links that only show a page stay real links (`<router-link>`), so open-in-new-tab
  works.
- **No inline scripts or styles from HTML strings.** The Content-Security-Policy has no
  `unsafe-inline`; Vuetify gets the page's nonce for its theme. Text from players is shown as
  text, or as HTML only after the server cleaned it (`safeHtml`).
- **Words players see:** "Cassandra" (never "Cassy"), "day kill" (never "lynch"), "dusk".
  US English. Code and file names may keep `cassy`.
- **Secrecy:** never show an avatar under an alias or for a hidden member, and nothing that
  hints someone is online or typing outside the room you have open.
- **Times:** the API sends UTC. Show them in the player's chosen zone; BGG time is US Central.

## Desktop: the classic look

- The site keeps the old site's look: its colors, Verdana at 12 px, plain bordered tables with
  22 px rows (`web/src/styles/classic.css` sets them on Vuetify's own variables).
- Every table is a `ClassicTable` (a `v-data-table`): sortable, with columns players can show,
  hide and resize, and saved filters. Logged-in players' layouts are saved on the server.
- **Edit pop-ups open next to the field or row being edited** (`FieldEditor.vue`, a `v-menu`),
  never at the top of the page.
- Chat stays tightly packed, one line per message, no bubbles; a thread opens in a column beside
  the room.

## Mobile: the moonlit look

- Dark first, with a parchment light theme that follows the phone. Fraunces for headings, Inter
  for text, both bundled.
- **Red only ever means "you lead the vote".** Amber means "act soon".
- The tab bar is always visible; pull down to refresh; one live stream keeps screens current.
- The app is for players only: moderators use the full site.

## Before you build

New screens start as a mockup: a real page on sample data in the browser (never a text
sketch), shown for approval before it moves to real data.

## Tests for a page

A component test with the fake API (`web/test/fakeApi.ts`, `mobile/test/mountApp.ts`) for each
state: loading, empty, refused, logged out. If the page is new, add it to the CSP browser test
(`e2e/csp.spec.ts`). More in [testing.md](testing.md).
