<!-- The game lists (/games?type=all|evil|good|other|in_progress|missing_info; the old
     show_games.php): every game of that kind, newest first, written as the old list did
     ("123) [icon] Title (moderators)"), with the winner, the phase and day, or the
     moderator in the second column. Linked from the counts on the Fun Stats page. New: a
     row of links to the other lists. Login required, as before. -->
<script setup lang="ts">
import type { GameListItem, GameListType } from 'cassy-shared/api'
import { useQuery } from '@pinia/colada'
import { gameListQuery } from 'cassy-shared/queries'
import { computed, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import GameName from '@/components/GameName.vue'
import LoadState from '@/components/LoadState.vue'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'
import { asPlayerGame } from '@/lib/listGame'

const TYPES: { type: GameListType; title: string; link: string }[] = [
  { type: 'all', title: 'All Games', link: 'All' },
  { type: 'evil', title: 'All Games Won by Evil', link: 'Won by Evil' },
  { type: 'good', title: 'All Games Won by Good', link: 'Won by Good' },
  { type: 'other', title: 'All Other Type Games', link: 'Other' },
  { type: 'in_progress', title: 'Games In Progress', link: 'In Progress' },
  { type: 'missing_info', title: 'Finished Games With Missing Role Info', link: 'Missing role info' },
]

const route = useRoute()
const type = computed<GameListType>(() => TYPES.find((t) => t.type === route.query.type)?.type ?? 'all')
const title = computed(() => TYPES.find((t) => t.type === type.value)!.title)
const list = useQuery(() => gameListQuery(type.value))
const rows = computed(() => list.data.value ?? [])
watchEffect(() => (document.title = title.value))

const second = computed(() =>
  type.value === 'missing_info'
    ? { key: 'moderators', title: 'Moderator' }
    : type.value === 'in_progress'
      ? { key: 'status', title: 'Status' }
      : { key: 'winner', title: 'Winner' },
)

const columns = computed<Column<GameListItem>[]>(() => [
  {
    key: 'game',
    title: 'Game',
    shown: true,
    locked: true,
    wrap: true,
    sortValue: (r) => r.number ?? 0,
    text: (r) => `${r.title} ${r.moderators.map((m) => m.name).join(' ')}`,
  },
  {
    key: second.value.key,
    title: second.value.title,
    shown: true,
    sortValue: (r) => (type.value === 'in_progress' ? r.day * 2 + (r.phase === 'night' ? 1 : 0) : (r.winner ?? '')),
  },
])
</script>

<template>
  <h1 class="mb-1">{{ title }}</h1>
  <div class="mb-3 type-links">
    <template v-for="(t, i) in TYPES" :key="t.type">
      <template v-if="i"> : </template>
      <strong v-if="t.type === type">{{ t.link }}</strong>
      <router-link v-else :to="{ path: '/games', query: t.type === 'all' ? {} : { type: t.type } }">{{ t.link }}</router-link>
    </template>
  </div>

  <LoadState :ready="!!list.data.value" :error="list.error.value" />
  <ClassicTable v-if="list.data.value" :id="`lists.games.${type}`" :title="title" :columns="columns" :rows="rows" empty="No games of this kind.">
    <template #title>{{ title }} ({{ rows.length }})</template>
    <template #item.game="{ item }">
      <GameName :game="asPlayerGame(item)" complex mods />
    </template>
    <template #item.winner="{ item }">{{ item.winner ?? '' }}</template>
    <template #item.status="{ item }">{{ item.phase === 'night' ? 'Night' : 'Day' }} {{ item.day }}</template>
    <template #item.moderators="{ item }">
      <template v-for="(m, i) in item.moderators" :key="m.id"><template v-if="i">, </template><router-link :to="playerUrl(m.name)">{{ m.name }}</router-link></template>
    </template>
  </ClassicTable>
</template>
