<!-- A room's or member's lock, as three small buttons: Off (unlocked), On (green: a reset
     or the dawn chat reset lifts it) and Secure (red: only a moderator lifts it). Each
     click sends the value chosen, never a toggle, so two moderators or a double click
     can't undo each other. -->
<script setup lang="ts">
import { mdiLock, mdiLockOpenVariantOutline } from '@mdi/js'
import type { ChatLock } from 'cassy-shared/api'

defineProps<{
  modelValue: ChatLock
  /** "the Wolves room", "Wolf 1": for the buttons' labels. */
  what: string
}>()
const emit = defineEmits<{ 'update:modelValue': [lock: ChatLock] }>()

const CHOICES: { lock: ChatLock; icon: string; color: string; title: string }[] = [
  { lock: 'Off', icon: mdiLockOpenVariantOutline, color: '#555', title: 'Unlocked' },
  { lock: 'On', icon: mdiLock, color: '#1b7a3a', title: 'Locked (a reset or the dawn chat reset unlocks)' },
  { lock: 'Secure', icon: mdiLock, color: '#b00020', title: 'Locked for good (only a moderator unlocks)' },
]
</script>

<template>
  <span class="locks" role="radiogroup" :aria-label="`Lock for ${what}`">
    <button
      v-for="c in CHOICES"
      :key="c.lock"
      type="button"
      role="radio"
      :aria-checked="modelValue === c.lock"
      :class="{ on: modelValue === c.lock }"
      :title="c.title"
      :aria-label="`${c.title}: ${what}`"
      @click="modelValue !== c.lock && emit('update:modelValue', c.lock)"
    >
      <v-icon :icon="c.icon" :color="c.color" size="15" />
    </button>
  </span>
</template>

<style scoped>
.locks {
  display: inline-flex;
  border: 1px solid #aaa;
  background: #fff;
}
button {
  padding: 1px 3px;
  line-height: 1;
  opacity: 0.35;
  cursor: pointer;
}
button + button {
  border-left: 1px solid #ddd;
}
button.on {
  opacity: 1;
  background: #e3e9ff;
}
</style>
