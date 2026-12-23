# Vuetify-style extensions

Written the way Vuetify writes its own components, with nothing from Cassandra in them,
so they can be offered to Vuetify or published as a small package. Each one follows
Vuetify's patterns: a composable that the table provides and its parts inject
(compare `VDataTable/composables/sort.ts`), BEM class names under the component's
block, a `v-model` for the state, and keyboard and screen-reader support.

## Resizable data table columns

Vuetify 4.4.2 has no column resizing: headers take a fixed `width`, `minWidth` or
`maxWidth`, nothing more. The community add-ons predate Vuetify 4, and some report
that they don't work with `v-data-table`.

**Use:** `ResizableDataTable` takes everything `v-data-table` takes, plus:

| | |
|---|---|
| `v-model:column-widths` | `Record<key, px>`. `{}` (the start) leaves the layout to Vuetify; bind it to save the widths. |
| `resizable` | `false` turns every handle off (default `true`). |
| header `resizable: false` | turns one column's handle off. Header `minWidth` and `maxWidth` limit the drag (default minimum 24 px). |

**For the player:**
- Drag a header's trailing edge. Only that column changes, and the table grows or
  shrinks with it (scrolling sideways when it's wider than its space).
- Escape during a drag puts things back. Double-click (or Enter) fits the column to its
  contents.
- The handle can be focused: Left and Right resize by 10 px (50 with Shift), Home goes
  to the narrowest. Right-to-left layouts are mirrored.

**How it works:**
- The first resize records every column's drawn width, then switches the table to
  `table-layout: fixed` at the sum of its columns (`.v-data-table--resized`).
- The handle is `.v-data-table-header__resizer`, a focusable `role="separator"` with
  `aria-valuenow`, `aria-valuemin` and `aria-valuemax`.
- The header content is Vuetify's own (title, sort icon, multi-sort badge, with
  Vuetify's classes, following the app's global `VDataTable` defaults). A header slot of
  your own replaces it and keeps its handle.

**Inside Vuetify** it would become `resizable` and `columnWidths` props on `VDataTable`
(`makeDataTableResizeProps`, with `useProxiedModel` for the model), a
`createResize`/`provideResize`/`useResize` composable, and the resizer rendered in
`VDataTableHeaders` beside the sort icon. The handle's text would come from the locale
(`$vuetify.dataTable.ariaLabel.resizeColumn`). This version wraps `v-data-table`
from outside, so it needs two workarounds that the built-in one wouldn't:
- It re-creates the default header content in the `header.<key>` slots.
- It reads the global table defaults with `useDefaults`.

**Not covered yet:** headers with `children` (grouped header rows), `fixed` (sticky)
columns, and the virtual and server-side tables (`v-data-table-virtual`,
`v-data-table-server`).
