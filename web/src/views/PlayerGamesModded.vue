<!-- The games a player moderated (/player/:name/games-modded, the old
     players/show_user_games_modded.php), each with their posts and their own comment,
     which they can change on their own page. -->
<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import EditButton from '@/components/EditButton.vue'
import GameName from '@/components/GameName.vue'
import PlayerViewBar from '@/components/PlayerViewBar.vue'
import type { Column } from '@/lib/columns'
import { playerUrl, postsUrl } from '@/lib/game'
import type { PlayerData } from '@/lib/player'
import { keepView, usePlayerViewer } from '@/lib/playerViewer'
import { usePlayerStore } from '@/stores/player'

const route = useRoute()
const name = computed(() => String(route.params.name))
const store = usePlayerStore()
const entry = computed(() => store.entry(name.value))
const data = computed(() => entry.value.data)
const { own } = usePlayerViewer(name)

watchEffect(() => (document.title = `Moderator Stats for ${name.value}`))

type Row = PlayerData['games_modded'][number] & { id: number }
const rows = computed<Row[]>(() => (data.value?.games_modded ?? []).map((g) => ({ ...g, id: g.game.id })))

const columns = computed<Column<Row>[]>(() => [
  { key: 'game', title: 'Game', shown: true, locked: true, wrap: true, sortValue: (r) => r.game.number ?? 0 },
  { key: 'posts', title: 'Posts', shown: false, align: 'end' },
  { key: 'comment', title: 'Comment', shown: true, wrap: true },
])
</script>

<template>
  <v-alert v-if="entry.error" type="error" density="compact" class="mb-4">{{ entry.error }}</v-alert>
  <v-progress-linear v-else-if="entry.loading" indeterminate color="primary" class="mb-4" />

  <template v-if="data">
    <PlayerViewBar :name="data.name" :own="own" />

    <h1 class="mb-1">Moderator Stats for {{ data.name }}</h1>
    <div class="mb-3">
      <router-link :to="{ path: playerUrl(data.name), query: keepView(route.query) }">Player Stats</router-link> :
      <router-link :to="{ path: `${playerUrl(data.name)}/games-played`, query: keepView(route.query) }">Games Played</router-link>
    </div>

    <ClassicTable id="player.gamesModded" title="Games Modded" :columns="columns" :rows="rows" empty="No games moderated yet.">
      <template #title>Games Modded ({{ rows.length }})</template>

      <template #item.game="{ item }">
        <GameName :game="item.game" />{{ ' ' }}<a v-if="item.game.thread_id" :href="postsUrl(item.game.thread_id, data.name)">({{ item.posts }} posts)</a>
      </template>
      <template #item.posts="{ item }">
        <a v-if="item.game.thread_id" :href="postsUrl(item.game.thread_id, data.name)">{{ item.posts }}</a>
      </template>
      <template #item.comment="{ item }">
        <!-- Plain text: the old page printed the comment as HTML. -->
        {{ item.comment }}
        <EditButton v-if="own" :what="`your comment on ${item.game.title}`" />
      </template>
    </ClassicTable>
  </template>
</template>
