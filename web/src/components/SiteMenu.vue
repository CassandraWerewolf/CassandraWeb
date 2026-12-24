<!-- The menu bar at the top of every page, as on the old site: home, the BGG forum,
     the player search (a player's stats, games, profile or social page) and the login
     (Log In opens components/LoginDialog.vue). The search links still go to the old paths. -->
<script setup lang="ts">
import { ref } from 'vue'
import { useGamesStore } from '@/stores/games'
import { useUserStore } from '@/stores/user'

const games = useGamesStore()
const user = useUserStore()

const searching = ref(false)
const player = ref<string | null>(null)
const page = ref('player')
const PAGES = [
  { value: 'player', title: 'Stats' },
  { value: 'games', title: 'Games' },
  { value: 'profile', title: 'Profile' },
  { value: 'social/user', title: 'Social' },
]

function go() {
  if (!player.value) return
  const name = encodeURIComponent(player.value)
  location.href = page.value === 'games' ? `/player/${name}/games_played` : `/${page.value}/${name}`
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
        :items="games.playerNames"
        density="compact"
        variant="outlined"
        hide-details
        auto-select-first
        class="search-field"
        @keyup.enter="go"
      />
      <v-select v-model="page" :items="PAGES" density="compact" variant="outlined" hide-details class="page-field" />
      <a href="#" @click.prevent="go">Go</a>
    </div>

    <v-spacer />
    <template v-if="user.loggedIn">
      <strong>Welcome, <a :href="`/player/${encodeURIComponent(user.name)}`">{{ user.name }}</a></strong>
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
/* The fields sit in a 32 px bar: trim Vuetify's compact field height to fit. */
.site-menu :deep(.v-field) {
  --v-input-control-height: 26px;
  --v-field-input-padding-top: 2px;
  --v-field-input-padding-bottom: 2px;
  font-size: 12px;
}
</style>
