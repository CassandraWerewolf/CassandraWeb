<!-- The fields an item and an item template share (Physics setup, Items and Templates
     tabs): name, description, visibility, mobility, and the chat room its holder joins
     with the name and color they show there. -->
<script setup lang="ts">
import { MOBILITY_TEXT, VISIBILITY_TEXT, choices, type Item, type Setup } from '@/lib/physics'

/** The shared part of the item and template editors' forms. */
export interface ItemFieldsForm {
  name: string
  description: string
  visibility: Item['visibility']
  mobility: Item['mobility']
  room: number | null
  roomAlias: string
  roomColor: string | null
}

const form = defineModel<ItemFieldsForm>({ required: true })
const props = defineProps<{ setup: Setup }>()
const rooms = () => [{ value: null, title: 'None' }, ...props.setup.rooms.map((r) => ({ value: r.id, title: r.name ?? 'Unnamed room' }))]
</script>

<template>
  <v-text-field v-model="form.name" label="Name" maxlength="100" />
  <v-textarea v-model="form.description" label="Description (what its holder sees; HTML allowed)" rows="2" auto-grow />
  <div class="d-flex ga-2">
    <v-select v-model="form.visibility" :items="choices(VISIBILITY_TEXT)" label="Visibility" />
    <v-select v-model="form.mobility" :items="choices(MOBILITY_TEXT)" label="Mobility" />
  </div>
  <p class="text-caption mb-2">Obvious and concealed items are seen where they lie and can be picked up; hidden and invisible ones are never seen.</p>
  <v-select v-model="form.room" :items="rooms()" label="Chat room its holder joins" />
  <div v-if="form.room !== null" class="d-flex ga-2 align-start">
    <v-text-field v-model="form.roomAlias" label="Name there (blank: their own)" maxlength="50" class="flex-grow-1" />
    <v-menu :close-on-content-click="false" location="bottom end">
      <template #activator="{ props: picker }">
        <v-btn v-bind="picker" variant="outlined" height="40" :aria-label="`Color there: ${form.roomColor ?? 'their own'}`">
          <span class="swatch" :style="{ background: form.roomColor ?? 'transparent' }" />{{ form.roomColor ? 'Color' : 'Own color' }}
        </v-btn>
      </template>
      <v-card>
        <v-color-picker :model-value="form.roomColor ?? '#000000'" mode="hex" :modes="['hex']" show-swatches @update:model-value="(c: string) => (form.roomColor = c.slice(0, 7))" />
        <v-card-actions><v-btn size="small" @click="form.roomColor = null">Use their own color</v-btn></v-card-actions>
      </v-card>
    </v-menu>
  </div>
</template>
