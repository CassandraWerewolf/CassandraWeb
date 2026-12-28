<!-- A player's stats page (/player/:name, the old players/show_player_stats.php): games
     played and moderated with their ranks, the six short lists of their games, Wolfy
     Awards and links (GET /api/players/:id, step 7.3). Every list is a ClassicTable, so
     it sorts and keeps its columns like the rest of the site. "Customize" picks which
     panels show, in which column (1-4, or full width below) and order
     (stores/playerPage.ts); a column with nothing in it disappears and the others share
     its width. Needs a login, as before. Left out until their pages exist: Social Sites
     (decided in January) and Send GeekMail (phase 6). -->
<script setup lang="ts">
import { mdiCog } from '@mdi/js'
import { useQuery } from '@pinia/colada'
import type { PlayerListGame, PlayerSummary } from 'cassy-shared/api'
import { playerSummaryQuery } from 'cassy-shared/queries'
import { computed, ref, watchEffect } from 'vue'
import ClassicTable from '@/components/ClassicTable.vue'
import CustomizePlayerDialog from '@/components/CustomizePlayerDialog.vue'
import GameName from '@/components/GameName.vue'
import LoadState from '@/components/LoadState.vue'
import { usePlayerByName } from '@/composables/usePlayerByName'
import type { Column } from '@/lib/columns'
import { startText } from '@/lib/frontPage'
import { articleUrl, playerUrl, postsUrl } from '@/lib/game'
import { asPlayerGame } from '@/lib/listGame'
import { PLAYER_LISTS, usePlayerPageStore, type PlayerPanelId } from '@/stores/playerPage'

const { playerId, storedName, own, error: lookupError } = usePlayerByName()
const page = usePlayerPageStore()
const summary = useQuery(() => ({ ...playerSummaryQuery(playerId.value ?? 0), enabled: playerId.value !== null }))
const data = computed(() => summary.data.value)
const customizing = ref(false)

watchEffect(() => (document.title = `Player Stats for ${storedName.value}`))

const base = computed(() => playerUrl(storedName.value))

interface ListRow extends PlayerListGame {
  /** Game and position: a player can be in one game twice (two seats). */
  key: string
  /** The order the API lists them in (sign-ups: soonest first). */
  order: number
}
const rowsOf = (list: PlayerListGame[]): ListRow[] => list.map((g, i) => ({ ...g, key: `${g.id}-${i}`, order: i }))

const byTitle = (r: ListRow) => r.title.toLowerCase()
const byNumber = (r: ListRow) => r.number ?? 0
const gameColumn = (sortValue: (r: ListRow) => string | number): Column<ListRow> => ({
  key: 'game',
  title: 'Game',
  shown: true,
  locked: true,
  wrap: true,
  sortValue,
})
const startColumn: Column<ListRow> = { key: 'start', title: 'Starts', shown: true, sortValue: (r) => r.order }
const postsColumn: Column<ListRow> = { key: 'posts', title: 'Posts', shown: true, align: 'end' }

/** A sign-up's start as the old page wrote it: "Dec-20-26", or "When Full". */
const startOf = (r: ListRow) => (r.startsWhenFull ? 'When Full' : (startText(r.startDate, false) ?? '?'))

interface GameList {
  title: string
  rows: ListRow[]
  columns: Column<ListRow>[]
  /** What the old page showed of each game (get_game()'s parameters). */
  num: boolean
  complex: boolean
  mods: boolean
}

/** The six lists, by panel. */
const lists = computed<Partial<Record<PlayerPanelId, GameList>>>(() => {
  const d = data.value
  if (!d) return {}
  const list = (title: string, games: PlayerListGame[], dated: boolean, show: Pick<GameList, 'num' | 'complex' | 'mods'>): GameList => ({
    title,
    rows: rowsOf(games),
    columns: dated ? [gameColumn(byTitle), startColumn] : [gameColumn(byNumber), postsColumn],
    ...show,
  })
  const l = d.lists
  return {
    signedUp: list(`Currently Signed Up For (${l.signedUp.length})`, l.signedUp, true, { num: false, complex: true, mods: true }),
    futureModded: list(`Future Modded Games (${l.willModerate.length})`, l.willModerate, true, { num: false, complex: true, mods: false }),
    playing: list(`Currently Playing (${l.playing.length})`, l.playing, false, { num: true, complex: false, mods: true }),
    lastPlayed: list('Last 5 Games Played', l.lastPlayed, false, { num: true, complex: false, mods: false }),
    moderating: list(`Currently Moderating (${l.moderating.length})`, l.moderating, false, { num: true, complex: false, mods: false }),
    lastModded: list('Last 5 Games Modded', l.lastModerated, false, { num: true, complex: false, mods: false }),
  }
})

/** Whether a panel has anything to show for this player. */
function hasContent(id: PlayerPanelId, d: PlayerSummary): boolean {
  if (id === 'wolfy') return d.wolfys.length > 0
  if (PLAYER_LISTS.includes(id) && page.hideEmpty) return (lists.value[id]?.rows.length ?? 0) > 0
  return true
}

/** The cells to draw: the columns that have any panels (sharing the width), then each full-width panel. */
const cells = computed(() => {
  const d = data.value
  const visible = d ? page.layout.filter((p) => p.shown && hasContent(p.id, d)) : []
  const columns = ([1, 2, 3, 4] as const)
    .map((c) => visible.filter((p) => p.column === c).map((p) => p.id))
    .filter((ids) => ids.length > 0)
  const below = visible.filter((p) => p.column === 'below').map((p) => p.id)
  return [...columns.map((ids) => ({ ids, md: 12 / columns.length })), ...below.map((id) => ({ ids: [id], md: 12 }))]
})
</script>

<template>
  <LoadState :ready="!!data" :error="lookupError ?? summary.error.value" />

  <template v-if="data">
    <div class="d-flex align-center mb-3">
      <h1>Player Stats for {{ data.name }}</h1>
      <v-spacer />
      <v-btn :prepend-icon="mdiCog" size="small" @click="customizing = true">Customize</v-btn>
    </div>

    <!-- Each panel, wherever the layout puts it: the columns side by side, then the
         full-width ones (a 12-wide cell starts a new line). -->
    <v-row>
      <v-col v-for="(cell, c) in cells" :key="c" cols="12" :md="cell.md">
        <template v-for="id in cell.ids" :key="id">
          <!-- Totals and ranks: a small v-table, as the old one (not sortable: three fixed rows). -->
          <v-table v-if="id === 'totals'" class="mb-4">
            <thead>
              <tr><th></th><th class="text-end">Total</th><th class="text-end">Rank</th></tr>
            </thead>
            <tbody>
              <tr>
                <th>Games Played</th>
                <td class="text-end"><router-link :to="`${base}/games-played`">{{ data.played.games }}</router-link></td>
                <td class="text-end">{{ data.played.rank ?? '-' }}</td>
              </tr>
              <tr>
                <th>Games Modded</th>
                <td class="text-end"><router-link :to="`${base}/games-modded`">{{ data.moderated.games }}</router-link></td>
                <td class="text-end">{{ data.moderated.rank ?? '-' }}</td>
              </tr>
              <tr>
                <th>Played with other players</th>
                <td class="text-end"><router-link :to="`${base}/with`">{{ data.playedWith }}</router-link></td>
                <td></td>
              </tr>
            </tbody>
          </v-table>

          <v-table v-else-if="id === 'wolfy'" class="mb-4">
            <thead><tr><th class="text-center"><router-link to="/wolfys">Wolfy Awards</router-link></th></tr></thead>
            <tbody>
              <tr v-for="(a, i) in data.wolfys" :key="i">
                <td>
                  <a v-if="a.post" :href="articleUrl(a.post)">{{ a.award }} ({{ a.year }})</a>
                  <template v-else>{{ a.award }} ({{ a.year }})</template>
                  <template v-if="a.game">
                    - For
                    <router-link v-if="a.game.threadId" :to="`/game/${a.game.threadId}`">{{ a.game.title }}</router-link>
                    <template v-else>{{ a.game.title }}</template>
                  </template>
                </td>
              </tr>
            </tbody>
          </v-table>

          <div v-else-if="id === 'links'" class="links mb-4">
            <div><router-link :to="`/profile/${encodeURIComponent(data.name)}`">Cassandra Profile</router-link></div>
            <div><a :href="`https://boardgamegeek.com/user/${encodeURIComponent(data.name)}`">BGG Profile</a></div>
            <div v-for="w in data.wotw" :key="w.num">
              <a :href="`https://boardgamegeek.com/thread/${w.threadId}`">Wolf of the Week Thread</a> (week {{ w.num }})
            </div>
            <div v-if="own"><router-link to="/me/games">My Stuff</router-link> (games you're setting up)</div>
          </div>

          <ClassicTable
            v-else-if="lists[id]"
            :id="`playerStats.${id}`"
            :title="lists[id]!.title"
            :columns="lists[id]!.columns"
            :rows="lists[id]!.rows"
            item-value="key"
            empty="None."
            class="mb-4"
          >
            <template #item.game="{ item }">
              <GameName :game="asPlayerGame(item)" :num="lists[id]!.num" :complex="lists[id]!.complex" :mods="lists[id]!.mods" />
            </template>
            <template #item.start="{ item }">{{ startOf(item) }}</template>
            <template #item.posts="{ item }">
              <a v-if="item.threadId" :href="postsUrl(item.threadId, data.name)">{{ item.posts }}</a>
              <template v-else>{{ item.posts }}</template>
            </template>
          </ClassicTable>
        </template>
      </v-col>
    </v-row>

    <CustomizePlayerDialog v-model="customizing" />
  </template>
</template>

<style scoped>
/* The totals table's row labels. */
tbody th {
  text-align: start;
  white-space: nowrap;
}
.links > div {
  padding: 1px 0;
}
</style>
