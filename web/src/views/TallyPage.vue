<!-- A game's vote tally (/game/:thread/tally), by votee or, with ?by=voter, by voter (the
     old show_game_tally.php and show_game_tally_inverted.php in one page), for every day
     or one (?day=). Each day is a ClassicTable, followed by who isn't voting. -->
<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import GameLinks from '@/components/GameLinks.vue'
import VoterList from '@/components/VoterList.vue'
import type { Column } from '@/lib/columns'
import { TIEBREAK_NOTE, type TallyDay } from '@/lib/game'
import { useGameStore } from '@/stores/game'

const route = useRoute()
const router = useRouter()
const thread = computed(() => String(route.params.thread))
const store = useGameStore()
const entry = computed(() => store.entry(thread.value))
const data = computed(() => entry.value.data)

watchEffect(() => {
  if (data.value) document.title = `Vote Tally for ${data.value.game.title}`
})

function setQuery(key: string, value: string | null) {
  const query = { ...route.query }
  if (value === null) delete query[key]
  else query[key] = value
  router.replace({ query })
}
const by = computed({
  get: () => (route.query.by === 'voter' ? 'voter' : 'votee'),
  set: (v: string) => setQuery('by', v === 'voter' ? 'voter' : null),
})
const day = computed({
  get: () => (typeof route.query.day === 'string' ? Number(route.query.day) : 0),
  set: (v: number) => setQuery('day', v ? String(v) : null),
})
const dayItems = computed(() => [{ value: 0, title: 'Every day' }, ...(data.value?.tally ?? []).map((d) => ({ value: d.day, title: `Day ${d.day}` }))])
const days = computed(() => (data.value?.tally ?? []).filter((d) => !day.value || d.day === day.value))

interface VoteeRow {
  id: string
  votee: string
  total: number
  voters: TallyDay['rows'][number]['voters']
}
const voteeColumns: Column<VoteeRow>[] = [
  { key: 'votee', title: 'Player', shown: true, locked: true },
  { key: 'total', title: 'Count', shown: true, align: 'center' },
  { key: 'voters', title: 'By...', shown: true, wrap: true, sortable: false },
]
function voteeRows(d: TallyDay): VoteeRow[] {
  return d.rows.map((r) => ({ id: r.votee, ...r }))
}

interface VoterRow {
  id: string
  voter: string
  now: string
  count: number
  votes: { name: string; post: number | null; withdrawn: boolean; nightfall: boolean }[]
}
const voterColumns: Column<VoterRow>[] = [
  { key: 'voter', title: 'Voter', shown: true, locked: true },
  { key: 'now', title: 'Voting for', shown: true },
  { key: 'count', title: 'Votes', shown: true, align: 'center' },
  { key: 'votes', title: 'All votes', shown: true, wrap: true, sortable: false },
]
/** The same day turned around: each voter, whom they vote for now, and every vote they cast. */
function voterRows(d: TallyDay): VoterRow[] {
  const byVoter = new Map<string, VoterRow>()
  for (const r of d.rows) {
    for (const v of r.voters) {
      const row = byVoter.get(v.name) ?? { id: v.name, voter: v.name, now: '', count: 0, votes: [] }
      row.votes.push({ name: r.votee, post: v.post, withdrawn: v.withdrawn, nightfall: v.nightfall })
      row.count++
      if (!v.withdrawn) row.now = r.votee
      byVoter.set(v.name, row)
    }
  }
  for (const row of byVoter.values()) row.votes.sort((a, b) => (a.post ?? 0) - (b.post ?? 0))
  return [...byVoter.values()].sort((a, b) => a.voter.localeCompare(b.voter))
}
</script>

<template>
  <v-alert v-if="entry.error" type="error" density="compact" class="mb-4">{{ entry.error }}</v-alert>
  <v-progress-linear v-else-if="entry.loading" indeterminate color="primary" class="mb-4" />

  <template v-if="data">
    <GameLinks :thread="thread" :title="data.game.title" />
    <h1 class="mb-2">
      Vote Tally for {{ data.game.title }}<template v-if="data.last_dumped"> as of {{ data.last_dumped }}</template>
    </h1>
    <p>
      {{ TIEBREAK_NOTE[data.tiebreak] }} - This is just for Cassandra system, and there may be a different tiebreaker
      specified by your Moderator in the ruleset.
    </p>
    <p class="mb-3">Nightfall votes are denoted with an '*' after the player's name. Votes taken back are struck through.</p>

    <div class="d-flex flex-wrap align-center ga-3 mb-4">
      <v-btn-toggle v-model="by" mandatory density="compact" divided border>
        <v-btn value="votee" size="small">By player voted for</v-btn>
        <v-btn value="voter" size="small">By voter</v-btn>
      </v-btn-toggle>
      <v-select v-model="day" :items="dayItems" density="compact" variant="outlined" hide-details class="day-select" />
    </div>

    <p v-if="!data.tally.length">There is no tally for this game.</p>

    <div v-for="d in days" :key="d.day" class="mb-5">
      <ClassicTable v-if="by === 'votee'" id="tally.votee" :game="thread" :title="`Day ${d.day}`" :columns="voteeColumns" :rows="voteeRows(d)" empty="No votes.">
        <template #item.voters="{ item }"><VoterList :votes="item.voters" /></template>
      </ClassicTable>
      <ClassicTable v-else id="tally.voter" :game="thread" :title="`Day ${d.day}`" :columns="voterColumns" :rows="voterRows(d)" empty="No votes.">
        <template #item.votes="{ item }"><VoterList :votes="item.votes" /></template>
      </ClassicTable>
      <div class="mt-1">Not voting: {{ d.not_voting || 'nobody' }}</div>
    </div>
  </template>
</template>

<style scoped>
.day-select {
  flex: 0 0 160px;
}
</style>
