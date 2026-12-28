<!-- Who a player has played with (/player/:name/with; the old players/show_played_with.php;
     GET /api/players/:id/played-with, step 7.3): everyone they shared a Finished game with
     and how many, most first; each count opens the games the two shared
     (/player/:name/with/:other, the same endpoint with ?with=). Needs a login, as before.
     Fixed from the old page: the player no longer counts themself, and the second table
     gets a real "Games" header. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { PlayedGame, PlayedWith } from 'cassy-shared/api'
import { playedTogetherQuery, playedWithQuery } from 'cassy-shared/queries'
import { computed, watchEffect } from 'vue'
import ClassicTable from '@/components/ClassicTable.vue'
import LoadState from '@/components/LoadState.vue'
import { usePlayerByName } from '@/composables/usePlayerByName'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'

const player = usePlayerByName()
const other = usePlayerByName('other')
const name = player.storedName
const hasOther = computed(() => other.name.value !== '')

const people = useQuery(() => ({
  ...playedWithQuery(player.playerId.value ?? 0),
  enabled: player.playerId.value !== null && !hasOther.value,
}))
const together = useQuery(() => ({
  ...playedTogetherQuery({ playerId: player.playerId.value ?? 0, otherId: other.playerId.value ?? 0 }),
  enabled: player.playerId.value !== null && other.playerId.value !== null,
}))

watchEffect(() => (document.title = hasOther.value ? `${name.value} and ${other.storedName.value}` : `${name.value} has played with...`))

const withUrl = (o: string) => `${playerUrl(name.value)}/with/${encodeURIComponent(o)}`

const ready = computed(() => (hasOther.value ? !!together.data.value : !!people.data.value))
const error = computed(
  () => player.error.value ?? (hasOther.value ? (other.error.value ?? together.error.value) : people.error.value),
)
const shared = computed(() => together.data.value ?? [])

const peopleColumns: Column<PlayedWith>[] = [
  { key: 'name', title: 'Player', shown: true, locked: true, sortValue: (r) => r.name.toLowerCase() },
  { key: 'games', title: 'Games Together', shown: true, align: 'end' },
]
const gameColumns: Column<PlayedGame>[] = [
  { key: 'number', title: '#', shown: true, align: 'end' },
  { key: 'title', title: 'Game', shown: true, locked: true, wrap: true, sortValue: (r) => r.title.toLowerCase() },
]
</script>

<template>
  <LoadState :ready="ready" :error="error" />

  <template v-if="ready">
    <h1 class="mb-1">{{ name }} has played with...</h1>
    <div class="mb-3">
      <router-link :to="playerUrl(name)">{{ name }}'s stats</router-link>
      <template v-if="hasOther">
        · <router-link :to="`${playerUrl(name)}/with`">Everyone {{ name }} has played with</router-link>
      </template>
    </div>

    <template v-if="hasOther">
      <h2 class="mb-2">
        <router-link :to="playerUrl(other.storedName.value)">{{ other.storedName.value }}</router-link> in {{ shared.length }}
        {{ shared.length === 1 ? 'game' : 'games' }}
      </h2>
      <div class="d-flex">
        <ClassicTable id="playedWith.games" title="Games Played Together" :columns="gameColumns" :rows="shared" empty="No Finished games together.">
          <template #item.title="{ item }">
            <router-link v-if="item.threadId" :to="`/game/${item.threadId}`">{{ item.title }}</router-link>
            <template v-else>{{ item.title }}</template>
          </template>
        </ClassicTable>
      </div>
    </template>

    <div v-else class="d-flex">
      <ClassicTable id="playedWith.people" title="Players" :columns="peopleColumns" :rows="people.data.value ?? []" empty="No Finished games yet.">
        <template #title>Players ({{ people.data.value?.length ?? 0 }})</template>
        <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
        <template #item.games="{ item }"><router-link :to="withUrl(item.name)">{{ item.games }}</router-link></template>
      </ClassicTable>
    </div>
  </template>
</template>
