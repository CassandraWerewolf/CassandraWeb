<!-- A cell of the players table's Notes column: your note's first line (cut off with
     "…"), or a faint "add" link. Click it to open a pop-up (v-menu) with a text box
     (v-textarea) that saves as you type. The preview span is hand-typed, styled as a
     classic link; the pop-up, text box and Done button are Vuetify. Notes show as plain
     text only, never as HTML. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { NOTE_MAX, useNotesStore } from '@/stores/notes'

const props = defineProps<{ thread: string; seat: string }>()
const notes = useNotesStore()
const open = ref(false)

const text = computed({
  get: () => notes.get(props.thread, props.seat),
  set: (value: string) => notes.set(props.thread, props.seat, value),
})
const firstLine = computed(() => text.value.split('\n')[0] ?? '')
</script>

<template>
  <v-menu v-model="open" :close-on-content-click="false" location="bottom start">
    <template #activator="{ props: menu }">
      <a
        v-bind="menu"
        href="#"
        class="note"
        :class="{ empty: !text }"
        :title="text || `Add a note on ${seat}`"
        @click.prevent
      >{{ text ? firstLine + (text.includes('\n') ? ' …' : '') : 'add' }}</a>
    </template>
    <v-card width="340">
      <v-card-title class="note-title">Your notes on {{ seat }}</v-card-title>
      <v-card-subtitle class="note-subtitle">Only you can see these.</v-card-subtitle>
      <v-card-text class="pb-0">
        <v-textarea v-model="text" :maxlength="NOTE_MAX" counter auto-grow rows="3" max-rows="12" autofocus variant="outlined" density="compact" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Done</v-btn>
      </v-card-actions>
    </v-card>
  </v-menu>
</template>

<style scoped>
/* One line, cut off with "…", so the row stays 22 px tall. */
.note {
  display: inline-block;
  max-width: 16em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}
/* The classic page's small type, not Vuetify's large card title. */
.note-title {
  font-size: 13px;
  font-weight: bold;
  line-height: 1.4;
  padding-bottom: 0;
}
.note-subtitle {
  font-size: 12px;
}
.note.empty {
  opacity: 0.45;
}
.note.empty:hover,
.note.empty:focus-visible {
  opacity: 1;
}
</style>
