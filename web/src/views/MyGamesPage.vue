<!-- My Stuff (/me/games; the old mystuff.php): the games you moderate that haven't
     started, under Sign-up, Scheduled and Unknown, each with its actions. [delete] asks
     first, then calls DELETE /api/games/:id. [edit] and [move to sign-up mode] open the
     moderator tools, which step 7.4 builds; until then they show what they will do. The
     actions are links that call code (ActionLink), never links that act. Login required. -->
<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import type { ModeratedGame } from 'cassy-shared/api'
import { deleteGame } from 'cassy-shared/client'
import { keys, myStuffQuery } from 'cassy-shared/queries'
import { computed, ref, watchEffect } from 'vue'
import ActionLink from '@/components/ActionLink.vue'
import LoadState from '@/components/LoadState.vue'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
watchEffect(() => (document.title = `My Stuff: ${user.name ?? ''}`))

const games = useQuery(myStuffQuery)
const SECTIONS = ['Sign-up', 'Scheduled', 'Unknown'] as const
const bySection = computed(() => SECTIONS.map((status) => ({ status, games: (games.data.value ?? []).filter((g) => g.status === status) })))

/** The game waiting for "Delete this game?" to be answered, or null. */
const confirming = ref<ModeratedGame | null>(null)
const queryCache = useQueryCache()
const remove = useMutation({
  mutation: (game: ModeratedGame) => deleteGame(game.id),
  onSuccess: () => {
    confirming.value = null
    void queryCache.invalidateQueries({ key: keys.lists('myStuff') })
    void queryCache.invalidateQueries({ key: keys.front })
  },
})

/**
 * A start date as the old page wrote it, in BGG time.
 * @param iso - the start (UTC ISO), or null
 * @returns "Dec 20, 2026", or "not set"
 */
const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }) : 'not set'
</script>

<template>
  <h1 class="mb-3">My Stuff: {{ user.name }}</h1>
  <LoadState :ready="!!games.data.value" :error="games.error.value" />
  <template v-if="games.data.value">
    <template v-for="s in bySection" :key="s.status">
      <h2 class="mt-4 mb-1">Games {{ s.status }}</h2>
      <ul v-if="s.games.length" class="ml-6">
        <li v-for="g in s.games" :key="g.id" class="mb-1">
          <router-link v-if="g.threadId" :to="`/game/${g.threadId}`">{{ g.title }}</router-link>
          <template v-else>{{ g.title }}</template>
          (Start Date: {{ day(g.startDate) }})<br />
          <ActionLink :action="`Edit ${g.title} (the moderator tools come with step 7.4)`">[edit]</ActionLink>{{ ' ' }}
          <ActionLink v-if="s.status !== 'Sign-up'" :action="`Move ${g.title} to sign-up (the moderator tools come with step 7.4)`">[move to sign-up mode]</ActionLink>{{ ' ' }}
          <a href="#" @click.prevent="confirming = g">[delete]</a>
        </li>
      </ul>
      <p v-else class="ml-6 text-medium-emphasis">None.</p>
    </template>
  </template>

  <v-dialog :model-value="confirming !== null" max-width="420" @update:model-value="(v: boolean) => !v && (confirming = null)">
    <v-card v-if="confirming" title="Delete this game?">
      <v-card-text>
        <p>{{ confirming.title }} will be deleted for good, with its sign-ups and chat rooms.</p>
        <v-alert v-if="remove.error.value" type="error" density="compact" class="mt-3">{{ remove.error.value.message }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="confirming = null">Keep it</v-btn>
        <v-btn color="error" variant="flat" :loading="remove.isLoading.value" @click="remove.mutate(confirming)">Delete</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
