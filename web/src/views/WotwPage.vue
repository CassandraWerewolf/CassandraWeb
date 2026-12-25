<!-- Wolf of the Week (/wotw; the old wotw.php): every week, newest first, linked to its
     BGG thread, and the wolf. Staff and admins (levels 1-2) also get the "Add Wolf of
     the Week" form above it, as before; it sends POST /api/wotw, which checks the level
     again. Login required. -->
<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import type { Person, WotwWeek } from 'cassy-shared/api'
import { addWolfOfTheWeek } from 'cassy-shared/client'
import { keys, wotwQuery } from 'cassy-shared/queries'
import { computed, ref, watchEffect } from 'vue'
import ClassicTable from '@/components/ClassicTable.vue'
import LoadState from '@/components/LoadState.vue'
import PlayerPicker from '@/components/PlayerPicker.vue'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
watchEffect(() => (document.title = 'Wolf of the Week'))

const weeks = useQuery(wotwQuery)

/** Staff and admins may add a week (the endpoint checks it too). */
const canAdd = computed(() => user.loggedIn && (user.level ?? 9) <= 2)
const nextNum = computed(() => Math.max(0, ...(weeks.data.value ?? []).map((w) => w.num)) + 1)
const form = ref<{ num: string; startDate: string; threadId: string; player: Person | null }>({ num: '', startDate: '', threadId: '', player: null })
/** A problem the form finds before sending, or null. */
const problem = ref<string | null>(null)

const queryCache = useQueryCache()
const add = useMutation({
  mutation: () => {
    const f = form.value
    return addWolfOfTheWeek({
      player: f.player!.id,
      num: Number(f.num || nextNum.value),
      startDate: f.startDate || null,
      threadId: Number(f.threadId),
    })
  },
  onSuccess: () => {
    form.value = { num: '', startDate: '', threadId: '', player: null }
    void queryCache.invalidateQueries({ key: keys.lists('wotw') })
  },
})

/** Checks the form, then sends it. */
function submit() {
  const f = form.value
  problem.value = !f.player
    ? 'Choose the wolf.'
    : !/^\d+$/.test(f.threadId) || Number(f.threadId) < 1
      ? 'The BGG thread number is a whole number.'
      : f.num && (!/^\d+$/.test(f.num) || Number(f.num) < 1)
        ? 'The week number is a whole number.'
        : null
  if (!problem.value) add.mutate()
}

const columns: Column<WotwWeek>[] = [
  { key: 'num', title: 'Week #', shown: true, align: 'center' },
  { key: 'startDate', title: 'Start Date', shown: true, align: 'center', sortValue: (r) => r.startDate ?? '' },
  { key: 'player', title: 'Wolf', shown: true, locked: true, sortValue: (r) => r.player.name },
]

const threadUrl = (id: number) => `https://boardgamegeek.com/thread/${id}`
/**
 * A week's start date as the old page wrote it.
 * @param d - "YYYY-MM-DD", or null
 * @returns "Dec 21, 2026", or nothing
 */
const day = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''
</script>

<template>
  <template v-if="canAdd">
    <h1 class="mb-2">Add Wolf of the Week</h1>
    <form class="d-flex flex-wrap ga-3 align-center mb-2" @submit.prevent="submit">
      <v-text-field v-model="form.num" label="Week #" :placeholder="String(nextNum)" density="compact" hide-details style="max-width: 100px" />
      <v-text-field v-model="form.startDate" label="Start Date" type="date" density="compact" hide-details style="max-width: 170px" />
      <v-text-field v-model="form.threadId" label="BGG thread number" density="compact" hide-details style="max-width: 170px" />
      <PlayerPicker v-model="form.player" label="Wolf" style="max-width: 220px; min-width: 180px" />
      <v-btn type="submit" size="small" variant="outlined" :loading="add.isLoading.value">Add</v-btn>
    </form>
    <v-alert v-if="problem || add.error.value" type="error" density="compact" class="mb-2" style="max-width: 640px">
      {{ problem ?? add.error.value?.message }}
    </v-alert>
    <div class="mb-6" />
  </template>

  <h1 class="mb-3">Wolf of the Week</h1>
  <LoadState :ready="!!weeks.data.value" :error="weeks.error.value" />
  <ClassicTable v-if="weeks.data.value" id="lists.wotw" title="Wolf of the Week" :columns="columns" :rows="weeks.data.value">
    <template #item.num="{ item }"><a :href="threadUrl(item.threadId)">{{ item.num }}</a></template>
    <template #item.startDate="{ item }"><a :href="threadUrl(item.threadId)">{{ day(item.startDate) }}</a></template>
    <template #item.player="{ item }"><router-link :to="playerUrl(item.player.name)">{{ item.player.name }}</router-link></template>
  </ClassicTable>
</template>
