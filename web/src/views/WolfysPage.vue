<!-- The Wolfy Awards (/wolfys; the old wolfy_awards.php): one table per year, players'
     awards beside games' awards, each award linked to its BGG post, each game with its
     moderators. Login required, as before. -->
<script setup lang="ts">
import type { WolfyAward } from 'cassy-shared/api'
import { useQuery } from '@pinia/colada'
import { wolfysQuery } from 'cassy-shared/queries'
import { computed, watchEffect } from 'vue'
import GameName from '@/components/GameName.vue'
import LoadState from '@/components/LoadState.vue'
import { playerUrl } from '@/lib/game'
import { asPlayerGame } from '@/lib/listGame'

watchEffect(() => (document.title = 'Wolfy Awards'))
const awards = useQuery(wolfysQuery)

/** One year's table: its player awards and game awards, paired row by row as the old page did. */
interface YearTable {
  year: number
  rows: { player: WolfyAward | null; game: WolfyAward | null }[]
}

const years = computed<YearTable[]>(() => {
  const byYear = new Map<number, WolfyAward[]>()
  for (const a of awards.data.value ?? []) byYear.set(a.year, [...(byYear.get(a.year) ?? []), a])
  return [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, awards]) => {
      const players = awards.filter((a) => a.player)
      const games = awards.filter((a) => a.game)
      const n = Math.max(players.length, games.length)
      return { year, rows: Array.from({ length: n }, (_, i) => ({ player: players[i] ?? null, game: games[i] ?? null })) }
    })
})

const postUrl = (post: number) => `https://boardgamegeek.com/article/${post}#${post}`
</script>

<template>
  <h1 class="mb-3">Wolfy Awards</h1>
  <LoadState :ready="!!awards.data.value" :error="awards.error.value" />
  <v-table v-for="y in years" :key="y.year" class="classic-table fit mb-4" density="compact">
    <thead>
      <tr><th colspan="4" class="text-center">{{ y.year }}</th></tr>
      <tr><th colspan="2" class="text-center">Player Awards</th><th colspan="2" class="text-center">Game Awards</th></tr>
    </thead>
    <tbody>
      <tr v-for="(r, i) in y.rows" :key="i">
        <td>
          <template v-if="r.player">
            <a v-if="r.player.post" :href="postUrl(r.player.post)">{{ r.player.award }}</a>
            <template v-else>{{ r.player.award }}</template>
          </template>
        </td>
        <td><router-link v-if="r.player?.player" :to="playerUrl(r.player.player.name)">{{ r.player.player.name }}</router-link></td>
        <td>
          <template v-if="r.game">
            <a v-if="r.game.post" :href="postUrl(r.game.post)">{{ r.game.award }}</a>
            <template v-else>{{ r.game.award }}</template>
          </template>
        </td>
        <td><GameName v-if="r.game?.game" :game="asPlayerGame(r.game.game)" :num="false" mods /></td>
      </tr>
    </tbody>
  </v-table>
</template>

<style scoped>
.fit {
  width: fit-content;
}
</style>
