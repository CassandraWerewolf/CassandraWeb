<!-- The small pencil beside a game-page field an editor may change (the old page made
     the field itself clickable, with a "Click to change…" hint). Mockup: it shows what
     it would edit. -->
<script setup lang="ts">
import { mdiPencil } from '@mdi/js'
import { useMockActionStore } from '@/stores/mockAction'

const props = defineProps<{ what: string }>()
const mock = useMockActionStore()
</script>

<template>
  <v-btn
    :icon="mdiPencil"
    size="x-small"
    density="compact"
    variant="text"
    :title="`Change ${props.what}`"
    :aria-label="`Change ${props.what}`"
    @click="mock.show(`open the form to change ${props.what}`)"
  />
</template>
