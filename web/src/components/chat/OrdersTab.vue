<!-- The chat page's Game Orders tab (the old chat page's tab of the same name; GET and POST
     /api/games/:id/orders, step 4.5d): one line per action with its target (and note
     where the setup allows one), today's orders with Cancel for your seat's, the rooms an
     order is also posted to, and locking your orders for today. The server checks every
     rule again and its refusal shows here word for word. Physics orders follow below
     (PhysicsOrders.vue), for a seat that stands somewhere or holds an item. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { Order, OrderRequest } from 'cassy-shared/api'
import { ApiError, orderSetLock, orderSubmit } from 'cassy-shared/client'
import { orderFormQuery } from 'cassy-shared/queries'
import { computed, reactive, ref, watch } from 'vue'
import { chatTime } from '@/lib/chat'
import PhysicsOrders from './PhysicsOrders.vue'

const props = defineProps<{ gameId: number }>()
const form = useQuery(() => orderFormQuery(props.gameId))
const view = computed(() => form.data.value?.view)

/** Each action's choice: a target id, 'daykill' for today's day kill victim, or none; and its note. */
const choice = reactive<Record<string, { target: number | 'daykill' | null; note: string }>>({})
/** The rooms ticked for the order's line. */
const rooms = ref<number[]>([])
watch(
  () => form.data.value,
  (f) => {
    if (!f) return
    for (const a of f.view.actions) choice[a] ??= { target: null, note: '' }
    rooms.value = f.rooms.filter((r) => r.defaultOn).map((r) => r.roomId)
  },
  { immediate: true },
)
const targetItems = computed(() =>
  (form.data.value?.targets ?? []).map((t) => ({ title: t.daykill ? t.name : `${t.name}${t.status === 'Dead' ? ' (dead)' : ''}`, value: t.daykill ? ('daykill' as const) : t.targetId })),
)
const needsTarget = computed(() => view.value?.targetType !== 'none')
const canOrder = computed(() => !!view.value && view.value.alive && !view.value.locked)

const busy = ref(false)
const message = ref<{ ok: boolean; text: string } | null>(null)
async function run(call: () => Promise<unknown>, done: string) {
  busy.value = true
  message.value = null
  try {
    await call()
    message.value = { ok: true, text: done }
    await form.refetch()
  } catch (e) {
    message.value = { ok: false, text: e instanceof ApiError ? e.message : 'Something went wrong; try again.' }
  } finally {
    busy.value = false
  }
}

function give(action: string) {
  const c = choice[action]!
  const body: OrderRequest = { action, rooms: rooms.value }
  if (c.target === 'daykill') body.daykillVictim = true
  else if (c.target !== null) body.target = c.target
  if (view.value?.noteAllowed && c.note.trim()) body.note = c.note
  void run(() => orderSubmit(props.gameId, body), `Your ${action} order is in.`)
}
function cancel(o: Order) {
  void run(() => orderSubmit(props.gameId, { action: o.action, cancel: true, rooms: rooms.value }), `Your ${o.action} order is canceled.`)
}
function setLock(locked: boolean) {
  void run(() => orderSetLock(props.gameId, locked), locked ? 'Your orders are locked for today.' : 'Your orders are unlocked.')
}
</script>

<template>
  <p v-if="form.error.value" class="note">{{ form.error.value.message }}</p>
  <p v-else-if="!view" class="note">Loading…</p>
  <template v-else>
    <p class="mb-1">
      <b>{{ view.phase === 'day' ? 'Day' : 'Night' }} {{ view.day }}</b>
      <span v-if="view.groupName" class="note"> · group {{ view.groupName }}</span>
    </p>
    <p v-if="!view.actions.length" class="note">You have no actions to order.</p>
    <p v-else-if="!view.alive" class="note">Your seat is dead, so you can't give orders.</p>
    <p v-else-if="view.locked" class="note">Your orders are locked for today.</p>

    <div v-for="a in view.actions" :key="a" class="action">
      <b>{{ a }}:</b>
      <select v-if="needsTarget" v-model="choice[a]!.target" class="picker" :disabled="!canOrder" :aria-label="`Target for ${a}`">
        <option :value="null">Choose a target</option>
        <option v-for="t in targetItems" :key="String(t.value)" :value="t.value">{{ t.title }}</option>
      </select>
      <input v-if="view.noteAllowed" v-model="choice[a]!.note" class="note-box" maxlength="2000" placeholder="Note" :disabled="!canOrder" :aria-label="`Note for ${a}`" />
      <v-btn variant="flat" color="primary" size="x-small" :disabled="!canOrder || busy || (needsTarget && choice[a]!.target === null)" @click="give(a)">Submit</v-btn>
    </div>

    <template v-if="form.data.value!.rooms.length && canOrder">
      <p class="mt-2 mb-0 note">Also post the order in:</p>
      <label v-for="r in form.data.value!.rooms" :key="r.roomId" class="room"><input v-model="rooms" type="checkbox" :value="r.roomId" /> {{ r.name }}</label>
    </template>

    <p class="mt-3 mb-1"><b>Today's orders:</b></p>
    <p v-if="!form.data.value!.today.length" class="note">None yet.</p>
    <p v-for="o in form.data.value!.today" :key="o.id" class="mb-1">
      {{ o.action }} → {{ o.target ?? 'nobody' }}
      <span class="note">({{ o.player }}, {{ chatTime(o.at) }})</span>
      <a v-if="o.mine && canOrder" href="#" class="ml-1" @click.prevent="cancel(o)">Cancel</a>
    </p>

    <p v-if="view.alive && view.actions.length" class="mt-2">
      <a href="#" @click.prevent="setLock(!view.locked)">{{ view.locked ? 'Unlock my orders' : 'Lock my orders for today' }}</a>
    </p>
    <p v-if="message" :class="message.ok ? 'ok' : 'err'">{{ message.text }}</p>
  </template>
  <PhysicsOrders :game-id="gameId" />
</template>

<style scoped>
.action {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-bottom: 5px;
}
.picker,
.note-box {
  border: 1px solid #888;
  background: #fff;
  padding: 1px 4px;
  font: inherit;
  max-width: 100%;
}
.note-box {
  width: 120px;
}
.room {
  display: block;
}
.note {
  color: #666;
  font-size: 0.92em;
}
.ok {
  color: #1b5e20;
}
.err {
  color: #b00020;
}
</style>
