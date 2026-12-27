<!-- Physics setup, Orders tab (the game's editors): every move and item order players gave,
     newest first, with what came of it (GET /api/games/:id/physics/orders: the waiting ones
     and the last 200 of each kind). Read only; "Process now" stays on the Settings tab. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { physicsOrdersQuery } from 'cassy-shared/queries'
import { computed } from 'vue'
import LoadState from '@/components/LoadState.vue'
import { chatTime } from '@/lib/chat'
import { ITEM_OUTCOME_TEXT, MOVE_OUTCOME_TEXT, ORDER_STATUS_TEXT, itemOrderText } from '@/lib/physics'

const props = defineProps<{ game: number }>()
const q = useQuery(() => physicsOrdersQuery(props.game))
const orders = computed(() => q.data.value)
/** A time in BGG time, or a dash. */
const when = (t: string | null) => (t ? chatTime(t) : '—')
</script>

<template>
  <LoadState v-if="!orders" :ready="false" :error="q.error.value" />
  <template v-else>
    <p class="note mb-2">Newest first, in BGG time: every waiting order, and the last 200 of each kind carried out or canceled.</p>

    <p class="mb-1"><b>Move orders</b></p>
    <p v-if="!orders.moves.length" class="note mb-3">None yet.</p>
    <table v-else class="phys mb-3">
      <thead>
        <tr>
          <th>Time</th>
          <th>Player</th>
          <th>Sent by</th>
          <th>Order</th>
          <th>Status</th>
          <th>Outcome</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="o in orders.moves" :key="o.id" :class="{ waiting: o.status === 'active' }">
          <td class="nowrap">{{ when(o.time) }}</td>
          <td>{{ o.seatName ?? '—' }}</td>
          <td>{{ o.sentBy ?? '—' }}</td>
          <td>Move through {{ o.exitName ?? 'a deleted exit' }}</td>
          <td>{{ ORDER_STATUS_TEXT[o.status] }}</td>
          <td>{{ o.outcome ? MOVE_OUTCOME_TEXT[o.outcome] : '' }}</td>
        </tr>
      </tbody>
    </table>

    <p class="mb-1"><b>Item orders</b></p>
    <p v-if="!orders.items.length" class="note">None yet.</p>
    <table v-else class="phys">
      <thead>
        <tr>
          <th>Time</th>
          <th>Player</th>
          <th>Sent by</th>
          <th>Order</th>
          <th>Status</th>
          <th>Outcome</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="o in orders.items" :key="o.id" :class="{ waiting: o.status === 'active' }">
          <td class="nowrap">{{ when(o.time) }}</td>
          <td>{{ o.seatName ?? '—' }}</td>
          <td>{{ o.sentBy ?? '—' }}</td>
          <td>{{ itemOrderText(o.kind, o.itemName ?? 'a deleted item', o.targetName) }}</td>
          <td>{{ ORDER_STATUS_TEXT[o.status] }}</td>
          <td>{{ o.outcome ? ITEM_OUTCOME_TEXT[o.outcome] : '' }}</td>
        </tr>
      </tbody>
    </table>
  </template>
</template>

<style scoped>
.nowrap {
  white-space: nowrap;
}
.waiting {
  font-weight: bold;
}
</style>
