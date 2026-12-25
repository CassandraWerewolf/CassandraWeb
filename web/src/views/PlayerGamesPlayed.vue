<!-- Every game a player played (/player/:name/games-played, the old
     players/show_user_games_played.php; GET /api/players/:id/games-played, step 7.3):
     their wins and losses, overall and by side, then the games, replacements included,
     colored by result. A search box filters the games (Vuetify's own data-table search).
     Role, type, side, death and comment show only where the server sends them (the main
     game is Finished, or it's your own row). On your own page each game past sign-up has
     a pencil for your comment (PUT /api/games/:id/comment). Needs a login, as before. -->
<script setup lang="ts">
import { mdiMagnify } from '@mdi/js'
import { useQuery } from '@pinia/colada'
import type { GamePlayed, ResultCounts } from 'cassy-shared/api'
import { saveGameComment } from 'cassy-shared/client'
import { keys, playerGamesPlayedQuery } from 'cassy-shared/queries'
import { computed, ref, watchEffect } from 'vue'
import ClassicTable from '@/components/ClassicTable.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import GameName from '@/components/GameName.vue'
import LoadState from '@/components/LoadState.vue'
import { usePlayerByName } from '@/composables/usePlayerByName'
import { useSaveAction } from '@/composables/useSaveAction'
import type { Column } from '@/lib/columns'
import { playerUrl, postsUrl } from '@/lib/game'
import { asPlayerGame } from '@/lib/listGame'
import { countWithShare } from '@/lib/player'

const { playerId, storedName, own, error: lookupError } = usePlayerByName()
const played = useQuery(() => ({ ...playerGamesPlayedQuery(playerId.value ?? 0), enabled: playerId.value !== null }))
const data = computed(() => played.data.value)
const search = ref('')
const save = useSaveAction(() => (playerId.value === null ? [] : [keys.player(playerId.value, 'played')]))

watchEffect(() => (document.title = `Games Played Stats for ${storedName.value}`))

type Result = 'Total' | 'Won' | 'Lost' | 'Other' | 'Unknown'
const RESULTS: Result[] = ['Total', 'Won', 'Lost', 'Other', 'Unknown']
const SIDES = ['Good', 'Evil', 'Other'] as const

/** A result's count: "Total" is the decided games (Won + Lost). */
const countOf = (c: ResultCounts, r: Result) => (r === 'Total' ? c.decided : c[r])

/**
 * The old summary: each result's count, overall and by side. Won and Lost show their
 * share of all decided games; by side, Total shows its share of all decided games and
 * the rest their share of the side's Total (Other has no share). Finished games only.
 */
const summary = computed(() => {
  const res = data.value?.results
  if (!res) return []
  return RESULTS.map((r) => ({
    result: r,
    all: countWithShare(countOf(res.all, r), res.all.decided, r === 'Won' || r === 'Lost'),
    sides: SIDES.map((s) => countWithShare(countOf(res[s], r), r === 'Total' ? res.all.decided : res[s].decided, r !== 'Other')),
  }))
})

interface Row extends GamePlayed {
  /** Game and seat: a player can hold two seats in one game (played, then replaced in). */
  key: string
  /** The old page's running count, in game-number order. */
  n: number
  running: boolean
  deathText: string
  deathOrder: number
}

/** "Day 3", "Night 2", "Alive", or nothing when hidden. */
function deathText(d: GamePlayed['death']): string {
  if (!d) return ''
  return d.phase === 'Alive' ? 'Alive' : `${d.phase} ${d.day ?? '?'}`
}
/** Day 3 before Night 3 before Day 4; the living last. */
function deathOrder(d: GamePlayed['death']): number {
  if (!d) return -1
  if (d.phase === 'Alive') return Number.MAX_SAFE_INTEGER
  return (d.day ?? 0) * 2 + (d.phase === 'Night' ? 1 : 0)
}
/** " on Day 3", from a holder's change-over. */
const whenText = (h: GamePlayed['holders'][number]) => (h.period ? ` on ${h.period} ${h.number ?? '?'}` : '')

const rows = computed<Row[]>(() =>
  (data.value?.games ?? []).map((g, i) => ({
    ...g,
    key: `${g.game.id}-${g.seatId}`,
    n: i + 1,
    running: g.game.status !== 'Finished',
    deathText: deathText(g.death),
    deathOrder: deathOrder(g.death),
  })),
)
/** The holder this row's player replaced, and when they came in. */
function replaced(r: Row) {
  if (r.holderNumber < 2) return null
  const prev = r.holders.find((h) => h.holderNumber === r.holderNumber - 1)
  const me = r.holders.find((h) => h.holderNumber === r.holderNumber)
  return prev ? { name: prev.name, when: me ? whenText(me) : '' } : null
}
/** Who took the seat over from this row's player, in order. */
const replacedBy = (r: Row) => r.holders.filter((h) => h.holderNumber > r.holderNumber).map((h) => ({ name: h.name, when: whenText(h) }))

const columns = computed<Column<Row>[]>(() => [
  { key: 'n', title: '#', shown: true, align: 'end', headerCenter: true },
  {
    key: 'game',
    title: 'Game',
    shown: true,
    locked: true,
    wrap: true,
    sortValue: (r) => r.game.number,
    text: (r) => [`${r.game.number}) ${r.game.title}`, ...r.holders.map((h) => h.name)].join(' '),
  },
  { key: 'posts', title: 'Posts', shown: false, align: 'end' },
  { key: 'roleName', title: 'Role Name', shown: true, wrap: true },
  { key: 'roleType', title: 'Role Type', shown: true },
  { key: 'side', title: 'Team', shown: true },
  { key: 'result', title: 'Result', shown: true },
  { key: 'deathText', title: 'Death', shown: true, sortValue: (r) => r.deathOrder },
  { key: 'comment', title: 'Comment', shown: true, wrap: true, text: (r) => r.comment ?? '' },
])

/** The old colors: Won green, Lost red, Unknown (once over) white; the rest the table's lavender. */
function rowClass(r: Row) {
  if (r.result === 'Won') return { class: 'won' }
  if (r.result === 'Lost') return { class: 'lost' }
  if (r.result === 'Unknown' && !r.running) return { class: 'unknown' }
  return {}
}

/** Saves your comment on one game's seat. */
function saveComment(r: Row, text: string) {
  void save.run(() => saveGameComment(r.game.id, { seat: r.seatId, text }), `Your comment on ${r.game.title} is saved.`)
}
</script>

<template>
  <LoadState :ready="!!data" :error="lookupError ?? played.error.value" />

  <template v-if="data">
    <h1 class="mb-1">Games Played Stats for {{ data.player.name }}</h1>
    <div class="mb-3">
      <router-link :to="playerUrl(data.player.name)">Player Stats</router-link> :
      <router-link :to="`${playerUrl(data.player.name)}/games-modded`">Games Modded</router-link>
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
      item-value="key"
      :row-props="rowClass"
      :search="search ?? ''"
      :empty="search ? 'No games match.' : 'No games yet.'"
    >
      <template #title>Games Played ({{ rows.length }})</template>

      <template #item.game="{ item }">
        <GameName :game="asPlayerGame(item.game)" />{{ ' ' }}<a v-if="item.game.threadId" :href="postsUrl(item.game.threadId, data.player.name)">({{ item.posts }} posts)</a>
        <div v-if="replaced(item)">
          Replaced <router-link :to="playerUrl(replaced(item)!.name)">{{ replaced(item)!.name }}</router-link>{{ replaced(item)!.when }}
        </div>
        <div v-for="r in replacedBy(item)" :key="r.name">
          Replaced by <router-link :to="playerUrl(r.name)">{{ r.name }}</router-link>{{ r.when }}
        </div>
      </template>

      <template #item.posts="{ item }">
        <a v-if="item.game.threadId" :href="postsUrl(item.game.threadId, data.player.name)">{{ item.posts }}</a>
        <template v-else>{{ item.posts }}</template>
      </template>

      <template #item.roleName="{ item }">
        <i v-if="!item.visible">Game In Progress</i>
        <template v-else>{{ item.roleName }}</template>
      </template>

      <template #item.comment="{ item }">
        <div class="d-flex align-start ga-1">
          <!-- Cleaned HTML (links only), as the game page shows it. -->
          <span class="flex-grow-1" v-html="item.comment ?? ''" />
          <FieldEditor
            v-if="own && item.game.status !== 'Sign-up'"
            :what="`your comment on ${item.game.title}`"
            :value="item.comment ?? ''"
            width="420"
            location="bottom end"
            @save="(t: string) => saveComment(item, t)"
          >
            <template #default="{ model }">
              <v-textarea v-model="model.value" label="Your comment on this game" rows="3" auto-grow max-rows="10" counter="2000" maxlength="2000" autofocus />
            </template>
          </FieldEditor>
        </div>
      </template>
    </ClassicTable>
  </template>

  <v-snackbar
    :model-value="save.notice.value !== null"
    :color="save.notice.value?.error ? 'error' : undefined"
    timeout="5000"
    @update:model-value="(v: boolean) => !v && (save.notice.value = null)"
  >
    {{ save.notice.value?.text }}
  </v-snackbar>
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
/* The old result colors (show_user_games_played.php). */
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
