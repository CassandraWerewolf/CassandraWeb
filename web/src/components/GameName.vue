<!-- A game the way the old get_game() wrote it in lists: its complexity icon, "123) ",
     the title linked to the game page, then its moderators linked to their pages.
     Each part is optional, as in the old function's parameters. -->
<script setup lang="ts">
import type { PlayerGame } from '@/lib/player'
import { playerUrl } from '@/lib/game'

withDefaults(defineProps<{ game: PlayerGame; num?: boolean; complex?: boolean; mods?: boolean }>(), {
  num: true,
  complex: false,
  mods: false,
})
</script>

<template>
  <span>
    <img v-if="complex && game.complex" :src="`/images/${game.complex}_small.png`" :alt="game.complex" :title="game.complex" class="mr-1" />
    <template v-if="num">{{ game.number ?? '*' }}) </template>
    <router-link v-if="game.thread_id" :to="`/game/${game.thread_id}`">{{ game.title }}</router-link>
    <template v-else>{{ game.title }}</template>
    <template v-if="mods && game.mods.length">
      {{ ' ' }}(<template v-for="(m, i) in game.mods" :key="m"><template v-if="i">, </template><router-link :to="playerUrl(m)">{{ m }}</router-link></template>)
    </template>
  </span>
</template>
