<!-- v-data-table with resizable columns: every prop, event and slot of v-data-table
     passes straight through, plus
       v-model:column-widths  widths in px by column key ({} = Vuetify's own layout)
       resizable              false turns the handles off (per column: resizable: false)
     Once a width is set the table uses fixed layout, its width the sum of its columns,
     so it grows and shrinks with them (scrolling sideways when wider than its space).
     A header slot of your own still gets its handle. This is the shape the feature
     would most likely take inside Vuetify (props on VDataTable, the composable in
     dataTableResize.ts); see README.md. -->
<script setup lang="ts">
import { computed, ref, useAttrs, useSlots } from 'vue'
import { useDefaults, type DataTableHeader } from 'vuetify'
import type { VDataTable } from 'vuetify/components'
import DataTableColumnResizer from './DataTableColumnResizer.vue'
import { provideResize, toPixels, type ColumnWidths } from './dataTableResize'

/** Width for a column the player hasn't sized (one just switched on) once others are. */
const UNSIZED_WIDTH = 100

type Header = DataTableHeader & { resizable?: boolean }

const props = withDefaults(defineProps<{ headers: Header[]; resizable?: boolean }>(), { resizable: true })
const widths = defineModel<ColumnWidths>('columnWidths', { default: () => ({}) })
const attrs = useAttrs()
const slots = useSlots()

// Sort arrows and multi-sort numbers follow the table's settings, including the app's
// global VDataTable defaults (createVuetify({ defaults })), as Vuetify's own header does.
const tableDefaults = useDefaults({}, 'VDataTable') as Record<string, unknown>
function setting(name: string, kebab: string): boolean {
  const own = attrs[name] ?? attrs[kebab]
  const value = own ?? tableDefaults[name]
  return value === '' || (!!value && value !== 'false')
}
const multiSort = computed(() => setting('multiSort', 'multi-sort'))
const disableSort = computed(() => setting('disableSort', 'disable-sort'))

const tableRef = ref<InstanceType<typeof VDataTable>>()
const measuring = ref(false)
const sized = computed(() => !measuring.value && Object.keys(widths.value).length > 0)

const columns = computed(() =>
  props.headers.map((h) => ({
    ...h,
    ...(sized.value && h.key ? { width: widths.value[h.key] ?? toPixels(h.width) ?? UNSIZED_WIDTH } : {}),
    headerProps: { ...h.headerProps, 'data-column-key': h.key },
  })),
)
const totalWidth = computed(() => columns.value.reduce((sum, h) => sum + (toPixels(h.width) ?? 0), 0))

provideResize({
  widths,
  columns: computed(() => props.headers),
  resizable: computed(() => props.resizable),
  table: computed(() => tableRef.value?.$el as HTMLElement | undefined),
  measuring,
})

/** Header slots this component fills (to add the handle); every other slot passes through. */
const headerSlots = computed(() =>
  props.resizable ? props.headers.filter((h) => h.key && h.resizable !== false).map((h) => `header.${h.key}` as const) : [],
)
// Read at render time, not in a computed: slots aren't reactive, and a parent may add one later.
const passSlots = () => Object.keys(slots).filter((name) => !headerSlots.value.includes(name as `header.${string}`))

/** The multi-sort number Vuetify shows by a sorted header (1 = sorted first). */
function sortRank(sortBy: readonly { key: string }[], key: string | null) {
  return sortBy.findIndex((s) => s.key === key) + 1
}
</script>

<template>
  <v-data-table
    ref="tableRef"
    :headers="columns"
    :class="{ 'v-data-table--resizable': resizable, 'v-data-table--resized': sized, 'v-data-table--measuring': measuring }"
    :style="sized ? { '--v-data-table-resized-width': `${totalWidth}px` } : undefined"
  >
    <template v-for="name in passSlots()" :key="name" #[name]="slotProps">
      <slot :name="name" v-bind="slotProps ?? {}" />
    </template>

    <template v-for="name in headerSlots" :key="name" #[name]="cell">
      <slot v-if="slots[name]" :name="name" v-bind="cell" />
      <!-- Otherwise Vuetify's own header content, with its class names, so it looks the same. -->
      <div v-else class="v-data-table-header__content">
        <span>{{ cell.column.title }}</span>
        <v-icon v-if="cell.column.sortable && !disableSort" key="icon" class="v-data-table-header__sort-icon" :icon="cell.getSortIcon(cell.column)" />
        <div v-if="multiSort && cell.isSorted(cell.column)" key="badge" class="v-data-table-header__sort-badge">
          {{ sortRank(cell.sortBy, cell.column.key) }}
        </div>
      </div>
      <DataTableColumnResizer :column="cell.column" />
    </template>
  </v-data-table>
</template>

<style>
.v-data-table--resizable > .v-table__wrapper > table > thead > tr > th {
  position: relative;
}
.v-data-table--resized > .v-table__wrapper > table {
  table-layout: fixed;
  width: var(--v-data-table-resized-width);
}

/* Fitting a column: the table at its contents' width, whatever its container. */
.v-data-table--measuring > .v-table__wrapper > table {
  width: max-content;
}

.v-data-table-header__resizer {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  width: 7px;
  cursor: col-resize;
  touch-action: none;
  z-index: 1;
}
/* A thin line, shown on hover, focus and while dragging. */
.v-data-table-header__resizer::after {
  content: '';
  position: absolute;
  inset-block: 3px;
  inset-inline-end: 2px;
  width: 2px;
  border-radius: 1px;
  background: currentColor;
  opacity: 0;
  transition: opacity 0.15s;
}
th:hover > .v-data-table-header__resizer::after {
  opacity: 0.3;
}
.v-data-table-header__resizer:focus-visible {
  outline: none;
}
.v-data-table-header__resizer:focus-visible::after,
.v-data-table-header__resizer--active::after {
  opacity: 0.7;
}
/* While dragging, the whole page shows the resize cursor and nothing gets selected. */
.v-data-table--resizing,
.v-data-table--resizing * {
  cursor: col-resize !important;
  user-select: none !important;
}
</style>
