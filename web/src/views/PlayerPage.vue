<!-- A player's stats page (/player/:name, the old players/show_player_stats.php): games
     played and moderated with their ranks, the six short lists of their games, Wolfy
     Awards and links. Every list is a ClassicTable, so it sorts
     and keeps its columns like the rest of the site. "Customize" picks which panels
     show, in which column (1-4, or full width below) and order (stores/playerPage.ts);
     a column with nothing in it disappears and the others share its width. -->
<script setup lang="ts">
import { mdiCog } from '@mdi/js'
import { computed, ref, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import CustomizePlayerDialog from '@/components/CustomizePlayerDialog.vue'
import GameName from '@/components/GameName.vue'
import PlayerViewBar from '@/components/PlayerViewBar.vue'
import type { Column } from '@/lib/columns'
import { articleUrl, postsUrl } from '@/lib/game'
import type { ListedGame, PlayerData } from '@/lib/player'
import { keepView, usePlayerViewer } from '@/lib/playerViewer'
import { usePlayerStore } from '@/stores/player'
import { PLAYER_LISTS, usePlayerPageStore, type PlayerPanelId } from '@/stores/playerPage'

const route = useRoute()
const name = computed(() => String(route.params.name))
const store = usePlayerStore()
const page = usePlayerPageStore()
const entry = computed(() => store.entry(name.value))
const data = computed(() => entry.value.data)
const { own } = usePlayerViewer(name)
const customizing = ref(false)

watchEffect(() => (document.title = `Player Stats for ${name.value}`))

const base = computed(() => `/player/${encodeURIComponent(name.value)}`)
const link = (path: string) => ({ path: base.value + path, query: keepView(route.query) })

/** The old page counted the player among the players they played with. */
const playedWith = computed(() => (data.value ? data.value.played_with - (data.value.played_with_includes_self ? 1 : 0) : 0))

interface ListRow extends ListedGame {
  /** Game and position: a player can be in one game twice (two seats). */
  id: string
  /** The order the old page lists them in (sign-ups: soonest first). */
  order: number
}
const rowsOf = (list: ListedGame[]): ListRow[] => list.map((g, i) => ({ ...g, id: `${g.game.id}-${i}`, order: i }))

const byTitle = (r: ListRow) => r.game.title.toLowerCase()
const byNumber = (r: ListRow) => r.game.number ?? 0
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
  const list = (title: string, games: ListedGame[], dated: boolean, show: Pick<GameList, 'num' | 'complex' | 'mods'>): GameList => ({
    title,
    rows: rowsOf(games),
    columns: dated ? [gameColumn(byTitle), startColumn] : [gameColumn(byNumber), postsColumn],
    ...show,
  })
  return {
    signedUp: list(`Currently Signed Up For (${d.signed_up.length})`, d.signed_up, true, { num: false, complex: true, mods: true }),
    futureModded: list(`Future Modded Games (${d.future_modded.length})`, d.future_modded, true, { num: false, complex: true, mods: false }),
    playing: list(`Currently Playing (${d.playing.length})`, d.playing, false, { num: true, complex: false, mods: true }),
    lastPlayed: list('Last 5 Games Played', d.last_played, false, { num: true, complex: false, mods: false }),
    moderating: list(`Currently Moderating (${d.moderating.length})`, d.moderating, false, { num: true, complex: false, mods: false }),
    lastModded: list('Last 5 Games Modded', d.last_modded, false, { num: true, complex: false, mods: false }),
  }
})

/** Whether a panel has anything to show for this player and viewer. */
function hasContent(id: PlayerPanelId, d: PlayerData): boolean {
  if (id === 'wolfy') return d.wolfy.length > 0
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
  <v-alert v-if="entry.error" type="error" density="compact" class="mb-4">{{ entry.error }}</v-alert>
  <v-progress-linear v-else-if="entry.loading" indeterminate color="primary" class="mb-4" />

  <template v-if="data">
    <v-alert type="info" variant="tonal" density="compact" class="mb-3" closable>
      Mockup for approval: {{ data.name }}'s pages from the dev VM (its copy of the site is from December 16). Pick who is
      looking below.
    </v-alert>
    <PlayerViewBar :name="data.name" :own="own" />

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
                <td class="text-end"><router-link :to="link('/games-played')">{{ data.played.games }}</router-link></td>
                <td class="text-end">{{ data.played.rank ?? '-' }}</td>
              </tr>
              <tr>
                <th>Games Modded</th>
                <td class="text-end"><router-link :to="link('/games-modded')">{{ data.modded.games }}</router-link></td>
                <td class="text-end">{{ data.modded.rank ?? '-' }}</td>
              </tr>
              <tr>
                <th>Played with other players</th>
                <td class="text-end"><router-link :to="`${base}/with`">{{ playedWith }}</router-link></td>
                <td></td>
              </tr>
            </tbody>
          </v-table>

          <v-table v-else-if="id === 'wolfy'" class="mb-4">
            <thead><tr><th class="text-center"><a href="/wolfy_awards.php">Wolfy Awards</a></th></tr></thead>
            <tbody>
              <tr v-for="a in data.wolfy" :key="`${a.award}-${a.year}-${a.thread_id}`">
                <td>
                  <a :href="articleUrl(a.award_post)">{{ a.award }} ({{ a.year }})</a>
                  <template v-if="a.thread_id"> - For <router-link :to="`/game/${a.thread_id}`">{{ a.title }}</router-link></template>
                </td>
              </tr>
            </tbody>
          </v-table>

          <div v-else-if="id === 'links'" class="links mb-4">
            <div><router-link :to="`/profile/${encodeURIComponent(data.name)}`">Cassandra Profile</router-link></div>
            <div v-if="own"><router-link to="/me/games">My Stuff</router-link> (games you're setting up)</div>
            <div><a :href="`https://boardgamegeek.com/user/${encodeURIComponent(data.name)}`">BGG Profile</a></div>
            <div><a :href="`/social/user/${encodeURIComponent(data.name)}`">Social Sites</a></div>
            <div v-for="t in data.wotw_threads" :key="t"><a :href="`https://boardgamegeek.com/thread/${t}`">Wolf of the Week Thread</a></div>
            <div><a :href="`/send_geekmail.php?to=${encodeURIComponent(data.name)}`">Send GeekMail</a></div>
          </div>

          <ClassicTable
            v-else-if="lists[id]"
            :id="`playerStats.${id}`"
            :title="lists[id]!.title"
            :columns="lists[id]!.columns"
            :rows="lists[id]!.rows"
            empty="None."
            class="mb-4"
          >
            <template #item.game="{ item }">
              <GameName :game="item.game" :num="lists[id]!.num" :complex="lists[id]!.complex" :mods="lists[id]!.mods" />
            </template>
            <template #item.posts="{ item }">
              <a v-if="item.game.thread_id" :href="postsUrl(item.game.thread_id, data.name)">{{ item.posts }}</a>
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
