<!-- A table in the classic look: a title bar with the column picker, and a sortable
     v-data-table. Click a heading to sort (again to reverse, a third time to go back to
     the usual order); click another heading to sort by it too. Drag a heading's right
     edge to resize its column (ResizableDataTable, our Vuetify-style add-on). The
     columns shown, the sort and the widths are kept per table (`id`) in the tables
     store, on this device. On a game's pages (`game` set), the column picker's "Only
     for this game" switch gives the table a layout of its own for that game. Cell slots (#item.<key>) pass straight through to the v-data-table. -->
<script setup lang="ts" generic="R extends object">
import { mdiTableColumn } from '@mdi/js'
import { computed, useSlots } from 'vue'
import type { Column } from '@/lib/columns'
import { useTablesStore, type SortItem } from '@/stores/tables'
import ResizableDataTable from '@/vuetify-ext/ResizableDataTable.vue'
import type { ColumnWidths } from '@/vuetify-ext/dataTableResize'

const props = withDefaults(
  defineProps<{
    /** Names the table's saved choices: "front.signupAll", "game.players". */
    id: string
    /** The game (thread) whose page this is: offers that game a layout of its own. */
    game?: string
    title: string
    columns: Column<R>[]
    rows: R[]
    empty?: string
    itemValue?: string
    /** Extra attributes per row (a class, a style). */
    rowProps?: (row: R) => Record<string, unknown>
    /** Show only the rows with this text in a shown column (Vuetify's own search). */
    search?: string
  }>(),
  { game: undefined, empty: 'Nothing to show.', itemValue: 'id', rowProps: undefined, search: undefined },
)
const tables = useTablesStore()
const slots = useSlots()

/** The saved layout in use: this game's own, or the one every game shares. */
const layout = computed(() => tables.layoutFor(props.id, props.game))
const ownLayout = computed({
  get: () => layout.value !== props.id,
  set: (on: boolean) => tables.setOwnLayout(props.id, props.game!, on),
})

/** The cell slots to hand on to the v-data-table. Read at render time, not in a computed:
 *  slots aren't reactive, and a parent may add one later (as "Edit all seats" does). */
const cellSlots = () => Object.keys(slots).filter((name) => name.startsWith('item.')) as `item.${string}`[]

function shown(c: Column<R>) {
  return c.locked || tables.isColumnShown(layout.value, c.key, c.shown)
}
function toggle(c: Column<R>) {
  if (!c.locked) tables.setColumnShown(layout.value, c.key, c.shown, !shown(c))
}

// Numbers sort as numbers, everything else as text.
function compare(a: string | number, b: string | number) {
  return typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))
}

const headers = computed(() =>
  props.columns.filter(shown).map((c) => ({
    key: c.key,
    title: c.title,
    align: c.align ?? ('start' as const),
    nowrap: !c.wrap,
    sortable: c.sortable !== false,
    ...(c.headerCenter ? { headerProps: { class: 'header-center' } } : {}),
    // What the search box matches in this column.
    ...(c.text ? { value: (row: Record<string, unknown>) => c.text!(row as R) } : {}),
    // A column with its own sort value (a number, a complexity rank) sorts on that
    // while the cell still shows the row's text.
    ...(c.sortValue ? { sortRaw: (a: R, b: R) => compare(c.sortValue!(a), c.sortValue!(b)) } : {}),
  })),
)

const sortBy = computed({
  get: () => tables.getSort(layout.value),
  set: (value: SortItem[]) => tables.setSort(layout.value, value),
})

const widths = computed({
  get: () => tables.getWidths(layout.value),
  set: (value: ColumnWidths) => tables.setWidths(layout.value, value),
})
const resized = computed(() => Object.keys(widths.value).length > 0)

const rowAttrs = computed(() => (props.rowProps ? ({ item }: { item: R }) => props.rowProps!(item) : undefined))
</script>

<template>
  <section :class="{ resized }">
    <v-sheet class="panel-title">
      <slot name="title">{{ title }}</slot>
      <v-menu :close-on-content-click="false" location="bottom end">
        <template #activator="{ props: menu }">
          <v-btn v-bind="menu" :icon="mdiTableColumn" size="x-small" density="compact" class="columns-btn" title="Choose columns" aria-label="Choose columns" />
        </template>
        <v-list density="compact">
          <v-list-subheader>Columns</v-list-subheader>
          <v-list-item v-for="c in columns" :key="c.key" :title="c.title" :disabled="c.locked" @click="toggle(c)">
            <template #prepend>
              <v-checkbox-btn :model-value="shown(c)" :disabled="c.locked" density="compact" @click.stop="toggle(c)" />
            </template>
          </v-list-item>
          <template v-if="resized">
            <v-divider class="my-1" />
            <v-list-item title="Reset column widths" @click="widths = {}" />
          </template>
          <template v-if="game">
            <v-divider class="my-1" />
            <v-list-item :subtitle="ownLayout ? 'Layout: this game only' : 'Layout: every game'">
              <v-switch v-model="ownLayout" label="Only for this game" color="primary" density="compact" hide-details />
            </v-list-item>
          </template>
        </v-list>
      </v-menu>
    </v-sheet>

    <ResizableDataTable
      v-model:sort-by="sortBy"
      v-model:column-widths="widths"
      :headers="headers"
      :items="rows"
      :item-value="itemValue"
      :no-data-text="empty"
      :row-props="rowAttrs"
      :search="search"
    >
      <template v-for="name in cellSlots()" :key="name" #[name]="cell">
        <slot :name="name" v-bind="cell" />
      </template>
    </ResizableDataTable>
  </section>
</template>

<style scoped>
/* Once resized, the table is as wide as its columns, and the title bar with it. */
section.resized {
  width: fit-content;
  max-width: 100%;
}
/* At the right edge, out of the title's way, so the title stays centered. */
.columns-btn {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
}
</style>
