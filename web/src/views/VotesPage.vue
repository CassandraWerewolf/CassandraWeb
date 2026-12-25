<!-- A game's vote log (/game/:thread/votes, the old show_game_votes.php) on real data
     (step 7.2): every vote and unvote by day, valid or not (invalid ones in red), each
     linked to its post on BGG. "Show Player" (?player=) keeps one voter's votes. In a
     game that votes by alias the names are the aliases (the server decides). -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { VoteEntry } from 'cassy-shared/api'
import { gameTallyQuery, gameVotesQuery } from 'cassy-shared/queries'
import { computed, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import GameLinks from '@/components/GameLinks.vue'
import LoadState from '@/components/LoadState.vue'
import { useThreadGame } from '@/composables/useThreadGame'
import type { Column } from '@/lib/columns'
import { articleUrl, TIEBREAK_NOTE } from '@/lib/game'
import { postedText } from '@/lib/gamePage'

const route = useRoute()
const router = useRouter()
const { thread, gameId, game, error, ready } = useThreadGame()
const enabled = computed(() => gameId.value !== null)
const votesQ = useQuery(() => ({ ...gameVotesQuery(gameId.value ?? 0), enabled: enabled.value }))
// The tie-breaker note comes with the tally (the same cached query as the tally page).
const tallyQ = useQuery(() => ({ ...gameTallyQuery({ gameId: gameId.value ?? 0, by: 'votee' }), enabled: enabled.value }))
const log = computed(() => votesQ.data.value)

watchEffect(() => {
  if (game.value) document.title = `Votes from ${game.value.title}`
})

const player = computed({
  get: () => (typeof route.query.player === 'string' ? route.query.player : null),
  set: (v: string | null) => {
    const query = { ...route.query }
    if (v) query.player = v
    else delete query.player
    void router.replace({ query })
  },
})

/** Everyone who voted in the log, as the log names them. */
const names = computed(() => [...new Set((log.value?.days ?? []).flatMap((d) => d.votes.map((v) => v.voter.name)))].sort((a, b) => a.localeCompare(b)))

/** A vote with the cells the table shows. */
type Row = VoteEntry & { voterName: string; voteeName: string; validText: string; editedText: string }
const columns: Column<Row>[] = [
  { key: 'voterName', title: 'Voter', shown: true, locked: true },
  { key: 'type', title: 'Type', shown: true },
  { key: 'voteeName', title: 'Votee', shown: true },
  { key: 'misc', title: 'Misc', shown: true },
  { key: 'postedAt', title: 'Time Stamp', shown: true },
  { key: 'validText', title: 'Valid', shown: true, align: 'center' },
  { key: 'editedText', title: 'Edited', shown: true, align: 'center' },
]

/** The days, newest first, each with its rows (one voter's only, when picked). */
const days = computed(() =>
  [...(log.value?.days ?? [])]
    .sort((a, b) => b.day - a.day)
    .map((d) => ({
      day: d.day,
      notVoting: d.notVoting.map((n) => n.name).join(', ') || 'nobody',
      rows: d.votes
        .filter((v) => !player.value || v.voter.name === player.value)
        .map(
          (v): Row => ({
            ...v,
            voterName: v.voter.name,
            voteeName: v.votee?.name ?? '',
            validText: v.valid ? 'Yes' : 'No',
            editedText: v.edited ? 'Yes' : 'No',
          }),
        ),
    })),
)
</script>

<template>
  <LoadState :ready="ready && !!log" :error="error ?? votesQ.error.value" />

  <template v-if="game && log">
    <GameLinks :thread="thread" :title="game.title" />
    <h1 class="mb-2">
      Votes from {{ game.title }}<template v-if="game.lastCollected"> as of {{ postedText(game.lastCollected) }}</template>
    </h1>
    <p v-if="tallyQ.data.value" class="mb-3">
      {{ TIEBREAK_NOTE[tallyQ.data.value.tieBreak] }} - This is just for Cassandra system, and there may be a different
      tiebreaker specified by your Moderator in the ruleset.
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
        aria-label="Show Player"
        class="player-field"
      />
    </div>

    <p v-if="!days.length">There is no vote log for this game.</p>

    <div v-for="d in days" :key="d.day" class="mb-5">
      <p v-if="player && !d.rows.length">{{ player }} did not vote on day {{ d.day }}</p>
      <ClassicTable
        v-else
        id="votes.log"
        :game="String(thread)"
        :title="`Day ${d.day}`"
        :columns="columns"
        :rows="d.rows"
        :row-props="(r) => ({ class: r.valid ? '' : 'invalid' })"
        empty="No votes."
      >
        <template #item.postedAt="{ item }">
          <a :href="articleUrl(item.articleId)" target="_blank" rel="noopener">{{ postedText(item.postedAt) }}</a>
        </template>
      </ClassicTable>
      <div v-if="!player" class="mt-1">Not voting: {{ d.notVoting }}</div>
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
