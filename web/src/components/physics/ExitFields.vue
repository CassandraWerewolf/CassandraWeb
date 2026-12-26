<!-- The fields of an exit (Physics setup, Exits tab), for adding and changing one. -->
<script setup lang="ts">
import { mdiClose } from '@mdi/js'
import type { Setup } from '@/lib/physics'

/** The exit editor's form; a way with an empty end isn't sent. */
export interface ExitForm {
  name: string
  travelText: string
  comment: string
  key: number | null
  links: { from: number | null; to: number | null }[]
}

const form = defineModel<ExitForm>({ required: true })
const props = defineProps<{ setup: Setup }>()
const places = () => props.setup.locations.map((l) => ({ value: l.id, title: l.name }))
const keys = () => [{ value: null, title: 'None: anyone may pass' }, ...props.setup.templates.map((t) => ({ value: t.id, title: t.name }))]
</script>

<template>
  <v-text-field v-model="form.name" label="Name (what players choose, e.g. North door)" maxlength="100" />
  <div class="text-caption mb-1">Ways through it (at most one from each place)</div>
  <div v-for="(k, n) in form.links" :key="n" class="d-flex ga-2 align-center">
    <v-select v-model="k.from" :items="places()" label="From" />
    <v-select v-model="k.to" :items="places()" label="To" />
    <v-btn :icon="mdiClose" size="x-small" variant="text" aria-label="Remove this way" @click="form.links.splice(n, 1)" />
  </div>
  <v-btn size="small" variant="text" class="mb-2" @click="form.links.push({ from: null, to: null })">Add a way</v-btn>
  <v-select v-model="form.key" :items="keys()" label="Key: an item a player must hold to pass" />
  <v-textarea v-model="form.travelText" label="Travel text (shown when passing; HTML allowed)" rows="2" auto-grow />
  <v-textarea v-model="form.comment" label="Moderator's note (players never see it)" rows="2" auto-grow />
</template>
