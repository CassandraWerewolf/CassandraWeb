<!-- Who a player has played with (/player/:name/with; the old players/show_played_with.php):
     everyone they shared a Finished game with and how many, most first; each count opens
     the games the two shared (/player/:name/with/:other). Needs a login, as before.
     Fixed from the old page: the player no longer counts themself, and the second table
     gets a real "Games" header. MOCKUP on sample data (mock/players.ts) until step 7.3
     moves it to GET /api/players/:id/played-with. -->
<script setup lang="ts">
import type { PlayedGame, PlayedWith } from 'cassy-shared/api'
import { computed, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import MockupNote from '@/components/MockupNote.vue'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'
import { MOCK_PLAYED_WITH, mockPlayedTogether } from '@/mock/players'

const route = useRoute()
const name = computed(() => String(route.params.name))
const other = computed(() => (route.params.other ? String(route.params.other) : null))

watchEffect(() => (document.title = other.value ? `${name.value} and ${other.value}` : `${name.value} has played with...`))

const withUrl = (o: string) => `${playerUrl(name.value)}/with/${encodeURIComponent(o)}`

const people = computed(() => MOCK_PLAYED_WITH)
const shared = computed(() => (other.value ? mockPlayedTogether(other.value) : []))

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
  <MockupNote>
    <span>Try:</span>
    <router-link :to="`/player/${encodeURIComponent(name)}/with`">everyone</router-link>
    <router-link :to="withUrl('Thornfield')">with Thornfield</router-link>
  </MockupNote>

  <h1 class="mb-1">{{ name }} has played with...</h1>
  <div class="mb-3">
    <router-link :to="playerUrl(name)">{{ name }}'s stats</router-link>
    <template v-if="other">
      · <router-link :to="`/player/${encodeURIComponent(name)}/with`">Everyone {{ name }} has played with</router-link>
    </template>
  </div>

  <template v-if="other">
    <h2 class="mb-2">
      <router-link :to="playerUrl(other)">{{ other }}</router-link> in {{ shared.length }}
      {{ shared.length === 1 ? 'game' : 'games' }}
    </h2>
    <div class="d-flex"><ClassicTable id="playedWith.games" title="Games Played Together" :columns="gameColumns" :rows="shared" empty="No Finished games together.">
      <template #item.title="{ item }">
        <router-link v-if="item.threadId" :to="`/game/${item.threadId}`">{{ item.title }}</router-link>
        <template v-else>{{ item.title }}</template>
      </template>
    </ClassicTable></div>
  </template>

  <div v-else class="d-flex"><ClassicTable id="playedWith.people" title="Players" :columns="peopleColumns" :rows="people" empty="No Finished games yet.">
    <template #title>Players ({{ people.length }})</template>
    <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
    <template #item.games="{ item }"><router-link :to="withUrl(item.name)">{{ item.games }}</router-link></template>
  </ClassicTable></div>
</template>
