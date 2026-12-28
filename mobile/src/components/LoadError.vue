<!-- A list screen's first load failed (the server refused or broke, not the
     connection: the offline notice covers that): what went wrong, and Try again.
     Once a list has loaded, a failed refresh keeps showing what was there. -->
<script setup lang="ts">
import { mdiCloudAlertOutline } from '@mdi/js'
import { ref } from 'vue'

const props = defineProps<{
  /** The server's message, or the client's. */
  message: string
  /** Loads again; the button spins until it's done. */
  retry: () => Promise<unknown>
}>()

const busy = ref(false)

async function again() {
  busy.value = true
  try {
    await props.retry()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <v-empty-state :icon="mdiCloudAlertOutline" title="Cassandra couldn't load this" :text="message" class="load-error" role="alert">
    <template #actions>
      <v-btn color="primary" variant="tonal" rounded="xl" :loading="busy" @click="again">Try again</v-btn>
    </template>
  </v-empty-state>
</template>
