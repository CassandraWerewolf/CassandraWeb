# Cassandra desktop site (web/)

The rebuilt desktop site: Vue 3, Vuetify 4, Pinia and Vue Router, in the classic look
(the old site's colors, fonts and plain bordered tables), with every table a
Vuetify data table players can sort and customize.

## Run it

From the repo root: `npm install` once, start the API (`npm run dev:api`, see
[server/README.md](../server/README.md)), then:

```sh
cd web
npm run dev          # http://localhost:5180; /api is sent on to the API
npm run typecheck
npm test
```

How pages are built: [docs/dev/ui.md](../docs/dev/ui.md).

## Vuetify first

Every piece is a Vuetify component, except these, which are hand-written on purpose:

- **The old 16 px marker icons** (signed up, new chat, needs a replacement, complexity
  badges) are plain `<img>` tags inside table cells. `v-img` is a block-level,
  responsive image with wrappers; it doesn't sit inline beside text.
- **The footer's Discord badge** is a plain `<img>` in its link, for the same reason:
  it sits in a line of text. (The "Powered by BGG" logo stands alone, so it is a `v-img`.)
- **Action links** (sign up, replace a player, moderator tools) are a plain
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
- **`src/styles/classic.css`** sets the classic colors and sizes on Vuetify's own
  table variables; it adds no components.

## Versions

Exact versions, the latest when added. TypeScript stays on 6.0.3 because `vue-tsc`
3.4.4 can't run with TypeScript 7 (`ERR_PACKAGE_PATH_NOT_EXPORTED ./lib/tsc`), as in
mobile/. Re-check when a new `vue-tsc` ships.
