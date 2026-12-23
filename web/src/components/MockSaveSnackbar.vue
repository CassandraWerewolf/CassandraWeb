<!-- Mockup only: after an editor's Save, the request the real site would send. -->
<script setup lang="ts">
import { computed } from 'vue'
import { useMockSaveStore } from '@/stores/mockSave'

const store = useMockSaveStore()
const body = computed(() => (store.request?.body === undefined ? '' : JSON.stringify(store.request.body)))
</script>

<template>
  <v-snackbar v-model="store.open" :timeout="6000" location="bottom right" max-width="560">
    <div><b>Saved on this page only</b> (mockup: nothing was sent). The real site would send:</div>
    <code class="request">{{ store.request?.method }} {{ store.request?.path }}</code>
    <code v-if="body" class="request body">{{ body }}</code>
    <template #actions>
      <v-btn color="primary" @click="store.open = false">OK</v-btn>
    </template>
  </v-snackbar>
</template>

<style scoped>
.request {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  word-break: break-all;
}
.body {
  max-height: 6em;
  overflow: auto;
  opacity: 0.85;
}
</style>
