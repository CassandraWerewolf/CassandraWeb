<!-- One front-page panel: its games in a ClassicTable (title bar, column picker,
     sortable headings), with the panel's own cells: markers, links, "When full", and
     times written as the old front page wrote them. -->
<script setup lang="ts">
import ClassicTable from '@/components/ClassicTable.vue'
import { clock12, lengthText, startText } from '@/lib/frontPage'
import { playerUrl } from '@/lib/game'
import { seatsLeft, type PanelDef, type PanelRow } from '@/lib/panels'

defineProps<{ panel: PanelDef; rows: PanelRow[] }>()

/**
 * The Players cell: "11/13", or "Full/13" once full.
 * @param row - a sign-up
 * @returns the text, or nothing without a count
 */
function playersLabel(row: PanelRow): string {
  if (row.players === null) return ''
  if (row.maxPlayers === null) return String(row.players)
  return row.players >= row.maxPlayers ? `Full/${row.maxPlayers}` : `${row.players}/${row.maxPlayers}`
}
</script>

<template>
  <ClassicTable :id="`front.${panel.id}`" :title="panel.title" :columns="panel.columns" :rows="rows" :empty="panel.empty" class="mb-4">
    <template #item.number="{ item }"><template v-if="item.number !== null">{{ item.number }})</template></template>

    <!-- The old 16 px marker icons, inline before the title: plain <img>, as v-img is a block-level image (see the README). -->
    <template #item.title="{ item }">
      <img v-if="item.markers.needsReplacement" src="/images/i_replace.png" alt="Needs a replacement" title="Needs a replacement" />
      <img v-if="item.markers.signedUp" src="/images/calendar.png" alt="You're in this game" title="You're in this game" />
      <router-link v-if="item.markers.newChat && item.threadId" :to="`/game/${item.threadId}/chat`" title="New chat messages">
        <img src="/images/new_message.png" alt="New chat messages" />
      </router-link>
      <router-link v-if="item.threadId" :to="`/game/${item.threadId}`">{{ item.title }}</router-link>
      <template v-else>{{ item.title }}</template>
    </template>

    <template #item.complex="{ item }">
      <img v-if="item.complex" :src="`/images/${item.complex}_small.png`" :alt="item.complex" :title="item.complex" />
    </template>

    <template #item.players="{ item }">{{ playersLabel(item) }}</template>
    <template #item.needs="{ item }">{{ seatsLeft(item) ?? '' }}</template>

    <template #item.moderators="{ item }">
      <template v-for="(mod, i) in item.moderators" :key="mod.id">
        <template v-if="i">, </template>
        <router-link :to="playerUrl(mod.name)">{{ mod.name }}</router-link>
      </template>
    </template>

    <template #item.startDate="{ item }">{{ item.whenFull ? 'When full' : startText(item.startDate, item.speed === 'Fast') }}</template>
    <template #item.dusk="{ item }">{{ clock12(item.dusk) }}</template>
    <template #item.dawn="{ item }">{{ clock12(item.dawn) }}</template>
    <template #item.dayMinutes="{ item }">{{ lengthText(item.dayMinutes) }}</template>
    <template #item.nightMinutes="{ item }">{{ lengthText(item.nightMinutes) }}</template>
    <template #item.winner="{ item }">{{ item.winner ?? '' }}</template>
    <template #item.result="{ item }">{{ item.markers.result ?? '' }}</template>

    <template #item.threadId="{ item }">
      <a v-if="item.threadId" :href="`https://boardgamegeek.com/thread/${item.threadId}`" target="_blank" rel="noopener">{{ item.threadId }}</a>
    </template>
  </ClassicTable>
</template>
