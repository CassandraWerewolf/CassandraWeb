<!-- Mockup only: says what an action link or edit button would do, and that the
     mockup changes nothing. -->
<script setup lang="ts">
import { useMockActionStore } from '@/stores/mockAction'

const mock = useMockActionStore()
</script>

<template>
  <v-dialog v-model="mock.open" max-width="420">
    <v-card title="Not in the mockup" border>
      <v-card-text>
        On the real site this would <b>{{ mock.what }}</b>. The mockup doesn't change anything.
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn color="primary" @click="mock.open = false">OK</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
