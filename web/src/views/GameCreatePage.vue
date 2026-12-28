<!-- "Add a New Game - Sign-up Mode" (/games/new, the old create_a_game.php), linked
     from the front page. Any logged-in player can start a game in Sign-up and becomes
     its moderator. It sends POST /api/games, which checks the thread on BGG before
     saving anything; a refusal about the thread shows under the thread box, anything
     else under the form. Once the game is made, its page opens (Cassandra posts the
     player list in the thread). With "Physics game" ticked, the new game's Physics setup
     opens instead: a game uses physics once it has a setup, so there is nothing else to
     switch on. Login required. -->
<script setup lang="ts">
import { useQueryCache } from '@pinia/colada'
import type { GameCreate } from 'cassy-shared/api'
import { ApiError, createGame } from 'cassy-shared/client'
import { keys } from 'cassy-shared/queries'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import GameForm from '@/components/GameForm.vue'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const router = useRouter()
/** A physics game: its Physics setup opens next. */
const physics = ref(false)
const queryCache = useQueryCache()
const threadError = ref<string | null>(null)
const formError = ref<string | null>(null)
const busy = ref(false)

/** Refusals about the thread itself, shown under the thread box. */
const THREAD_CODES = new Set(['bad_thread', 'thread_in_use'])

async function submit(body: GameCreate) {
  threadError.value = null
  formError.value = null
  busy.value = true
  try {
    await createGame(body)
    void queryCache.invalidateQueries({ key: keys.front })
    void queryCache.invalidateQueries({ key: ['lists'] })
    await router.push(physics.value ? `/game/${body.threadId}/physics` : `/game/${body.threadId}`)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    if (e instanceof ApiError && THREAD_CODES.has(e.code)) threadError.value = message
    else formError.value = message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <h1 class="mb-3">Add a New Game - Sign-up Mode</h1>
  <p class="intro">
    Start the thread on BoardGameGeek first, then fill this in. Players sign up here, and Cassandra posts the player list in the
    thread and keeps it up to date as they join and leave.
  </p>
  <div class="intro">
    <v-checkbox v-model="physics" label="Physics game" density="compact" hide-details />
    <p v-if="physics" class="note">
      Once the game is added, its Physics setup opens, where you build the game's world: places, exits and items. The
      <router-link to="/help/physics">Physics Guide</router-link> explains it.
    </p>
  </div>
  <GameForm
    :moderator="user.name ?? ''"
    submit-text="Add Game"
    :thread-error="threadError"
    :form-error="formError"
    :busy="busy"
    @update:thread-id="threadError = null"
    @submit="submit"
  />
</template>

<style scoped>
.intro {
  max-width: 620px;
  margin-bottom: 12px;
}
.note {
  font-size: 12px;
  color: #555;
}
</style>
