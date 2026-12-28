<!-- The fields of a location (Physics setup, Locations tab), for adding and changing one. -->
<script setup lang="ts">
import type { Setup } from '@/lib/physics'

/** The location editor's form; room "new" makes a room named after the place. */
export interface LocForm {
  name: string
  description: string
  comment: string
  room: number | 'new' | null
  subgame: number | null
}

const form = defineModel<LocForm>({ required: true })
const props = defineProps<{ setup: Setup; editing?: boolean }>()
const rooms = () => [
  { value: null, title: 'None' },
  { value: 'new', title: '(Make a new room named after the place)' },
  ...props.setup.rooms.map((r) => ({ value: r.id, title: r.name ?? 'Unnamed room' })),
]
const subgames = () => [{ value: null, title: 'None' }, ...props.setup.subthreads.map((t) => ({ value: t.id, title: t.title ?? `Sub-thread ${t.id}` }))]
</script>

<template>
  <v-text-field v-model="form.name" label="Name" maxlength="60" />
  <v-textarea v-model="form.description" label="Description (what players see; HTML allowed)" rows="3" auto-grow />
  <v-select v-model="form.room" :items="rooms()" label="Chat room for players standing here" />
  <p v-if="editing" class="text-caption mb-2">Changing the room moves the players standing here to the new room.</p>
  <v-select v-model="form.subgame" :items="subgames()" label="Sub-thread players here join" />
  <v-textarea v-model="form.comment" label="Moderator's note (players never see it)" rows="2" auto-grow />
</template>
