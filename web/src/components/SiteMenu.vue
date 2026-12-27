<!-- The menu bar at the top of every page, as on the old site: home, the BGG forum,
     the search (a player's stats, games or profile; a game by title or number) and the
     login (Log In opens components/LoginDialog.vue). The boxes ask the server as you
     type (GET /api/search/players and /api/search/games, at most 20 each), a moment
     after the last key. "Social" waits for the January decision on the social pages. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { gameSearchQuery, playerSearchQuery } from 'cassy-shared/queries'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { gameChoices } from '@/lib/search'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const router = useRouter()

/** The drop-down lists in the menu's small type. */
const MENU_LIST = { contentClass: 'site-menu-list' }
/** How long after the last key a search is sent. */
const TYPING_PAUSE_MS = 250

const searching = ref(false)
const page = ref('player')
const PAGES = [
  { value: 'player', title: 'Stats' },
  { value: 'games', title: 'Games' },
  { value: 'profile', title: 'Profile' },
]

/** What's typed in a box, sent once typing pauses. */
function settled(typed: () => string) {
  const value = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(typed, (text) => {
    clearTimeout(timer)
    timer = setTimeout(() => (value.value = text), TYPING_PAUSE_MS)
  })
  return value
}

const playerTyped = ref('')
const playerText = settled(() => playerTyped.value ?? '')
const players = useQuery(() => playerSearchQuery(playerText.value))
const playerNames = computed(() => (players.data.value ?? []).map((p) => p.name))
const player = ref<string | null>(null)

const gameTyped = ref('')
const gameText = settled(() => gameTyped.value ?? '')
const games = useQuery(() => gameSearchQuery(gameText.value))
const gameItems = computed(() => gameChoices(games.data.value ?? []))
const game = ref<number | null>(null)

function goPlayer() {
  if (!player.value) return
  const name = encodeURIComponent(player.value)
  void router.push(page.value === 'games' ? `/player/${name}/games-played` : `/${page.value}/${name}`)
}

function goGame() {
  const thread = (games.data.value ?? []).find((g) => g.id === game.value)?.threadId
  if (thread) void router.push(`/game/${thread}`)
}
</script>

<template>
  <!-- No density="compact": it takes 16 px off the height. -->
  <v-toolbar color="background" height="32" class="site-menu px-2">
    <a href="/">Cassandra Home</a>
    <v-divider vertical class="mx-3" />
    <a href="https://boardgamegeek.com/forum/58">BGG WW Forum</a>
    <v-divider vertical class="mx-3" />
    <a v-if="!searching" href="#" @click.prevent="searching = true">Search</a>
    <div v-else class="d-flex align-center ga-2">
      <span>Player:</span>
      <v-autocomplete
        v-model="player"
        v-model:search="playerTyped"
        :items="playerNames"
        :loading="players.isLoading.value"
        no-filter
        density="compact"
        variant="outlined"
        hide-details
        auto-select-first
        :menu-props="MENU_LIST"
        class="search-field"
        @keyup.enter="goPlayer"
      />
      <v-select v-model="page" :items="PAGES" :menu-props="MENU_LIST" density="compact" variant="outlined" hide-details class="page-field" />
      <a href="#" @click.prevent="goPlayer">Go</a>
      <v-divider vertical class="mx-2" />
      <span>Game:</span>
      <v-autocomplete
        v-model="game"
        v-model:search="gameTyped"
        :items="gameItems"
        :loading="games.isLoading.value"
        no-filter
        placeholder="Title or number"
        density="compact"
        variant="outlined"
        hide-details
        auto-select-first
        :menu-props="MENU_LIST"
        class="game-field"
        @keyup.enter="goGame"
      />
      <a href="#" @click.prevent="goGame">Go</a>
    </div>

    <v-spacer />
    <template v-if="user.loggedIn">
      <strong>Welcome, <router-link :to="`/player/${encodeURIComponent(user.name)}`">{{ user.name }}</router-link></strong>
      <v-divider vertical class="mx-3" />
      <!-- An action, so a click handler that sends POST /api/logout, not a GET link. -->
      <a href="#" @click.prevent="user.logout()">Log Out</a>
    </template>
    <a v-else href="#" @click.prevent="user.openLogin()">Log In</a>
  </v-toolbar>
</template>

<style scoped>
.site-menu {
  font-size: 12px;
}
.search-field {
  width: 200px;
}
.page-field {
  width: 110px;
}
.game-field {
  width: 260px;
}
/* The fields sit in a 32 px bar: trim Vuetify's compact field height to fit. */
.site-menu :deep(.v-field) {
  --v-input-control-height: 26px;
  --v-field-input-padding-top: 2px;
  --v-field-input-padding-bottom: 2px;
  font-size: 12px;
}
</style>

<style>
/* The search lists open outside the bar (an overlay), so this can't be scoped. */
.site-menu-list .v-list-item {
  min-height: 24px;
  font-size: 12px;
}
.site-menu-list .v-list-item-title {
  font-size: 12px;
}
</style>
