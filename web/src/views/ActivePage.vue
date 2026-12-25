<!-- Active players and moderators (/active; the old show_active.php): the people holding
     a seat in a running game, and its moderators, side by side. Public, as before. A
     player replaced out of a running game is no longer listed (5.2 decision b). -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { activeQuery } from 'cassy-shared/queries'
import { watchEffect } from 'vue'
import ClassicTable from '@/components/ClassicTable.vue'
import LoadState from '@/components/LoadState.vue'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'

watchEffect(() => (document.title = 'Active Players and Moderators'))
const active = useQuery(activeQuery)

type Row = { id: number; name: string }
const columns: Column<Row>[] = [{ key: 'name', title: 'Name', shown: true, locked: true }]
</script>

<template>
  <h1 class="mb-1">Active Players and Moderators</h1>
  <p class="mb-3">These players are currently playing or moderating a running game.</p>
  <LoadState :ready="!!active.data.value" :error="active.error.value" />
  <div v-if="active.data.value" class="d-flex flex-wrap ga-6 align-start">
    <ClassicTable id="lists.activePlayers" title="Players" :columns="columns" :rows="active.data.value.players" empty="Nobody is playing right now.">
      <template #title>Players ({{ active.data.value.players.length }})</template>
      <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
    </ClassicTable>
    <ClassicTable id="lists.activeModerators" title="Moderators" :columns="columns" :rows="active.data.value.moderators" empty="Nobody is moderating right now.">
      <template #title>Moderators ({{ active.data.value.moderators.length }})</template>
      <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
    </ClassicTable>
  </div>
</template>
