<!-- Game IDs (step 7.7; the old admin/game_ids.php): every game with its database id,
     number and title (linked to its page), status, start and end. Level 1. A search box
     filters the rows. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { AdminGame } from 'cassy-shared/api'
import { adminGames } from 'cassy-shared/client'
import { mdiMagnify } from '@mdi/js'
import { computed, ref, watchEffect } from 'vue'
import ClassicTable from '@/components/ClassicTable.vue'
import LoadState from '@/components/LoadState.vue'
import type { Column } from '@/lib/columns'
import { day } from '@/lib/admin'

const list = useQuery({ key: ['admin', 'games'], query: adminGames })
const rows = computed(() => list.data.value ?? [])
const search = ref('')
watchEffect(() => (document.title = "Cassandra Game IDs"))

const name = (g: AdminGame) => `${g.number ?? '*'}) ${g.title}`
const columns: Column<AdminGame>[] = [
  { key: 'id', title: 'Game ID', shown: true, align: 'end' },
  { key: 'title', title: 'Game', shown: true, locked: true, wrap: true, sortValue: (g) => g.number ?? 0, text: name },
  { key: 'status', title: 'Status', shown: true },
  { key: 'start', title: 'Start', shown: true, sortValue: (g) => g.start ?? '' },
  { key: 'end', title: 'End', shown: true, sortValue: (g) => g.end ?? '' },
  { key: 'threadId', title: 'BGG thread', shown: false, align: 'end', sortValue: (g) => g.threadId ?? 0 },
]
</script>

<template>
  <h1 class="mb-1">Cassandra Game IDs</h1>
  <p class="mb-3"><router-link to="/admin">Admin Index Page</router-link></p>
  <LoadState :ready="!!list.data.value" :error="list.error.value" />
  <template v-if="list.data.value">
    <v-text-field v-model="search" :prepend-inner-icon="mdiMagnify" label="Search ids, numbers, titles and statuses" variant="outlined" density="compact" clearable hide-details class="search mb-2" />
    <ClassicTable id="admin.games" title="Games" :columns="columns" :rows="rows" :search="search ?? ''" :empty="search ? 'No games match.' : 'No games.'">
      <template #title>Games ({{ rows.length }})</template>
      <template #item.title="{ item }">
        <router-link v-if="item.threadId" :to="`/game/${item.threadId}`">{{ name(item) }}</router-link>
        <template v-else>{{ name(item) }}</template>
      </template>
      <template #item.start="{ item }">{{ day(item.start) }}</template>
      <template #item.end="{ item }">{{ day(item.end) }}</template>
      <template #item.threadId="{ item }">{{ item.threadId ?? '' }}</template>
    </ClassicTable>
  </template>
</template>

<style scoped>
.search {
  max-width: 420px;
}
</style>
