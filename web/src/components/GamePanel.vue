<!-- One front-page panel: a title bar with the column picker, and the panel's games in
     a sortable table in the classic look. Click a heading to sort (again to reverse,
     a third time to go back to the usual order); Shift-click sorts by more columns.
     The columns shown and the sort are kept in the front-page store. -->
<script setup lang="ts">
import { mdiTableColumn } from '@mdi/js'
import { computed } from 'vue'
import { isWhenFull, type Column, type PanelDef, type PanelRow } from '@/lib/panels'
import { useFrontPageStore, type SortItem } from '@/stores/frontPage'

const props = defineProps<{ panel: PanelDef; rows: PanelRow[] }>()
const store = useFrontPageStore()

/** The Game column can't be hidden: a panel always says which games it lists. */
const LOCKED = 'title'

function shown(c: Column) {
  return store.isColumnShown(props.panel.id, c.key, c.shown)
}
function toggle(c: Column) {
  if (c.key !== LOCKED) store.setColumnShown(props.panel.id, c.key, c.shown, !shown(c))
}

// Numbers sort as numbers, everything else as text.
function compare(a: string | number, b: string | number) {
  return typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))
}

const headers = computed(() =>
  props.panel.columns.filter(shown).map((c) => ({
    key: c.key,
    title: c.title,
    align: c.align ?? ('start' as const),
    // "#" is the one header that doesn't follow its column (see classic.css).
    ...(c.key === 'number' ? { headerProps: { class: 'header-center' } } : {}),
    nowrap: c.key !== LOCKED,
    // A column with its own sort value (a number, a complexity rank) sorts on that
    // while the cell still shows the row's text.
    ...(c.sortValue ? { sortRaw: (a: PanelRow, b: PanelRow) => compare(c.sortValue!(a), c.sortValue!(b)) } : {}),
  })),
)

const sortBy = computed({
  get: () => store.sortBy[props.panel.id] ?? [],
  set: (value: SortItem[]) => {
    store.sortBy[props.panel.id] = value
  },
})

function playersLabel(row: PanelRow) {
  return row.num_players === row.max_players ? `Full/${row.max_players}` : `${row.num_players}/${row.max_players}`
}
</script>

<template>
  <section class="mb-4">
    <v-sheet class="panel-title">
      {{ panel.title }}
      <v-menu :close-on-content-click="false" location="bottom end">
        <template #activator="{ props: menu }">
          <v-btn v-bind="menu" :icon="mdiTableColumn" size="x-small" density="compact" class="columns-btn" title="Choose columns" aria-label="Choose columns" />
        </template>
        <v-list density="compact">
          <v-list-subheader>Columns</v-list-subheader>
          <v-list-item v-for="c in panel.columns" :key="c.key" :title="c.title" :disabled="c.key === LOCKED" @click="toggle(c)">
            <template #prepend>
              <v-checkbox-btn :model-value="shown(c)" :disabled="c.key === LOCKED" density="compact" @click.stop="toggle(c)" />
            </template>
          </v-list-item>
        </v-list>
      </v-menu>
    </v-sheet>

    <v-data-table v-model:sort-by="sortBy" :headers="headers" :items="rows" item-value="id" :no-data-text="panel.empty">
      <template #item.number="{ item }">{{ item.number }})</template>

      <!-- The old 16 px marker icons, inline before the title: plain <img>, as v-img is a block-level image (see the README). -->
      <template #item.title="{ item }">
        <img v-if="item.notifications.needs_replacement" src="/images/i_replace.png" alt="Needs a replacement" title="Needs a replacement" />
        <img v-if="item.notifications.signed_up" src="/images/calendar.png" alt="You're in this game" title="You're in this game" />
        <a v-if="item.notifications.new_chat" :href="`/game/${item.thread_id}/chat`" title="New chat messages">
          <img src="/images/new_message.png" alt="New chat messages" />
        </a>
        <a :href="`/game/${item.thread_id}`">{{ item.title }}</a>
      </template>

      <template #item.complex="{ item }">
        <img v-if="item.complex" :src="`/images/${item.complex}_small.png`" :alt="item.complex" :title="item.complex" />
      </template>

      <template #item.players="{ item }">{{ playersLabel(item) }}</template>

      <template #item.mods="{ item }">
        <template v-for="(mod, i) in item.mods" :key="mod">
          <template v-if="i">, </template>
          <a :href="`/player/${encodeURIComponent(mod)}`">{{ mod }}</a>
        </template>
      </template>

      <template #item.start="{ item }">{{ isWhenFull(item) ? 'When full' : item.start }}</template>

      <template #item.thread_id="{ item }">
        <a :href="`https://boardgamegeek.com/thread/${item.thread_id}`" target="_blank" rel="noopener">{{ item.thread_id }}</a>
      </template>
    </v-data-table>
  </section>
</template>

<style scoped>
/* At the right edge, out of the title's way, so the title stays centred. */
.columns-btn {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
}
</style>
