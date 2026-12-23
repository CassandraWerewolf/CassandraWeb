<!-- Every game a player played (/player/:name/games-played, the old
     players/show_user_games_played.php): their wins and losses, overall and by side, then
     the games, replacements included, coloured by result. A search box filters the
     games (Vuetify's own data-table search). Role, type, side and comment stay hidden
     while a game is In Progress, for everyone. -->
<script setup lang="ts">
import { mdiMagnify } from '@mdi/js'
import { computed, ref, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import EditButton from '@/components/EditButton.vue'
import GameName from '@/components/GameName.vue'
import PlayerViewBar from '@/components/PlayerViewBar.vue'
import type { Column } from '@/lib/columns'
import { playerUrl, postsUrl } from '@/lib/game'
import { countWithShare, type PlayedGame, type Result, type Side } from '@/lib/player'
import { keepView, usePlayerViewer } from '@/lib/playerViewer'
import { usePlayerStore } from '@/stores/player'

const route = useRoute()
const name = computed(() => String(route.params.name))
const store = usePlayerStore()
const entry = computed(() => store.entry(name.value))
const data = computed(() => entry.value.data)
const { own } = usePlayerViewer(name)
const search = ref('')

watchEffect(() => (document.title = `Games Played Stats for ${name.value}`))

const RESULTS: Result[] = ['Total', 'Won', 'Lost', 'Other', 'Unknown']
const SIDES: Side[] = ['Good', 'Evil', 'Other']

/**
 * The old summary: each result's count, overall and by side. "Total" is the games with
 * a result (Won + Lost). Won and Lost show their share of all decided games; by side,
 * Total shows its share of all decided games and the rest their share of the side's
 * Total (Other has no share).
 */
const summary = computed(() => {
  const d = data.value
  if (!d) return []
  const all = (r: Result) => d.results.find((x) => x.result === r)?.count
  const bySide = (r: Result, s: Side) => d.results_by_side.find((x) => x.result === r && x.side === s)?.count
  const total = all('Total')
  return RESULTS.filter((r) => all(r) !== undefined).map((r) => ({
    result: r,
    all: countWithShare(all(r), total, r === 'Won' || r === 'Lost'),
    sides: SIDES.map((s) => countWithShare(bySide(r, s), r === 'Total' ? total : bySide('Total', s), r !== 'Other')),
  }))
})

interface Row extends PlayedGame {
  /** Game and position: a player can hold two seats in one game (played, then replaced in). */
  id: string
  /** The old page's running count, in game-number order. */
  n: number
  running: boolean
  deathOrder: number
}

/** Day 3 before Night 3 before Day 4; the living last. */
function deathOrder(death: string | null): number {
  const m = /^(Day|Night)\s*(\d+)/.exec(death ?? '')
  if (m) return Number(m[2]) * 2 + (m[1] === 'Night' ? 1 : 0)
  return death === 'Alive' ? Number.MAX_SAFE_INTEGER : -1
}

const rows = computed<Row[]>(() =>
  (data.value?.games_played ?? []).map((g, i) => ({
    ...g,
    id: `${g.game.id}-${i}`,
    n: i + 1,
    running: g.game.status === 'In Progress',
    deathOrder: deathOrder(g.death),
  })),
)

const columns = computed<Column<Row>[]>(() => [
  { key: 'n', title: '#', shown: true, align: 'end', headerCenter: true },
  {
    key: 'game',
    title: 'Game',
    shown: true,
    locked: true,
    wrap: true,
    sortValue: (r) => r.game.number ?? 0,
    text: (r) => [`${r.game.number ?? '*'}) ${r.game.title}`, r.replaced?.name, ...r.replaced_by.map((x) => x.name)].filter(Boolean).join(' '),
  },
  { key: 'posts', title: 'Posts', shown: false, align: 'end' },
  { key: 'role_name', title: 'Role Name', shown: true, wrap: true },
  { key: 'role_type', title: 'Role Type', shown: true },
  { key: 'side', title: 'Team', shown: true },
  { key: 'result', title: 'Result', shown: true },
  { key: 'death', title: 'Death', shown: true, sortValue: (r) => r.deathOrder },
  { key: 'comment', title: 'Comment', shown: true, wrap: true },
])

/** The old colours: Won green, Lost red, Unknown (once over) white; the rest the table's lavender. */
function rowClass(r: Row) {
  if (r.result === 'Won') return { class: 'won' }
  if (r.result === 'Lost') return { class: 'lost' }
  if (r.result === 'Unknown' && !r.running) return { class: 'unknown' }
  return {}
}
</script>

<template>
  <v-alert v-if="entry.error" type="error" density="compact" class="mb-4">{{ entry.error }}</v-alert>
  <v-progress-linear v-else-if="entry.loading" indeterminate color="primary" class="mb-4" />

  <template v-if="data">
    <PlayerViewBar :name="data.name" :own="own" />

    <h1 class="mb-1">Games Played Stats for {{ data.name }}</h1>
    <div class="mb-3">
      <router-link :to="{ path: playerUrl(data.name), query: keepView(route.query) }">Player Stats</router-link> :
      <router-link :to="{ path: `${playerUrl(data.name)}/games-modded`, query: keepView(route.query) }">Games Modded</router-link>
    </div>

    <!-- Wins and losses: a fixed summary, so a plain v-table rather than a sortable one. -->
    <v-table class="summary mb-4">
      <thead>
        <tr>
          <th></th>
          <th class="text-end">All</th>
          <th v-for="s in SIDES" :key="s" class="text-end">{{ s }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in summary" :key="r.result">
          <th>{{ r.result }}</th>
          <td class="text-end">{{ r.all }}</td>
          <td v-for="(s, i) in r.sides" :key="i" class="text-end">{{ s }}</td>
        </tr>
      </tbody>
    </v-table>

    <v-text-field
      v-model="search"
      :prepend-inner-icon="mdiMagnify"
      label="Search games, roles, teams, results and comments"
      variant="outlined"
      density="compact"
      clearable
      hide-details
      class="search mb-2"
    />

    <ClassicTable
      id="player.gamesPlayed"
      title="Games Played"
      :columns="columns"
      :rows="rows"
      :row-props="rowClass"
      :search="search ?? ''"
      :empty="search ? 'No games match.' : 'No games yet.'"
    >
      <template #title>
        Games Played ({{ rows.length }})
      </template>

      <template #item.game="{ item }">
        <GameName :game="item.game" />{{ ' ' }}<a v-if="item.game.thread_id" :href="postsUrl(item.game.thread_id, data.name)">({{ item.posts }} posts)</a>
        <div v-if="item.replaced">
          Replaced <router-link :to="playerUrl(item.replaced.name)">{{ item.replaced.name }}</router-link><template v-if="item.replaced.on"> on {{ item.replaced.on }}</template>
        </div>
        <div v-for="r in item.replaced_by" :key="r.name">
          Replaced by <router-link :to="playerUrl(r.name)">{{ r.name }}</router-link> on {{ r.on }}
        </div>
      </template>

      <template #item.posts="{ item }">
        <a v-if="item.game.thread_id" :href="postsUrl(item.game.thread_id, data.name)">{{ item.posts }}</a>
      </template>

      <template #item.role_name="{ item }">
        <i v-if="item.running">Game In Progress</i>
        <template v-else>{{ item.role_name }}</template>
      </template>

      <template #item.comment="{ item }">
        <template v-if="!item.running">
          <!-- Plain text: the old page printed the comment as HTML. -->
          {{ item.comment }}
          <EditButton v-if="own" :what="`your comment on ${item.game.title}`" />
        </template>
      </template>
    </ClassicTable>
  </template>
</template>

<style scoped>
.summary {
  width: auto;
  display: inline-block;
}
.summary th {
  text-align: start;
}
.search {
  max-width: 420px;
}
/* The old result colours (show_user_games_played.php). */
:deep(tr.won > td) {
  background: #eeffee !important;
}
:deep(tr.lost > td) {
  background: #ffeeee !important;
}
:deep(tr.unknown > td) {
  background: #ffffff !important;
}
</style>
