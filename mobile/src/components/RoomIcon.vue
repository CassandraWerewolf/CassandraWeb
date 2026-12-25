<!-- Round icon describing a chat room at a glance. -->
<script setup lang="ts">
import { mdiAccount, mdiAccountGroup, mdiDramaMasks, mdiLockOutline } from '@mdi/js'
import { computed } from 'vue'
import type { ChatRoom } from 'cassy-shared/api'

const props = withDefaults(defineProps<{ room: ChatRoom; size?: number; unread?: boolean }>(), {
  size: 44,
  unread: false,
})

const icon = computed(() => {
  const r = props.room
  if (r.cannotPostReason !== null) return mdiLockOutline
  if (r.masked) return mdiDramaMasks
  // A "Mod chat - <player>" room is you and the moderators.
  return /^mod chat\b/i.test(r.roomName) ? mdiAccount : mdiAccountGroup
})
</script>

<template>
  <div class="room-icon" :class="{ unread }" :style="{ width: `${size}px`, height: `${size}px` }">
    <v-icon :icon="icon" :size="size * 0.5" />
  </div>
</template>

<style scoped>
.room-icon {
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.75);
}
.room-icon.unread {
  background: rgba(var(--v-theme-primary), 0.18);
  color: rgb(var(--v-theme-primary));
  box-shadow: 0 0 0 1.5px rgba(var(--v-theme-primary), 0.5);
}
</style>
