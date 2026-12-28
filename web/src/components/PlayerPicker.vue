<!-- Choose a player by name: a box that asks the server (GET /api/search/players) once
     typing pauses, and lists up to 20 names that start with what's typed (blocked
     players never). Gives the chosen player ({id, name}) or null. Used by the Wolf of
     the Week form; the moderator tools (7.4) will reuse it. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { Person } from 'cassy-shared/api'
import { playerSearchQuery } from 'cassy-shared/queries'
import { computed, ref, watch } from 'vue'

const model = defineModel<Person | null>({ default: null })
defineProps<{ label?: string }>()

/** How long typing must pause before the server is asked. */
const TYPING_PAUSE_MS = 300

const typed = ref('')
const settled = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
watch(typed, (text) => {
  clearTimeout(timer)
  timer = setTimeout(() => (settled.value = text ?? ''), TYPING_PAUSE_MS)
})

const found = useQuery(() => playerSearchQuery(settled.value))
/** The names to choose from: the search's, and the chosen one so it stays shown. */
const items = computed<Person[]>(() => {
  const list = found.data.value ?? []
  return model.value && !list.some((p) => p.id === model.value!.id) ? [model.value, ...list] : list
})
</script>

<template>
  <v-autocomplete
    v-model="model"
    v-model:search="typed"
    :items="items"
    item-title="name"
    return-object
    :label="label ?? 'Player'"
    :loading="found.isLoading.value"
    no-filter
    clearable
    density="compact"
    hide-details
    hide-no-data
  />
</template>
