<!-- Bottom sheet for submitting, cancelling and locking game actions (orders).
     Mirrors the main site's order form; the server (php/game_orders.php) checks
     every choice. Each order under "In effect" has its own Cancel button: a cancel
     names the action, and the server cancels its order that counts today,
     posting "Canceled Kill Maple" with that order's details. -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useActionsStore } from '@/stores/actions'
import { useSessionStore } from '@/stores/session'
import { actionIcon } from '@/lib/actionIcon'
import { formatAgo } from '@/composables/useNow'
import { errorMessage } from '@/lib/errors'
import { foldHistory, STATUS_LABEL } from '@/lib/orderHistory'
import type { GameActions, Order } from '@/api/types'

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

const store = useActionsStore()
const session = useSessionStore()
const data = computed<GameActions | null>(() => (props.gameId ? (store.byGame[props.gameId] ?? null) : null))

const loading = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const desc = ref<string | null>(null)
const targetId = ref<number | null>(null)
const note = ref('')
const rooms = ref<number[]>([])
const search = ref('')
const confirming = ref<'lock' | 'unlock' | null>(null)

const open = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
})

watch(
  () => props.modelValue,
  async (isOpen) => {
    if (!isOpen || !props.gameId) return
    error.value = notice.value = search.value = note.value = ''
    targetId.value = null
    confirming.value = null
    loading.value = !data.value
    try {
      const d = await store.load(props.gameId)
      desc.value = d.actions[0] ?? null
      // Same default as the full site: only "Mod chat -" rooms are ticked. Never
      // pre-tick the room the sheet was opened from: that could reveal a target.
      rooms.value = d.rooms.filter((r) => r.default).map((r) => r.id)
    } catch (e) {
      error.value = errorMessage(e)
    } finally {
      loading.value = false
    }
  },
)

const phaseLabel = computed(() => (data.value ? `${data.value.phase === 'day' ? 'Day' : 'Night'} ${data.value.day}` : ''))
const needsTarget = computed(() => data.value && data.value.target_type !== 'none')
const targets = computed(() => {
  const list = data.value?.targets ?? []
  const q = search.value.trim().toLowerCase()
  return q ? list.filter((t) => t.name.toLowerCase().includes(q)) : list
})
const currentForDesc = computed(() => data.value?.current.find((o) => o.desc === desc.value) ?? null)
const canSubmit = computed(
  () => !!data.value && !!desc.value && (!needsTarget.value || targetId.value !== null) && !busy.value,
)

const history = computed(() => (data.value ? foldHistory(data.value.history, data.value.day) : []))
// Your own orders need no name; a group member's do.
const byOther = (o: Order) => (o.player !== session.me?.name ? o.player : '')

const orderLine = (o: Order) => [o.target && `→ ${o.target}`, o.text && `“${o.text}”`].filter(Boolean).join(' ')

async function run(fn: () => Promise<void>, message: string) {
  busy.value = true
  error.value = notice.value = ''
  try {
    await fn()
    notice.value = message
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}

function submit() {
  const gameId = props.gameId
  const action = desc.value
  if (gameId === null || !data.value || !action) return
  const name = data.value.targets.find((t) => t.id === targetId.value)?.name
  run(
    () => store.submit(gameId, { desc: action, target_id: targetId.value, text: note.value.trim(), room_ids: rooms.value }),
    `Order recorded: ${action}${name ? ` → ${name}` : ''}`,
  ).then(() => {
    if (!error.value) {
      targetId.value = null
      note.value = ''
    }
  })
}

function cancelOrder(action: string) {
  const gameId = props.gameId
  if (gameId === null) return
  run(() => store.cancel(gameId, action, rooms.value), `${action} order cancelled`)
}

function setLock(locked: boolean) {
  const gameId = props.gameId
  if (gameId === null) return
  confirming.value = null
  // The locked panel already says so; only unlocking needs a note.
  run(() => store.setLock(gameId, locked), locked ? '' : 'Unlocked. Lock again when you are done.')
}
</script>

<template>
  <v-bottom-sheet v-model="open" inset max-width="640" scrollable>
    <v-card class="sheet">
      <header class="head">
        <div class="min-w-0">
          <div class="eyebrow">{{ phaseLabel }}<template v-if="data"> · {{ data.game_title }}</template></div>
          <div class="display title">Your actions</div>
        </div>
        <v-btn icon="mdi-close" variant="text" aria-label="Close" @click="open = false" />
      </header>

      <div class="body">
        <div v-if="loading" class="center"><v-progress-circular indeterminate color="primary" /></div>

        <template v-else-if="data">
          <v-alert v-if="notice" type="success" variant="tonal" density="compact" class="mb-3" :text="notice" closable />
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3" :text="error" closable />

          <!-- Orders in effect -->
          <section v-if="data.current.length" class="current">
            <div class="label">In effect</div>
            <div v-for="o in data.current" :key="o.desc + o.at" class="order">
              <v-icon :icon="actionIcon(o.desc)" size="20" />
              <div class="min-w-0 grow">
                <div class="order-main"><b>{{ o.desc }}</b> {{ orderLine(o) }}</div>
                <div class="order-sub">
                  by {{ o.player === session.me?.name ? 'you' : o.player }}<template v-if="data.group"> for {{ data.group }}</template> ·
                  {{ formatAgo(o.at) }}
                </div>
              </div>
              <v-btn
                v-if="data.alive && !data.locked"
                variant="text"
                size="small"
                :disabled="busy"
                :aria-label="`Cancel ${o.desc} ${orderLine(o)}`.trim()"
                @click="cancelOrder(o.desc)"
              >
                Cancel
              </v-btn>
            </div>
          </section>

          <!-- Dead: history only, as on the full site -->
          <section v-if="!data.alive" class="locked">
            <v-icon icon="mdi-skull-outline" size="28" />
            <div>
              <div class="locked-title">You're out of the game</div>
              <div class="muted small">Dead players can't send or lock orders. Your order history is below.</div>
            </div>
          </section>

          <!-- Locked: form hidden, as on the full site -->
          <section v-else-if="data.locked" class="locked">
            <v-icon icon="mdi-lock-check-outline" size="28" color="success" />
            <div>
              <div class="locked-title">Locked for dawn</div>
              <div class="muted small">You can't change orders while locked. They unlock automatically at dawn.</div>
            </div>
          </section>

          <!-- Order form -->
          <template v-else-if="data.actions.length">
            <section>
              <div class="label">Action</div>
              <v-chip-group v-model="desc" mandatory selected-class="chip-on">
                <v-chip v-for="a in data.actions" :key="a" :value="a" :prepend-icon="actionIcon(a)" size="default" variant="outlined">
                  {{ a }}
                </v-chip>
              </v-chip-group>
              <div v-if="data.group" class="muted small">
                Shared with {{ data.group }}: the latest order from any of you counts.
              </div>
            </section>

            <section v-if="needsTarget">
              <div class="label">
                Target
                <span class="muted">({{ data.target_type === 'dead' ? 'dead players' : data.target_type === 'alive' ? 'living players' : 'anyone' }})</span>
              </div>
              <v-text-field
                v-if="data.targets.length > 8"
                v-model="search"
                prepend-inner-icon="mdi-magnify"
                placeholder="Search players"
                density="compact"
                variant="solo-filled"
                flat
                hide-details
                rounded="pill"
                class="mb-2"
              />
              <v-chip-group v-model="targetId" column selected-class="chip-on">
                <v-chip v-for="t in targets" :key="t.id" :value="t.id" variant="outlined" size="default">
                  <v-icon v-if="t.status === 'Dead'" icon="mdi-skull-outline" size="16" start />
                  {{ t.name }}<span v-if="t.me" class="you">&nbsp;(you)</span>
                </v-chip>
              </v-chip-group>
              <div v-if="!data.targets.length" class="muted small">
                No {{ data.target_type === 'dead' ? 'dead' : 'living' }} players to choose.
              </div>
            </section>

            <section v-if="data.text">
              <div class="label">Note</div>
              <v-text-field v-model="note" placeholder="Optional note for the moderator" density="compact" variant="solo-filled" flat hide-details rounded="lg" />
            </section>

            <section>
              <div class="label">Post to chat <span class="muted">(optional)</span></div>
              <div v-if="data.rooms.length" class="rooms">
                <v-checkbox
                  v-for="r in data.rooms"
                  :key="r.id"
                  v-model="rooms"
                  :value="r.id"
                  :label="r.id === roomId ? `${r.name} (this room)` : r.name"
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
                {{ currentForDesc ? 'Replace order' : 'Submit order' }}
              </v-btn>
            </div>
          </template>

          <section v-else class="muted small">
            Your role has no actions to submit this phase.
          </section>

          <!-- Lock / unlock -->
          <section v-if="data.alive" class="lock">
            <template v-if="confirming">
              <div class="small">
                {{
                  confirming === 'lock'
                    ? "Lock your actions? You won't be able to change them until dawn, unless you unlock."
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
              <div v-if="!data.locked" class="muted small">
                Dawn comes early only when every player has locked, even players with no actions.
              </div>
              <v-btn
                block
                class="mt-2"
                :variant="data.locked ? 'tonal' : 'outlined'"
                :prepend-icon="data.locked ? 'mdi-lock-open-variant-outline' : 'mdi-lock-check-outline'"
                :disabled="busy"
                @click="confirming = data.locked ? 'unlock' : 'lock'"
              >
                {{ data.locked ? 'Unlock my actions' : "I'm ready for dawn: lock" }}
              </v-btn>
            </template>
          </section>

          <!-- History -->
          <v-expansion-panels v-if="data.history.length" variant="accordion" class="history" flat>
            <v-expansion-panel>
              <v-expansion-panel-title><v-icon icon="mdi-history" size="18" class="mr-2" /> Order history</v-expansion-panel-title>
              <v-expansion-panel-text>
                <div v-for="h in history" :key="h.day" class="hist-day">
                  <div class="label">Day {{ h.day }}</div>
                  <v-list density="compact" bg-color="transparent" class="hist-list">
                    <template v-for="a in h.actions" :key="a.desc">
                      <v-list-subheader class="hist-desc">{{ a.desc }}</v-list-subheader>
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
    </v-card>
  </v-bottom-sheet>
</template>

<style scoped>
.sheet {
  border-radius: 28px 28px 0 0 !important;
  max-height: 88vh;
  background: rgb(var(--v-theme-surface)) !important;
}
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
