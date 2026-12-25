<!-- Player and moderator ranks (/ranks?top=10|25|50|all; the old ranks.php and
     show_ranks.php): games played and games moderated, with the rank (ties share a
     rank). Public, as before. New: Top 10 / 25 / 50 / All as on Fun Statistics, Top 25
     unless the address says otherwise (the old page listed every player). -->
<script setup lang="ts">
import type { Rank, StatTop } from 'cassy-shared/api'
import { useQuery } from '@pinia/colada'
import { ranksQuery } from 'cassy-shared/queries'
import { computed, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import LoadState from '@/components/LoadState.vue'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'
import { TOPS, topFromQuery, topRows } from '@/lib/tops'

const route = useRoute()
const router = useRouter()
watchEffect(() => (document.title = 'Player and Moderator Ranks'))
const ranks = useQuery(ranksQuery)

/** How many rows each table shows, from the address (Top 25 unless it says otherwise). */
const top = computed<StatTop>(() => topFromQuery(route.query.top, '25'))
/** Puts a new choice in the address (replacing it, so Back leaves the page). */
function choose(t: StatTop | null) {
  if (t) void router.replace({ query: t === '25' ? {} : { top: t } })
}

const played = computed(() => topRows(ranks.data.value?.played ?? [], top.value))
const moderated = computed(() => topRows(ranks.data.value?.moderated ?? [], top.value))

const columns: Column<Rank>[] = [
  { key: 'name', title: 'Name', shown: true, locked: true },
  { key: 'games', title: 'Total', shown: true, align: 'end' },
  { key: 'rank', title: 'Rank', shown: true, align: 'end' },
]
</script>

<template>
  <h1 class="mb-3">Player and Moderator Ranks</h1>
  <v-radio-group :model-value="top" inline hide-details density="compact" class="mb-3" @update:model-value="choose">
    <v-radio v-for="t in TOPS" :key="t.value" :label="t.label" :value="t.value" />
  </v-radio-group>
  <LoadState :ready="!!ranks.data.value" :error="ranks.error.value" />
  <div v-if="ranks.data.value" class="d-flex flex-wrap ga-6 align-start">
    <ClassicTable id="lists.ranksPlayed" title="Player Ranks" :columns="columns" :rows="played">
      <template #title>Player Ranks ({{ played.length }} of {{ ranks.data.value.played.length.toLocaleString() }})</template>
      <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
    </ClassicTable>
    <ClassicTable id="lists.ranksModerated" title="Moderator Ranks" :columns="columns" :rows="moderated">
      <template #title>Moderator Ranks ({{ moderated.length }} of {{ ranks.data.value.moderated.length.toLocaleString() }})</template>
      <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
    </ClassicTable>
  </div>
</template>
