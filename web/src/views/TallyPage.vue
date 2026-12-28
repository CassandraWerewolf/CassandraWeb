<!-- A game's vote tally (/game/:thread/tally) on real data (step 7.2): by votee or,
     with ?by=voter, by voter (the old show_game_tally.php and
     show_game_tally_inverted.php in one page), for every day or one (?day=). Each day
     is a ClassicTable, followed by who isn't voting. In a game that votes by alias the
     names are the aliases (the server decides). Login required, as the old pages. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { TallyLine } from 'cassy-shared/api'
import { gameTallyQuery } from 'cassy-shared/queries'
import { computed, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import GameLinks from '@/components/GameLinks.vue'
import LoadState from '@/components/LoadState.vue'
import VoterList from '@/components/VoterList.vue'
import { useThreadGame } from '@/composables/useThreadGame'
import type { Column } from '@/lib/columns'
import { TIEBREAK_NOTE } from '@/lib/game'
import { postedText } from '@/lib/gamePage'

const route = useRoute()
const router = useRouter()
const { thread, gameId, game, error, ready } = useThreadGame()

function setQuery(key: string, value: string | null) {
  const query = { ...route.query }
  if (value === null) delete query[key]
  else query[key] = value
  void router.replace({ query })
}
const by = computed<'votee' | 'voter'>({
  get: () => (route.query.by === 'voter' ? 'voter' : 'votee'),
  set: (v) => setQuery('by', v === 'voter' ? 'voter' : null),
})
const day = computed({
  get: () => (typeof route.query.day === 'string' ? Number(route.query.day) : 0),
  set: (v: number) => setQuery('day', v ? String(v) : null),
})

const tallyQ = useQuery(() => ({ ...gameTallyQuery({ gameId: gameId.value ?? 0, by: by.value }), enabled: gameId.value !== null }))
const tally = computed(() => tallyQ.data.value)

watchEffect(() => {
  if (game.value) document.title = `Vote Tally for ${game.value.title}`
})

const dayItems = computed(() => [{ value: 0, title: 'Every day' }, ...(tally.value?.days ?? []).map((d) => ({ value: d.day, title: `Day ${d.day}` }))])
const days = computed(() => (tally.value?.days ?? []).filter((d) => !day.value || d.day === day.value))

/** A tally line with a row key (two choices can share a name, so the index is added). */
type Row = TallyLine & { key: string }
const rows = (lines: TallyLine[]): Row[] => lines.map((l, i) => ({ ...l, key: `${l.name}-${i}` }))

/** Whom a voter votes for now: their latest vote not taken back. */
function votingFor(line: TallyLine): string {
  return [...line.votes].reverse().find((v) => !v.unvoted)?.name ?? ''
}

const voteeColumns: Column<Row>[] = [
  { key: 'name', title: 'Player', shown: true, locked: true },
  { key: 'count', title: 'Count', shown: true, align: 'center' },
  { key: 'votes', title: 'By...', shown: true, wrap: true, sortable: false },
]
const voterColumns: Column<Row>[] = [
  { key: 'name', title: 'Voter', shown: true, locked: true },
  { key: 'now', title: 'Voting for', shown: true, sortValue: votingFor },
  { key: 'count', title: 'Votes', shown: true, align: 'center' },
  { key: 'votes', title: 'All votes', shown: true, wrap: true, sortable: false },
]
const notVotingText = (names: { name: string }[]) => names.map((n) => n.name).join(', ') || 'nobody'
</script>

<template>
  <LoadState :ready="ready && !!tally" :error="error ?? tallyQ.error.value" />

  <template v-if="game && tally">
    <GameLinks :thread="thread" :title="game.title" />
    <h1 class="mb-2">
      Vote Tally for {{ game.title }}<template v-if="game.lastCollected"> as of {{ postedText(game.lastCollected) }}</template>
    </h1>
    <p>
      {{ TIEBREAK_NOTE[tally.tieBreak] }} - This is just for Cassandra system, and there may be a different tiebreaker
      specified by your Moderator in the ruleset.
    </p>
    <p class="mb-3">Nightfall votes are denoted with an '*' after the player's name. Votes taken back are struck through.</p>

    <div class="d-flex flex-wrap align-center ga-3 mb-4">
      <v-btn-toggle v-model="by" mandatory density="compact" divided border>
        <v-btn value="votee" size="small">By player voted for</v-btn>
        <v-btn value="voter" size="small">By voter</v-btn>
      </v-btn-toggle>
      <v-select v-model="day" :items="dayItems" density="compact" variant="outlined" hide-details class="day-select" aria-label="Day" />
    </div>

    <p v-if="!tally.days.length">There is no tally for this game.</p>

    <div v-for="d in days" :key="`${by}-${d.day}`" class="mb-5">
      <ClassicTable
        v-if="by === 'votee'"
        id="tally.votee"
        :game="String(thread)"
        :title="`Day ${d.day}`"
        :columns="voteeColumns"
        :rows="rows(d.lines)"
        item-value="key"
        empty="No votes."
      >
        <template #item.votes="{ item }"><VoterList :votes="item.votes" /></template>
      </ClassicTable>
      <ClassicTable
        v-else
        id="tally.voter"
        :game="String(thread)"
        :title="`Day ${d.day}`"
        :columns="voterColumns"
        :rows="rows(d.lines)"
        item-value="key"
        empty="No votes."
      >
        <template #item.now="{ item }">{{ votingFor(item) }}</template>
        <template #item.votes="{ item }"><VoterList :votes="item.votes" /></template>
      </ClassicTable>
      <div class="mt-1">Not voting: {{ notVotingText(d.notVoting) }}</div>
    </div>
  </template>
</template>

<style scoped>
.day-select {
  flex: 0 0 160px;
}
</style>
