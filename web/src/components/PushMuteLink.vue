<!-- "Mute notifications from this game" (step 7.5 part C), on the game page and in its
     chat: nothing from the game (or its sub-threads) on any of your devices. Shown only to
     someone with a device that gets notifications, or who muted the game already. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { setPushMute } from 'cassy-shared/client'
import { keys, pushDevicesQuery, pushSettingsQuery } from 'cassy-shared/queries'
import { computed } from 'vue'
import { useSaveAction } from '@/composables/useSaveAction'
import { useUserStore } from '@/stores/user'

const props = defineProps<{
  /** The game's id. */
  gameId: number
  /** Text before the link (" · " in a line of links). */
  prefix?: string
}>()
const user = useUserStore()
const devicesQ = useQuery(() => ({ ...pushDevicesQuery, enabled: user.loggedIn }))
const settingsQ = useQuery(() => ({ ...pushSettingsQuery, enabled: user.loggedIn }))
const saver = useSaveAction(() => [keys.push('settings')])

const muted = computed(() => (settingsQ.data.value?.mutedGames ?? []).some((g) => g.id === props.gameId))
const shown = computed(() => user.loggedIn && ((devicesQ.data.value?.length ?? 0) > 0 || muted.value))
const toggle = () =>
  saver.run(() => setPushMute(props.gameId, !muted.value), muted.value ? 'Notifications from this game are on again.' : 'Muted: no notifications from this game on any device.')
</script>

<template>
  <span v-if="shown">{{ prefix }}<a href="#" @click.prevent="toggle">{{ muted ? 'Unmute notifications from this game' : 'Mute notifications from this game' }}</a></span>
  <v-snackbar :model-value="saver.notice.value !== null" :color="saver.notice.value?.error ? 'error' : undefined" timeout="4000" @update:model-value="(v: boolean) => !v && (saver.notice.value = null)">
    {{ saver.notice.value?.text }}
  </v-snackbar>
</template>
