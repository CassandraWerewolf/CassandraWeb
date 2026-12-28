<!-- A cell of the players table's Notes column: your note's first line (cut off with
     "…"), or a faint "add" link. Click it to open a pop-up (v-menu) with a text box
     (v-textarea); the note is saved when the pop-up closes. The preview span is hand-typed, styled as a
     classic link; the pop-up, text box and Done button are Vuetify. Notes show as plain
     text only, never as HTML. Once the game is Finished the note is read-only (readonly):
     no "add" link, and the pop-up shows the text without editing. -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NOTE_MAX_CHARS } from 'cassy-shared/api'

const props = defineProps<{
  /** Whose seat the note is on (the pop-up's title). */
  seat: string
  /** Your note as saved ('' for none). */
  note: string
  readonly?: boolean
}>()
/** The note changed: sent when the pop-up closes, not on every key. */
const emit = defineEmits<{ save: [text: string] }>()
const open = ref(false)
const text = ref(props.note)

// A fresh copy each time it opens (the saved note may have changed in another tab).
watch(open, (now) => {
  if (now) text.value = props.note
  else if (!props.readonly && text.value.trim() !== props.note.trim()) emit('save', text.value)
})
const firstLine = computed(() => props.note.split('\n')[0] ?? '')
</script>

<template>
  <v-menu v-model="open" :close-on-content-click="false" location="bottom start">
    <template #activator="{ props: menu }">
      <a
        v-if="note || !readonly"
        v-bind="menu"
        href="#"
        class="note"
        :class="{ empty: !note }"
        :title="note || `Add a note on ${seat}`"
        @click.prevent
      >{{ note ? firstLine + (note.includes('\n') ? ' …' : '') : 'add' }}</a>
    </template>
    <v-card width="340">
      <v-card-title class="note-title">Your notes on {{ seat }}</v-card-title>
      <v-card-subtitle class="note-subtitle">Only you can see these.{{ readonly ? ' The game is over, so they can\'t be changed.' : '' }}</v-card-subtitle>
      <v-card-text class="pb-0">
        <v-textarea v-model="text" :readonly="readonly" :autofocus="!readonly" :maxlength="NOTE_MAX_CHARS" counter auto-grow rows="3" max-rows="12" variant="outlined" density="compact" />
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
  white-space: normal; /* Vuetify cuts subtitles to one line; the finished-game wording needs two. */
}
.note.empty {
  opacity: 0.45;
}
.note.empty:hover,
.note.empty:focus-visible {
  opacity: 1;
}
</style>
