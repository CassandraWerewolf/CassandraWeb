<!-- The Game Order Log in a dialog, opened from the game page's Moderator Controls and
     from the chat page's. Its height is fixed (Todd, 2026-12-25), so it stays where it
     is and the Day buttons don't move as you step through days with more or fewer
     orders; a long day scrolls inside it. -->
<script setup lang="ts">
import OrderLog from '@/components/moderate/OrderLog.vue'

defineProps<{
  /** The game's id. */
  gameId: number
  /** The game's day now: the log opens on it. */
  today: number
}>()
const open = defineModel<boolean>({ required: true })
</script>

<template>
  <v-dialog v-model="open" max-width="900" scrollable>
    <v-card title="Game Order Log" height="80vh">
      <v-card-text class="pt-0"><OrderLog :game-id="gameId" :today="today" /></v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
