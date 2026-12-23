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
npm run dev          # http://localhost:5180
npm run typecheck
```

## Vuetify first

Every piece is a Vuetify component, except these, which are hand-written on purpose:

- **The old 16 px marker icons** (signed up, new chat, needs a replacement, complexity
  badges) are plain `<img>` tags inside table cells. `v-img` is a block-level,
  responsive image with wrappers; it doesn't sit inline beside text.
- **The footer's Discord badge** is a plain `<img>` in its link, for the same reason:
  it sits in a line of text. (The "Powered by BGG" logo stands alone, so it is a `v-img`.)
- **Text links** are plain `<a>`, as in the mobile app, so they keep the classic
  blue / navy / red-on-hover look.
- **The footer's link lists** are plain `<ul>`: a `v-list` draws menu rows, not a
  classic link list.
- **`src/styles/classic.css`** sets the classic colours and sizes on Vuetify's own
  table variables; it adds no components.

## Versions

Exact versions, the latest when added. TypeScript stays on 6.0.3 because `vue-tsc`
3.4.4 can't run with TypeScript 7 (`ERR_PACKAGE_PATH_NOT_EXPORTED ./lib/tsc`), as in
mobile/. Re-check when a new `vue-tsc` ships.
