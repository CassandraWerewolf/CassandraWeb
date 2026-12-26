<!-- A game's order log for its editors (the old game_order_log, which sat beside the
     order form in the game chat): every order given on a day, newest first, with who
     gave it, their role type and group, the action, its target and note, and when.
     Canceled orders show struck through. One component on GET /api/games/:id/orders/log,
     shown from the game page's moderator panel (step 7.4) and on the chat page (7.5). -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { OrderLogEntry } from 'cassy-shared/api'
import { orderLogQuery } from 'cassy-shared/queries'
import { computed, ref, watch } from 'vue'
import LoadState from '@/components/LoadState.vue'
import { postedText } from '@/lib/gamePage'

const props = defineProps<{
  gameId: number
  /** The game's current day, which the log opens on. */
  today: number
}>()

const day = ref(props.today)
watch(
  () => props.today,
  (d) => (day.value = d),
)
const log = useQuery(() => orderLogQuery({ gameId: props.gameId, day: day.value }))
const rows = computed<OrderLogEntry[]>(() => log.data.value ?? [])

/** The target column: a name, "Day kill victim", or nothing. */
const target = (o: OrderLogEntry) => (o.daykill ? 'Day kill victim' : (o.target ?? ''))
</script>

<template>
  <div class="d-flex align-center ga-2 mb-2 pt-2 day-pick">
    <v-number-input v-model="day" label="Day" :min="0" :max="999" control-variant="split" density="compact" variant="outlined" hide-details max-width="150" />
    <span class="text-caption">{{ rows.length }} order{{ rows.length === 1 ? '' : 's' }}</span>
  </div>
  <LoadState :ready="!!log.data.value" :error="log.error.value" />
  <v-table v-if="log.data.value" density="compact" class="order-log">
    <thead>
      <tr><th>Player</th><th>Role</th><th>Group</th><th>Action</th><th>Target</th><th>Note</th><th>Time</th></tr>
    </thead>
    <tbody>
      <tr v-for="o in rows" :key="o.id" :class="{ canceled: o.canceled }">
        <td>{{ o.player }}</td>
        <td>{{ o.roleType }}</td>
        <td>{{ o.groupName }}</td>
        <td>{{ o.action }}<template v-if="o.canceled"> (canceled)</template></td>
        <td>{{ target(o) }}</td>
        <!-- Cleaned on the server (safeHtml). -->
        <td v-html="o.note" />
        <td class="text-no-wrap">{{ postedText(o.at) }}</td>
      </tr>
      <tr v-if="!rows.length">
        <td colspan="7" class="text-medium-emphasis">No orders on day {{ day }}.</td>
      </tr>
    </tbody>
  </v-table>
</template>

<style scoped>
/* The Day picker stays at the top while a long day scrolls under it. */
.day-pick {
  position: sticky;
  top: 0;
  z-index: 2;
  background: #fff;
}
.canceled td {
  text-decoration: line-through;
  color: #777;
}
</style>
