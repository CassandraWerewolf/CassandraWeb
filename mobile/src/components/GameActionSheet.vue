<!-- Bottom sheet for giving, canceling and locking game orders. Mirrors the
     site's order form; the server checks every choice (POST /api/games/:id/orders).
     Each order under "In effect" has its own Cancel button: a cancel names the
     action, and the server cancels its order that counts today. By day, an
     action on the dead offers today's day kill victim as a choice of its own. -->
<script setup lang="ts">
import { mdiClose, mdiHistory, mdiLockCheckOutline, mdiLockOpenVariantOutline, mdiMagnify, mdiSkullOutline, mdiWeatherSunsetDown } from '@mdi/js'
import { useQuery, useQueryCache } from '@pinia/colada'
import type { Order, OrderForm, OrderRequest, OrderTarget, PastOrder } from 'cassy-shared/api'
import { orderSetLock, orderSubmit } from 'cassy-shared/client'
import { keys, orderFormQuery, orderHistoryQuery } from 'cassy-shared/queries'
import AppSheet from '@/components/AppSheet.vue'
import { computed, ref, watch } from 'vue'
import { useGamesStore } from '@/stores/games'
import { useSessionStore } from '@/stores/session'
import { actionIcon } from '@/lib/actionIcon'
import { formatAgo } from '@/composables/useNow'
import { errorMessage } from '@/lib/errors'
import { foldHistory, STATUS_LABEL } from '@/lib/orderHistory'

const props = withDefaults(
  defineProps<{
    modelValue?: boolean
    gameId?: number | null
    /** The room the sheet was opened from, if any. */
    roomId?: number | null
  }>(),
  { modelValue: false, gameId: null, roomId: null },
)
const emit = defineEmits<{ 'update:modelValue': [open: boolean] }>()

const session = useSessionStore()
const games = useGamesStore()
const queryCache = useQueryCache()

// The form and the history load while the sheet is open; the live stream's
// orders event refreshes them (and the game card) after any change.
const formQuery = useQuery(() => ({ ...orderFormQuery(props.gameId ?? 0), enabled: props.modelValue && props.gameId !== null }))
const historyQuery = useQuery(() => ({ ...orderHistoryQuery(props.gameId ?? 0), enabled: props.modelValue && props.gameId !== null }))
const data = computed<OrderForm | null>(() => (props.gameId === null ? null : (formQuery.data.value ?? null)))
const gameTitle = computed(() => games.games.find((g) => g.id === props.gameId)?.title ?? '')

/** The target chip's value: a person's id, or 'daykill' for today's day kill victim. */
type TargetChoice = number | 'daykill'
const choiceOf = (t: OrderTarget): TargetChoice => (t.daykill ? 'daykill' : (t.targetId ?? 0))

const busy = ref(false)
const error = ref('')
const notice = ref('')
const action = ref<string | null>(null)
const target = ref<TargetChoice | null>(null)
const note = ref('')
const rooms = ref<number[]>([])
const search = ref('')
const confirming = ref<'lock' | 'unlock' | null>(null)

const open = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
})

// Each opening starts clean; the defaults come with the form.
watch(
  () => props.modelValue,
  (isOpen) => {
    if (!isOpen) return
    error.value = notice.value = search.value = note.value = ''
    target.value = null
    confirming.value = null
    action.value = null
    if (data.value) applyDefaults(data.value)
  },
)
watch(data, (d, before) => {
  if (d && (!before || action.value === null)) applyDefaults(d)
})

function applyDefaults(d: OrderForm) {
  action.value ??= d.view.actions[0] ?? null
  // Same default as the site: only "Mod chat -" rooms are ticked. Never pre-tick
  // the room the sheet was opened from: that could reveal a target.
  rooms.value = d.rooms.filter((r) => r.defaultOn).map((r) => r.roomId)
}

const loading = computed(() => formQuery.data.value === undefined && formQuery.error.value === null)
const loadError = computed(() => (formQuery.error.value ? errorMessage(formQuery.error.value) : ''))
const view = computed(() => data.value?.view ?? null)
const phaseLabel = computed(() => (view.value ? `${view.value.phase === 'day' ? 'Day' : 'Night'} ${view.value.day}` : ''))
const needsTarget = computed(() => !!view.value && view.value.targetType !== 'none')
const victim = computed(() => data.value?.targets.find((t) => t.daykill) ?? null)
const people = computed(() => {
  const list = (data.value?.targets ?? []).filter((t) => !t.daykill)
  const q = search.value.trim().toLowerCase()
  return q ? list.filter((t) => t.name.toLowerCase().includes(q)) : list
})
const currentForAction = computed(() => data.value?.today.find((o) => o.action === action.value) ?? null)
const canSubmit = computed(() => !!data.value && !!action.value && (!needsTarget.value || target.value !== null) && !busy.value)

const history = computed(() => (data.value ? foldHistory(historyQuery.data.value ?? [], data.value.view.day) : []))
const isMe = (name: string) => name === session.me?.name
// Your own orders need no name; a group member's (or the seat's last holder's) do.
const byOther = (o: Order | PastOrder) => (isMe(o.player) ? '' : o.player)

const orderLine = (o: Order | PastOrder) => [o.target && `→ ${o.target}`, o.note && `“${o.note}”`].filter(Boolean).join(' ')

/** Refreshes the form, the history and the game card now (the stream would too, a moment later). */
function refreshOrders() {
  if (props.gameId === null) return
  void queryCache.invalidateQueries({ key: keys.game(props.gameId) })
  void queryCache.invalidateQueries({ key: keys.lists('myGames') })
}

async function run(fn: () => Promise<unknown>, message: string): Promise<boolean> {
  busy.value = true
  error.value = notice.value = ''
  try {
    await fn()
    notice.value = message
    refreshOrders()
    return true
  } catch (e) {
    error.value = errorMessage(e)
    return false
  } finally {
    busy.value = false
  }
}

async function submit() {
  const gameId = props.gameId
  const chosen = action.value
  if (gameId === null || !data.value || !chosen) return
  const t = target.value
  const name = t === 'daykill' ? victim.value?.name : data.value.targets.find((x) => x.targetId === t)?.name
  const order: OrderRequest = {
    action: chosen,
    ...(t === 'daykill' ? { daykillVictim: true } : t !== null ? { target: t } : {}),
    ...(note.value.trim() ? { note: note.value.trim() } : {}),
    rooms: rooms.value,
  }
  if (await run(() => orderSubmit(gameId, order), `Order recorded: ${chosen}${name ? ` → ${name}` : ''}`)) {
    target.value = null
    note.value = ''
  }
}

function cancelOrder(name: string) {
  const gameId = props.gameId
  if (gameId === null) return
  void run(() => orderSubmit(gameId, { action: name, cancel: true, rooms: rooms.value }), `${name} order canceled`)
}

function setLock(locked: boolean) {
  const gameId = props.gameId
  if (gameId === null) return
  confirming.value = null
  // The locked panel already says so; only unlocking needs a note.
  void run(() => orderSetLock(gameId, locked), locked ? '' : 'Unlocked. Lock again when you are done.')
}
</script>

<template>
  <AppSheet v-model="open" scrollable>
      <header class="head">
        <div class="min-w-0">
          <div class="eyebrow">{{ phaseLabel }}<template v-if="gameTitle"> · {{ gameTitle }}</template></div>
          <div class="display title">Your orders</div>
        </div>
        <v-btn :icon="mdiClose" variant="text" aria-label="Close" @click="open = false" />
      </header>

      <div class="body">
        <div v-if="loading" class="center"><v-progress-circular indeterminate color="primary" /></div>

        <v-alert v-else-if="loadError" type="error" variant="tonal" density="compact" :text="loadError" />

        <template v-else-if="data && view">
          <v-alert v-if="notice" type="success" variant="tonal" density="compact" class="mb-3" :text="notice" closable />
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3" :text="error" closable />

          <!-- Orders in effect -->
          <section v-if="data.today.length" class="current">
            <div class="label">In effect</div>
            <div v-for="o in data.today" :key="o.id" class="order">
              <v-icon :icon="actionIcon(o.action)" size="20" />
              <div class="min-w-0 grow">
                <div class="order-main"><b>{{ o.action }}</b> {{ orderLine(o) }}</div>
                <div class="order-sub">
                  by {{ isMe(o.player) ? 'you' : o.player }}<template v-if="view.groupName"> for {{ view.groupName }}</template> ·
                  {{ formatAgo(o.at) }}
                </div>
              </div>
              <v-btn
                v-if="view.alive && !view.locked"
                variant="text"
                size="small"
                :disabled="busy"
                :aria-label="`Cancel ${o.action} ${orderLine(o)}`.trim()"
                @click="cancelOrder(o.action)"
              >
                Cancel
              </v-btn>
            </div>
          </section>

          <!-- Dead: history only, as on the full site -->
          <section v-if="!view.alive" class="locked">
            <v-icon :icon="mdiSkullOutline" size="28" />
            <div>
              <div class="locked-title">You're out of the game</div>
              <div class="muted small">Dead players can't send or lock orders. Your order history is below.</div>
            </div>
          </section>

          <!-- Locked: form hidden, as on the full site -->
          <section v-else-if="view.locked" class="locked">
            <v-icon :icon="mdiLockCheckOutline" size="28" color="success" />
            <div>
              <div class="locked-title">Locked for dawn</div>
              <div class="muted small">You can't change orders while locked. They unlock automatically at dawn.</div>
            </div>
          </section>

          <!-- Order form -->
          <template v-else-if="view.actions.length">
            <section>
              <div class="label">Action</div>
              <v-chip-group v-model="action" mandatory selected-class="chip-on">
                <v-chip v-for="a in view.actions" :key="a" :value="a" :prepend-icon="actionIcon(a)" size="default" variant="outlined">
                  {{ a }}
                </v-chip>
              </v-chip-group>
              <div v-if="view.groupName" class="muted small">
                Shared with {{ view.groupName }}: the latest order from any of you counts.
              </div>
            </section>

            <section v-if="needsTarget">
              <div class="label">
                Target
                <span class="muted">({{ view.targetType === 'dead' ? 'dead players' : view.targetType === 'alive' ? 'living players' : 'anyone' }})</span>
              </div>
              <v-text-field
                v-if="people.length > 8 || search"
                v-model="search"
                :prepend-inner-icon="mdiMagnify"
                placeholder="Search players"
                density="compact"
                variant="solo-filled"
                flat
                hide-details
                rounded="pill"
                class="mb-2"
              />
              <v-chip-group v-model="target" column selected-class="chip-on">
                <!-- By day: whoever the day kill takes, chosen before anyone knows who it is. -->
                <template v-if="victim">
                  <v-chip :value="choiceOf(victim)" variant="outlined" size="default" class="victim">
                    <v-icon :icon="mdiWeatherSunsetDown" size="16" start />
                    Today's day kill victim
                  </v-chip>
                  <div class="victim-note muted small">or a player:</div>
                </template>
                <v-chip v-for="t in people" :key="choiceOf(t)" :value="choiceOf(t)" variant="outlined" size="default">
                  <v-icon v-if="t.status === 'Dead'" :icon="mdiSkullOutline" size="16" start />
                  {{ t.name }}<span v-if="isMe(t.name)" class="you">&nbsp;(you)</span>
                </v-chip>
              </v-chip-group>
              <div v-if="!people.length && !search" class="muted small">
                No {{ view.targetType === 'dead' ? 'dead' : 'living' }} players to choose.
              </div>
            </section>

            <section v-if="view.noteAllowed">
              <div class="label">Note <span class="muted">(optional)</span></div>
              <v-textarea
                v-model="note"
                placeholder="A note for the moderator"
                :counter="255"
                :rows="2"
                auto-grow
                :max-rows="4"
                hide-details="auto"
                rounded="lg"
              />
            </section>

            <section>
              <div class="label">Post to chat <span class="muted">(optional)</span></div>
              <div v-if="data.rooms.length" class="rooms">
                <v-checkbox
                  v-for="r in data.rooms"
                  :key="r.roomId"
                  v-model="rooms"
                  :value="r.roomId"
                  :label="r.roomId === roomId ? `${r.name} (this room)` : r.name"
                  density="compact"
                  hide-details
                />
                <div class="muted small mt-1">
                  {{
                    rooms.length
                      ? `Posts a status to ${rooms.length === 1 ? 'the ticked room' : `the ${rooms.length} ticked rooms`} once your order is accepted.`
                      : 'Nothing will be posted. Your order is still recorded for the moderator.'
                  }}
                </div>
              </div>
              <div v-else class="muted small">No open chat rooms in this game. Your order is still recorded for the moderator.</div>
            </section>

            <div class="buttons">
              <v-spacer />
              <v-btn color="primary" variant="flat" :disabled="!canSubmit" :loading="busy" @click="submit">
                {{ currentForAction ? 'Replace order' : 'Give order' }}
              </v-btn>
            </div>
          </template>

          <section v-else class="muted small">
            Your role has no orders to give this phase.
          </section>

          <!-- Lock / unlock -->
          <section v-if="view.alive" class="lock">
            <template v-if="confirming">
              <div class="small">
                {{
                  confirming === 'lock'
                    ? "Lock your orders? You won't be able to change them until dawn, unless you unlock."
                    : "Unlock? Dawn can't come early until you lock again."
                }}
              </div>
              <div class="buttons">
                <v-btn variant="text" @click="confirming = null">Not yet</v-btn>
                <v-spacer />
                <v-btn color="primary" variant="flat" :loading="busy" @click="setLock(confirming === 'lock')">
                  Yes, {{ confirming }}
                </v-btn>
              </div>
            </template>
            <template v-else>
              <div v-if="!view.locked" class="muted small">
                Dawn comes early only when every player has locked, even players with no actions.
              </div>
              <v-btn
                block
                class="mt-2"
                :variant="view.locked ? 'tonal' : 'outlined'"
                :prepend-icon="view.locked ? mdiLockOpenVariantOutline : mdiLockCheckOutline"
                :disabled="busy"
                @click="confirming = view.locked ? 'unlock' : 'lock'"
              >
                {{ view.locked ? 'Unlock my orders' : "I'm ready for dawn: lock" }}
              </v-btn>
            </template>
          </section>

          <!-- History -->
          <v-expansion-panels v-if="history.length" variant="accordion" class="history" flat>
            <v-expansion-panel>
              <v-expansion-panel-title><v-icon :icon="mdiHistory" size="18" class="mr-2" /> Order history</v-expansion-panel-title>
              <v-expansion-panel-text>
                <div v-for="h in history" :key="h.day" class="hist-day">
                  <div class="label">Day {{ h.day }}</div>
                  <v-list density="compact" bg-color="transparent" class="hist-list">
                    <template v-for="a in h.actions" :key="a.action">
                      <v-list-subheader class="hist-desc">{{ a.action }}</v-list-subheader>
                      <v-list-item
                        v-for="(l, i) in a.lines"
                        :key="i"
                        class="hist-item"
                        :class="l.status"
                        :title="orderLine(l.order).replace(/^→ /, '') || '(no target)'"
                        :subtitle="byOther(l.order) ? `by ${byOther(l.order)}` : undefined"
                      >
                        <template #prepend><span class="dot" aria-hidden="true" /></template>
                        <template #append>
                          <span class="when">{{ STATUS_LABEL[l.status] }} · {{ formatAgo(l.at) }}</span>
                        </template>
                      </v-list-item>
                    </template>
                  </v-list>
                </div>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
        </template>
      </div>
  </AppSheet>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 18px 12px 8px 20px;
}
.title {
  font-size: 1.4rem;
  font-weight: 600;
}
.min-w-0 {
  min-width: 0;
}
.body {
  overflow-y: auto;
  overflow-x: hidden; /* long names wrap; the sheet never scrolls sideways */
  padding: 4px 20px calc(20px + env(safe-area-inset-bottom));
}
.center {
  display: grid;
  place-items: center;
  padding: 32px;
}
section + section,
section + .buttons,
.buttons + section {
  margin-top: 18px;
}
.label {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  margin-bottom: 6px;
  color: rgba(var(--v-theme-on-surface), 0.7);
}
.label .muted {
  text-transform: none;
  letter-spacing: 0;
  font-weight: 500;
}
.small {
  font-size: 0.85rem;
  line-height: 1.4;
}
:deep(.chip-on) {
  background: rgb(var(--v-theme-primary)) !important;
  color: rgb(var(--v-theme-on-primary)) !important;
  border-color: transparent !important;
}
/* Today's day kill victim: a choice of its own, set apart from the players. */
.victim {
  border-style: dashed;
}
.victim-note {
  flex-basis: 100%;
  margin: 2px 0 2px 4px;
}
.you {
  opacity: 0.7;
}
.current .order {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 14px;
  border-radius: 16px;
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.25);
}
.current .order .grow {
  flex: 1;
}
.current .order .v-btn {
  flex-shrink: 0;
}
.order-main {
  overflow-wrap: anywhere;
}
.current .order + .order {
  margin-top: 8px;
}
.order-sub {
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.locked {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 14px;
  border-radius: 16px;
  background: rgba(var(--v-theme-success), 0.1);
  border: 1px solid rgba(var(--v-theme-success), 0.3);
}
.locked-title {
  font-weight: 700;
}
.rooms :deep(.v-label) {
  font-size: 0.92rem;
}
.buttons {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 18px;
}
.lock {
  padding-top: 16px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.history {
  margin-top: 16px;
}
.history :deep(.v-expansion-panel) {
  background: rgba(var(--v-theme-on-surface), 0.04);
  border-radius: 16px !important;
}
.hist-day + .hist-day {
  margin-top: 12px;
}
.hist-list {
  padding: 0;
}
.hist-desc {
  min-height: 28px;
  padding-inline: 0 !important;
  font-size: 0.8rem;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
  opacity: 1;
}
.hist-item {
  min-height: 30px !important;
  padding-inline: 0 !important;
  font-size: 0.85rem;
  opacity: 0.5;
}
.hist-item :deep(.v-list-item-title) {
  font-size: 0.85rem;
  white-space: normal;
  overflow-wrap: anywhere;
}
.hist-item :deep(.v-list-item__prepend) {
  width: 15px;
}
.hist-item .dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.hist-item .when {
  margin-left: 8px;
  font-size: 0.78rem;
  white-space: nowrap;
}
/* The order that counts: full contrast and a moon-silver dot. */
.hist-item.current,
.hist-item.counted {
  opacity: 1;
}
.hist-item.current .dot,
.hist-item.counted .dot {
  background: rgb(var(--v-theme-on-surface));
}
.hist-item.current :deep(.v-list-item-title) {
  font-weight: 600;
}
</style>
