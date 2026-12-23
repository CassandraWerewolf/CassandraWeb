<!-- One front-page panel: its games in a ClassicTable (title bar, column picker,
     sortable headings), with the panel's own cells: markers, links, "When full". -->
<script setup lang="ts">
import ClassicTable from '@/components/ClassicTable.vue'
import { isWhenFull, type PanelDef, type PanelRow } from '@/lib/panels'

defineProps<{ panel: PanelDef; rows: PanelRow[] }>()

function playersLabel(row: PanelRow) {
  return row.num_players === row.max_players ? `Full/${row.max_players}` : `${row.num_players}/${row.max_players}`
}
</script>

<template>
  <ClassicTable :id="`front.${panel.id}`" :title="panel.title" :columns="panel.columns" :rows="rows" :empty="panel.empty" class="mb-4">
    <template #item.number="{ item }">{{ item.number }})</template>

    <!-- The old 16 px marker icons, inline before the title: plain <img>, as v-img is a block-level image (see the README). -->
    <template #item.title="{ item }">
      <img v-if="item.notifications.needs_replacement" src="/images/i_replace.png" alt="Needs a replacement" title="Needs a replacement" />
      <img v-if="item.notifications.signed_up" src="/images/calendar.png" alt="You're in this game" title="You're in this game" />
      <router-link v-if="item.notifications.new_chat" :to="`/game/${item.thread_id}/chat`" title="New chat messages">
        <img src="/images/new_message.png" alt="New chat messages" />
      </router-link>
      <router-link :to="`/game/${item.thread_id}`">{{ item.title }}</router-link>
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
  </ClassicTable>
</template>
