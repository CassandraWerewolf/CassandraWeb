<!-- Fun Statistics (/stats?stat=<id>&top=10|25|50|all; the old stats/index.php). Under the
     title, the game counts table from the old front page (Todd, 2026-12-24), exactly as it
     was there: horizontal, as wide as its contents, centered, each count linking to its list. Then the stat picker and
     Top 10 / 25 / 50 / All; the choice is in the address, so any view can be bookmarked
     (the old "Make address bookmarkable" link is gone). The stats are worked out every
     hour by the jobs service, so a stat opens at once (the old page warned "Please be
     patient"). Login required, as before. -->
<script setup lang="ts">
import type { StatColumn, StatRow, StatTop } from 'cassy-shared/api'
import { useQuery } from '@pinia/colada'
import { statQuery, statsQuery } from 'cassy-shared/queries'
import { computed, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import GameName from '@/components/GameName.vue'
import LoadState from '@/components/LoadState.vue'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'
import { asPlayerGame } from '@/lib/listGame'
import { TOPS, topFromQuery } from '@/lib/tops'

const route = useRoute()
const router = useRouter()
watchEffect(() => (document.title = 'Fun Statistics'))
const list = useQuery(statsQuery)

/** The chosen stat's id from the address, or null for none. */
const statId = computed(() => {
  const n = Number(route.query.stat)
  return list.data.value?.stats.some((s) => s.id === n) ? n : null
})
/** How many rows, from the address (Top 10 unless it says otherwise). */
const top = computed<StatTop>(() => topFromQuery(route.query.top, '10'))

/** Puts a new choice in the address (replacing it, so Back leaves the page). */
function choose(change: { stat?: number | null; top?: StatTop }) {
  const stat = change.stat === undefined ? statId.value : change.stat
  const t = change.top ?? top.value
  void router.replace({ query: { ...(stat ? { stat: String(stat) } : {}), ...(t !== '10' ? { top: t } : {}) } })
}

const one = useQuery(() => ({ ...statQuery({ id: statId.value ?? 0, top: top.value }), enabled: statId.value !== null }))
/** The chosen stat's rows; null while none is chosen or it is loading. */
const result = computed(() => (statId.value !== null && one.data.value?.id === statId.value ? one.data.value : null))

type Row = StatRow & { _i: number }
const rows = computed<Row[]>(() => (result.value?.rows ?? []).map((r, i) => ({ ...r, _i: i + 1 })))

/** A cell's sort value: names and titles by text, numbers as numbers. */
function sortValue(c: StatColumn, r: Row): string | number {
  const v = r[c.key]
  if (v && typeof v === 'object') return 'name' in v ? v.name : (v.number ?? 0)
  return v ?? ''
}
const columns = computed<Column<Row>[]>(() => [
  { key: '_i', title: '#', shown: true, align: 'end', headerCenter: true },
  ...(result.value?.columns ?? []).map((c, i) => ({
    key: c.key,
    title: c.label,
    shown: true,
    locked: i === 0,
    wrap: c.kind === 'game' || c.kind === 'text',
    align: ['int', 'decimal', 'percent'].includes(c.kind) ? ('end' as const) : undefined,
    sortValue: (r: Row) => sortValue(c, r),
  })),
])
const kinds = computed(() => Object.fromEntries((result.value?.columns ?? []).map((c) => [c.key, c.kind])))

const COUNTS = [
  { label: 'Total', key: 'all', type: undefined },
  { label: 'Won by Evil', key: 'evil', type: 'evil' },
  { label: 'Won by Good', key: 'good', type: 'good' },
  { label: 'Other type of game', key: 'other', type: 'other' },
  { label: 'In Progress', key: 'inProgress', type: 'in_progress' },
] as const

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <h1 class="mb-3">Fun Statistics</h1>
  <LoadState :ready="!!list.data.value" :error="list.error.value" />

  <!-- The old front page's counts table, as it was: labels across the top, the counts
       below, each linking to its game list (templates/games/recent.php, .games-counts). -->
  <v-table v-if="list.data.value" class="classic-table counts mx-auto" density="compact">
    <thead>
      <tr><th v-for="c in COUNTS" :key="c.key">{{ c.label }}</th></tr>
    </thead>
    <tbody>
      <tr>
        <td v-for="c in COUNTS" :key="c.key">
          <router-link :to="{ path: '/games', query: c.type ? { type: c.type } : {} }">{{ list.data.value.counts[c.key].toLocaleString() }}</router-link>
        </td>
      </tr>
    </tbody>
  </v-table>

  <div v-if="list.data.value" class="d-flex flex-wrap align-center ga-4 mb-3">
    <v-select
      :model-value="statId"
      :items="list.data.value.stats"
      item-title="title"
      item-value="id"
      placeholder="Please select a Statistic"
      density="compact"
      hide-details
      style="max-width: 460px"
      @update:model-value="(v: number | null) => choose({ stat: v })"
    />
    <v-radio-group :model-value="top" inline hide-details density="compact" @update:model-value="(v: StatTop | null) => v && choose({ top: v })">
      <v-radio v-for="t in TOPS" :key="t.value" :label="t.label" :value="t.value" />
    </v-radio-group>
  </div>

  <LoadState v-if="statId !== null" :ready="!!result" :error="one.error.value" />
  <template v-if="result">
    <ClassicTable :id="`lists.stat.${result.id}`" :title="result.title" :columns="columns" :rows="rows" item-value="_i">
      <template #title>{{ result.title }} ({{ rows.length }} of {{ result.rowCount.toLocaleString() }})</template>
      <template v-for="c in result.columns" :key="c.key" #[`item.${c.key}`]="{ item }">
        <template v-if="kinds[c.key] === 'player' && item[c.key]">
          <router-link :to="playerUrl((item[c.key] as { name: string }).name)">{{ (item[c.key] as { name: string }).name }}</router-link>
        </template>
        <GameName v-else-if="kinds[c.key] === 'game' && item[c.key]" :game="asPlayerGame(item[c.key] as never)" />
        <template v-else-if="kinds[c.key] === 'percent'">{{ item[c.key] }}%</template>
        <template v-else>{{ item[c.key] }}</template>
      </template>
    </ClassicTable>
    <p class="mt-2 text-medium-emphasis">Worked out {{ when(result.refreshedAt) }}; the stats are updated every hour.</p>
  </template>

  <p class="mt-4">These stats are only as good as the data in our database. We take no responsibility for the accuracy of the statistics.</p>
</template>

<style scoped>
.counts {
  width: fit-content;
  margin-bottom: 30px;
}
</style>
