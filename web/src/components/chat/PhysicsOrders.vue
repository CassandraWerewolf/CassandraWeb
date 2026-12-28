<!-- The players' physics orders, under the game orders in the chat page's Game Orders tab
     (the old chat page's phys_order_input; GET /api/games/:id/physics/me and the order
     endpoints beside it). Shown only when your seat stands somewhere or holds an item:
     where you are, moves left, when orders are carried out; a move through an exit; picking
     up items lying here; and keeping, passing or dropping the items you hold. Each order
     replaces your earlier order for the same exit or item. The server checks every rule
     again and its refusal shows here word for word. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { ItemOrdersInput, ItemOrdersResult, MoveOrderResult, PhysicsMe } from 'cassy-shared/api'
import { ApiError, physicsItemCancel, physicsItemOrders, physicsMove, physicsMoveCancel } from 'cassy-shared/client'
import { physicsMeQuery } from 'cassy-shared/queries'
import { computed, reactive, ref, watch } from 'vue'
import { chatTime } from '@/lib/chat'
import { FREQUENCY_TEXT, ITEM_OUTCOME_TEXT, MOVE_OUTCOME_TEXT } from '@/lib/physics'

const props = defineProps<{ gameId: number }>()
const q = useQuery(() => physicsMeQuery(props.gameId))
const me = computed(() => q.data.value)
/** Physics shows only for a seat that stands somewhere or holds something (a game without physics shows nothing). */
const shown = computed(() => !!me.value && (me.value.location !== null || me.value.myItems.length > 0))

type Held = PhysicsMe['myItems'][number]
type Choice = { kind: 'keep' | 'pass' | 'drop'; target: number | null }

/** The exit picked for a move; starts at the active move order's exit. */
const exit = ref<number | null>(null)
/** Each held item's choice; starts at its active order (keep when none). */
const choice = reactive<Record<number, Choice>>({})
watch(
  me,
  (m) => {
    if (!m) return
    exit.value = m.moveOrder?.exit ?? null
    for (const i of m.myItems) {
      const o = heldOrder(i.id)
      choice[i.id] = o ? { kind: o.kind as 'pass' | 'drop', target: o.target } : { kind: 'keep', target: null }
    }
  },
  { immediate: true },
)

/** The active pass or drop order for an item you hold. */
function heldOrder(item: number) {
  return me.value?.itemOrders.find((o) => o.item === item && o.kind !== 'pickup')
}
/** The active pick-up order for an item lying here. */
function pickupOrder(item: number) {
  return me.value?.itemOrders.find((o) => o.item === item && o.kind === 'pickup')
}
/** Whom an item can be passed to: anyone living for a non-physical item, else only those here. */
function passTargets(i: Held) {
  const seats = me.value?.seats ?? []
  return i.mobility === 'nonphys' ? seats : seats.filter((s) => s.here)
}

/** "Moves left: 2 of 3", or the moves used when there's no limit. */
const movesText = computed(() => {
  const m = me.value
  if (!m) return ''
  return m.moveLimit === null ? `Moves used: ${m.movesUsed} (no limit)` : `Moves left: ${Math.max(m.moveLimit - m.movesUsed, 0)} of ${m.moveLimit}`
})
/** When each kind of order is carried out, in words. */
const scheduleText = computed(() =>
  (['movement', 'item'] as const).map((type) => {
    const s = me.value?.schedule.find((x) => x.type === type)
    const what = type === 'movement' ? 'Move orders' : 'Item orders'
    if (!s) return `${what}: when the moderator carries them out`
    const next = s.next ? ` (next ${chatTime(s.next)} BGG time)` : ''
    return `${what}: ${FREQUENCY_TEXT[s.frequency].toLowerCase()}${next}`
  }),
)

/** The held items whose choice differs from their active order: what Submit sends. */
const changes = computed<ItemOrdersInput['orders']>(() =>
  (me.value?.myItems ?? []).flatMap((i): ItemOrdersInput['orders'] => {
    const c = choice[i.id]
    if (!c || i.mobility === 'fixed') return []
    const o = heldOrder(i.id)
    if (c.kind === 'keep') return o ? [{ item: i.id, kind: 'keep' }] : []
    if (c.kind === 'pass' && c.target === null) return []
    if (o && o.kind === c.kind && (c.kind === 'drop' || o.target === c.target)) return []
    return [c.kind === 'pass' ? { item: i.id, kind: 'pass', target: c.target! } : { item: i.id, kind: 'drop' }]
  }),
)

const busy = ref(false)
const message = ref<{ ok: boolean; text: string } | null>(null)
/** Runs an order, then shows its result and reloads the form. */
async function run(call: () => Promise<string>) {
  busy.value = true
  message.value = null
  try {
    message.value = { ok: true, text: await call() }
  } catch (e) {
    message.value = { ok: false, text: e instanceof ApiError ? e.message : 'Something went wrong; try again.' }
  } finally {
    busy.value = false
    await q.refetch()
  }
}
/** A move's result: carried out at once (the game processes moves immediately), or waiting. */
function moveDone(r: MoveOrderResult, waiting: string): string {
  if (!r.processed) return waiting
  if (r.outcome === 'done') return 'You moved.'
  return r.message ?? MOVE_OUTCOME_TEXT[r.outcome ?? 'no_exit']
}
/** Item orders' results: Cassandra's words for any that couldn't be carried out now. */
function itemsDone(r: ItemOrdersResult, waiting: string): string {
  const refused = r.results.filter((x) => x.outcome && x.outcome !== 'done').map((x) => x.message ?? ITEM_OUTCOME_TEXT[x.outcome!])
  if (refused.length) return refused.join(' ')
  return r.results.some((x) => x.outcome === 'done') ? 'Done.' : waiting
}

function move() {
  const e = exit.value
  if (e === null) return
  void run(async () => moveDone(await physicsMove(props.gameId, e), 'Your move order is in.'))
}
function cancelMove() {
  void run(async () => (await physicsMoveCancel(props.gameId), 'Your move order is canceled.'))
}
function pickUp(item: number) {
  void run(async () => itemsDone(await physicsItemOrders(props.gameId, [{ item, kind: 'pickup' }]), 'Your pick-up order is in.'))
}
function cancelItem(item: number) {
  void run(async () => (await physicsItemCancel(props.gameId, item), 'Your order for that item is canceled.'))
}
function sendItems() {
  const orders = changes.value
  if (orders.length) void run(async () => itemsDone(await physicsItemOrders(props.gameId, orders), 'Your item orders are in.'))
}
</script>

<template>
  <div v-if="shown && me" class="physics">
    <p class="mb-1"><b>Physics</b></p>
    <p v-if="me.location" class="mb-1">
      You are in <b>{{ me.location.name }}</b>.
      <!-- eslint-disable-next-line vue/no-v-html -- cleaned by the server (physics descriptions) -->
      <span v-if="me.location.description" class="desc" v-html="me.location.description" />
    </p>
    <p v-else class="mb-1">You aren't in any location.</p>
    <p class="note mb-0">
      {{ movesText }}<template v-if="me.itemLimit !== null"> · You can hold at most {{ me.itemLimit }} items</template>
    </p>
    <p v-for="t in scheduleText" :key="t" class="note mb-0">{{ t }}</p>

    <template v-if="me.location">
      <div v-if="me.exits.length" class="action mt-2">
        <b>Move:</b>
        <select v-model="exit" class="picker" aria-label="Exit to move through">
          <option :value="null">Choose an exit</option>
          <option v-for="e in me.exits" :key="e.id" :value="e.id">{{ e.name }}</option>
        </select>
        <v-btn variant="flat" color="primary" size="x-small" :disabled="busy || exit === null || exit === me.moveOrder?.exit" @click="move">Submit</v-btn>
      </div>
      <p v-else class="note mt-2 mb-1">There's no way out of here.</p>
      <p v-if="me.moveOrder" class="mb-1">
        Your move order: through {{ me.moveOrder.exitName }}
        <a href="#" class="ml-1" @click.prevent="cancelMove">Cancel</a>
      </p>
    </template>

    <template v-if="me.itemsHere.length">
      <p class="mt-2 mb-1"><b>Items here:</b></p>
      <div v-for="i in me.itemsHere" :key="i.id" class="action">
        {{ i.name }}
        <template v-if="pickupOrder(i.id)">
          <span class="note">pick-up ordered</span>
          <a href="#" @click.prevent="cancelItem(i.id)">Cancel</a>
        </template>
        <v-btn v-else variant="flat" color="primary" size="x-small" :disabled="busy" @click="pickUp(i.id)">Pick up</v-btn>
      </div>
    </template>

    <template v-if="me.myItems.length">
      <p class="mt-2 mb-1"><b>Your items:</b></p>
      <div v-for="i in me.myItems" :key="i.id" class="held">
        <div>
          <b>{{ i.name }}</b>
          <span v-if="heldOrder(i.id)" class="note"> (ordered)</span>
        </div>
        <!-- eslint-disable-next-line vue/no-v-html -- cleaned by the server (physics descriptions) -->
        <div v-if="i.description" class="desc" v-html="i.description" />
        <div v-if="i.mobility === 'fixed'" class="note">It can't be moved.</div>
        <div v-else class="action">
          <label><input v-model="choice[i.id]!.kind" type="radio" value="keep" /> Keep</label>
          <template v-if="passTargets(i).length">
            <label><input v-model="choice[i.id]!.kind" type="radio" value="pass" /> Pass to</label>
            <select v-model="choice[i.id]!.target" class="picker" :aria-label="`Pass ${i.name} to`" @change="choice[i.id]!.kind = 'pass'">
              <option :value="null">Choose a player</option>
              <option v-for="s in passTargets(i)" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </template>
          <label v-if="me.location"><input v-model="choice[i.id]!.kind" type="radio" value="drop" /> Drop</label>
        </div>
      </div>
      <v-btn variant="flat" color="primary" size="x-small" class="mt-1" :disabled="busy || !changes.length" @click="sendItems">Submit item orders</v-btn>
    </template>

    <p v-if="message" class="mt-2" :class="message.ok ? 'ok' : 'err'">{{ message.text }}</p>
  </div>
</template>

<style scoped>
.physics {
  border-top: 1px solid #999;
  margin-top: 12px;
  padding-top: 6px;
}
.action {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-bottom: 4px;
}
.held {
  margin-bottom: 6px;
}
.picker {
  border: 1px solid #888;
  background: #fff;
  padding: 1px 4px;
  font: inherit;
  max-width: 100%;
}
.desc {
  color: #444;
  font-size: 0.92em;
}
.desc :deep(p) {
  display: inline;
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
