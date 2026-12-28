<!-- The games a player moderated (/player/:name/games-modded, the old
     players/show_user_games_modded.php; GET /api/players/:id/games-moderated, step 7.3),
     each with their posts and their own comment. On your own page each game past
     sign-up has a pencil for your comment (PUT /api/games/:id/moderator-comment). Needs
     a login, as before. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { GameModerated } from 'cassy-shared/api'
import { saveModeratorComment } from 'cassy-shared/client'
import { keys, playerGamesModeratedQuery } from 'cassy-shared/queries'
import { computed, watchEffect } from 'vue'
import ClassicTable from '@/components/ClassicTable.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import GameName from '@/components/GameName.vue'
import LoadState from '@/components/LoadState.vue'
import { usePlayerByName } from '@/composables/usePlayerByName'
import { useSaveAction } from '@/composables/useSaveAction'
import type { Column } from '@/lib/columns'
import { playerUrl, postsUrl } from '@/lib/game'
import { asPlayerGame } from '@/lib/listGame'

const { playerId, storedName, own, error: lookupError } = usePlayerByName()
const moderated = useQuery(() => ({ ...playerGamesModeratedQuery(playerId.value ?? 0), enabled: playerId.value !== null }))
const save = useSaveAction(() => (playerId.value === null ? [] : [keys.player(playerId.value, 'moderated')]))

watchEffect(() => (document.title = `Moderator Stats for ${storedName.value}`))

const rows = computed<GameModerated[]>(() => moderated.data.value ?? [])

const columns = computed<Column<GameModerated>[]>(() => [
  { key: 'game', title: 'Game', shown: true, locked: true, wrap: true, sortValue: (r) => r.number, text: (r) => `${r.number}) ${r.title}` },
  { key: 'posts', title: 'Posts', shown: false, align: 'end' },
  { key: 'comment', title: 'Comment', shown: true, wrap: true, text: (r) => r.comment ?? '' },
])

/** Saves your moderator's comment on one game. */
function saveComment(g: GameModerated, text: string) {
  void save.run(() => saveModeratorComment(g.id, { text }), `Your comment on ${g.title} is saved.`)
}
</script>

<template>
  <LoadState :ready="!!moderated.data.value" :error="lookupError ?? moderated.error.value" />

  <template v-if="moderated.data.value">
    <h1 class="mb-1">Moderator Stats for {{ storedName }}</h1>
    <div class="mb-3">
      <router-link :to="playerUrl(storedName)">Player Stats</router-link> :
      <router-link :to="`${playerUrl(storedName)}/games-played`">Games Played</router-link>
    </div>

    <ClassicTable id="player.gamesModded" title="Games Modded" :columns="columns" :rows="rows" empty="No games moderated yet.">
      <template #title>Games Modded ({{ rows.length }})</template>

      <template #item.game="{ item }">
        <GameName :game="asPlayerGame(item)" />{{ ' ' }}<a v-if="item.threadId" :href="postsUrl(item.threadId, storedName)">({{ item.posts }} posts)</a>
      </template>
      <template #item.posts="{ item }">
        <a v-if="item.threadId" :href="postsUrl(item.threadId, storedName)">{{ item.posts }}</a>
        <template v-else>{{ item.posts }}</template>
      </template>
      <template #item.comment="{ item }">
        <div class="d-flex align-start ga-1">
          <!-- Cleaned HTML (links only), as the game page shows it. -->
          <span class="flex-grow-1" v-html="item.comment ?? ''" />
          <FieldEditor
            v-if="own && item.status !== 'Sign-up'"
            :what="`your comment on ${item.title}`"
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
