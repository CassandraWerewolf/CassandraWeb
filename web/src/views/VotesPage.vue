<!-- A game's vote log (/game/:thread/votes, the old show_game_votes.php): every vote,
     unvote and nightfall by day, valid or not (invalid ones in red), each linked to its
     post. "Show Player" (?player=) keeps one player's votes. -->
<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import GameLinks from '@/components/GameLinks.vue'
import type { Column } from '@/lib/columns'
import { articleUrl, TIEBREAK_NOTE, type VoteRow } from '@/lib/game'
import { useGameStore } from '@/stores/game'

const route = useRoute()
const router = useRouter()
const thread = computed(() => String(route.params.thread))
const store = useGameStore()
const entry = computed(() => store.entry(thread.value))
const data = computed(() => entry.value.data)

watchEffect(() => {
  if (data.value) document.title = `Votes from ${data.value.game.title}`
})

const player = computed({
  get: () => (typeof route.query.player === 'string' ? route.query.player : null),
  set: (v: string | null) => {
    const query = { ...route.query }
    if (v) query.player = v
    else delete query.player
    router.replace({ query })
  },
})

// Everyone who held a seat, replacements too (the old page's Players_all).
const names = computed(() =>
  [...new Set((data.value?.players ?? []).flatMap((p) => [p.name, ...p.replacements.map((r) => r.name)]))].sort((a, b) =>
    a.localeCompare(b),
  ),
)

type Row = VoteRow & { id: string }
const columns: Column<Row>[] = [
  { key: 'voter', title: 'Voter', shown: true, locked: true },
  { key: 'type', title: 'Type', shown: true },
  { key: 'votee', title: 'Votee', shown: true },
  { key: 'misc', title: 'Misc', shown: true },
  { key: 'time_stamp', title: 'Time Stamp', shown: true },
  { key: 'valid', title: 'Valid', shown: true, align: 'center' },
  { key: 'edited', title: 'Edited', shown: true, align: 'center' },
]

const days = computed(() => {
  const byDay = new Map<number, Row[]>()
  for (const [i, v] of (data.value?.votes ?? []).entries()) {
    const list = byDay.get(v.day) ?? []
    if (!player.value || v.voter === player.value) list.push({ ...v, id: `${v.article_id}-${i}` })
    byDay.set(v.day, list)
  }
  const notVoting = new Map((data.value?.tally ?? []).map((t) => [t.day, t.not_voting]))
  return [...byDay.entries()].sort((a, b) => b[0] - a[0]).map(([day, rows]) => ({ day, rows, notVoting: notVoting.get(day) ?? null }))
})
</script>

<template>
  <v-alert v-if="entry.error" type="error" density="compact" class="mb-4">{{ entry.error }}</v-alert>
  <v-progress-linear v-else-if="entry.loading" indeterminate color="primary" class="mb-4" />

  <template v-if="data">
    <GameLinks :thread="thread" :title="data.game.title" />
    <h1 class="mb-2">
      Votes from {{ data.game.title }}<template v-if="data.last_dumped"> as of {{ data.last_dumped }}</template>
    </h1>
    <p class="mb-3">
      {{ TIEBREAK_NOTE[data.tiebreak] }} - This is just for Cassandra system, and there may be a different tiebreaker
      specified by your Moderator in the ruleset.
    </p>

    <div class="d-flex align-center ga-2 mb-4">
      <span>Show Player:</span>
      <v-autocomplete
        v-model="player"
        :items="names"
        placeholder="All"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        auto-select-first
        class="player-field"
      />
    </div>

    <p v-if="!days.length">There is no vote log for this game.</p>

    <div v-for="d in days" :key="d.day" class="mb-5">
      <p v-if="player && !d.rows.length">{{ player }} did not vote on day {{ d.day }}</p>
      <ClassicTable
        v-else
        id="votes.log"
        :game="thread"
        :title="`Day ${d.day}`"
        :columns="columns"
        :rows="d.rows"
        :row-props="(r) => ({ class: r.valid === 'No' ? 'invalid' : '' })"
      >
        <template #item.time_stamp="{ item }">
          <a :href="articleUrl(item.article_id)">{{ item.time_stamp }}</a>
        </template>
      </ClassicTable>
      <div v-if="!player" class="mt-1">Not voting: {{ d.notVoting || 'nobody' }}</div>
    </div>
  </template>
</template>

<style scoped>
.player-field {
  flex: 0 0 220px;
}
/* Invalid votes in red, as the old log. */
:deep(tr.invalid > td),
:deep(tr.invalid > td a) {
  color: #cc0000;
}
</style>
