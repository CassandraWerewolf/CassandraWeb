<!-- The editor for one seat of the players table, opened from the row's pencil and
     anchored to it, so it shows beside the player being edited however far down the
     list. Save sends only what changed (PUT /api/games/:id/seats/:seat): role, type,
     team, result, alias and color, death, and the moderator's comment. Replacements
     are their own actions, sent at once: put someone in the seat from a day or night
     (the game must have started), or undo the latest replacement. Before the game
     starts, the seat's player can be removed instead. All Vuetify. -->
<script setup lang="ts">
import type { GameSeat, GameSummary, Person, RoleType } from 'cassy-shared/api'
import { addHolder, removeSeat, setSeat, undoHandover } from 'cassy-shared/client'
import { computed, ref } from 'vue'
import FieldEditor from '@/components/FieldEditor.vue'
import PlayerPicker from '@/components/PlayerPicker.vue'
import type { Save } from '@/components/moderate/GameDetails.vue'
import { TEAMS, holderName, seatChanges, seatForm, started, type SeatForm } from '@/lib/moderate'

const props = defineProps<{ g: GameSummary; seat: GameSeat; types: RoleType[]; save: Save }>()
const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const form = computed(() => seatForm(props.seat, props.types))
const name = computed(() => holderName(props.seat))
const aliases = computed(() => props.g.aliases !== 'None')
const typeItems = computed(() => props.types.map((t) => ({ value: t.id, title: t.type })))
const deaths = [
  { value: null, title: 'Alive' },
  { value: 'Day', title: 'Day' },
  { value: 'Night', title: 'Night' },
]
/** v-btn-toggle can't hold null, so "follows the team" is "team" here. */
const RESULT_TEAM = 'team'

function saveSeat(f: SeatForm) {
  const changes = seatChanges(form.value, f)
  if (Object.keys(changes).length) props.save(() => setSeat(props.g.id, props.seat.seatId, changes), `${name.value}'s seat is saved.`)
}

// Replacements: put someone in from a day or night; undo the latest.
const newHolder = ref<Person | null>(null)
const period = ref<'Day' | 'Night'>(props.g.phase === 'night' ? 'Night' : 'Day')
const periodNumber = ref<number | null>(props.g.day)
function putIn(close: () => void) {
  const p = newHolder.value
  if (!p || periodNumber.value === null) return
  const n = periodNumber.value
  close()
  newHolder.value = null
  props.save(
    () => addHolder(props.g.id, props.seat.seatId, { userId: p.id, period: period.value, number: n }),
    `${p.name} replaces ${name.value} from ${period.value} ${n}. Their votes and chat places moved with the seat.`,
  )
}
const replaced = computed(() => props.seat.holders.length > 1)
function undo(close: () => void) {
  close()
  props.save(() => undoHandover(props.g.id, props.seat.seatId), `${name.value} no longer holds the seat; the votes moved back.`)
}

const confirmRemove = ref(false)
function remove(close: () => void) {
  close()
  props.save(() => removeSeat(props.g.id, props.seat.seatId), `${name.value} is off the player list.`)
}
function onOpen(open: boolean) {
  if (!open) confirmRemove.value = false
  emit('update:open', open)
}
</script>

<template>
  <FieldEditor :what="`${name}'s seat`" :value="form" width="460" @save="saveSeat" @update:open="onOpen">
    <template #default="{ model, close }">
      <template v-if="started(g)">
        <div class="text-caption mb-1">
          <b>Held by</b>: {{ seat.holders.map((h) => h.name + (h.period ? ` (from ${h.period} ${h.number})` : '')).join(', then ') }}
        </div>
        <div class="d-flex ga-2 align-start">
          <PlayerPicker v-model="newHolder" label="Replace with" class="flex-grow-1" />
          <v-select v-model="period" :items="['Day', 'Night']" label="From" style="max-width: 96px" />
          <v-number-input v-model="periodNumber" :min="0" :max="999" control-variant="hidden" label="#" style="max-width: 56px" />
        </div>
        <div class="d-flex justify-end ga-2 mt-n1 mb-3">
          <v-btn v-if="replaced" size="small" variant="text" @click="undo(close)">Undo latest replacement</v-btn>
          <v-btn size="small" color="primary" :disabled="!newHolder || periodNumber === null" @click="putIn(close)">Put in seat</v-btn>
        </div>
        <v-divider class="mb-3" />
      </template>

      <div v-if="aliases" class="d-flex ga-2 align-start">
        <v-text-field v-model="model.value.alias" label="Alias" maxlength="50" class="flex-grow-1" />
        <v-menu :close-on-content-click="false" location="bottom end">
          <template #activator="{ props: picker }">
            <v-btn v-bind="picker" variant="outlined" height="40" :aria-label="`Alias color: ${model.value.aliasColor ?? 'none'}`">
              <span class="swatch" :style="{ background: model.value.aliasColor ?? 'transparent' }" />Color
            </v-btn>
          </template>
          <v-color-picker
            :model-value="model.value.aliasColor ?? '#000000'"
            mode="hex"
            :modes="['hex']"
            show-swatches
            @update:model-value="(c: string) => (model.value.aliasColor = c.slice(0, 7))"
          />
        </v-menu>
      </div>
      <v-text-field v-model="model.value.roleName" label="Role name" maxlength="100" />
      <div class="d-flex ga-2">
        <v-select v-model="model.value.roleType" :items="typeItems" label="Role type" class="flex-grow-1" />
        <v-select v-model="model.value.team" :items="[...TEAMS]" label="Team" clearable style="max-width: 130px" />
      </div>
      <div class="text-caption mb-1">Result</div>
      <v-btn-toggle
        :model-value="model.value.result ?? RESULT_TEAM"
        mandatory
        divided
        border
        density="compact"
        color="primary"
        class="mb-3"
        @update:model-value="(r: string) => (model.value.result = r === RESULT_TEAM ? null : (r as 'Won' | 'Lost'))"
      >
        <v-btn :value="RESULT_TEAM">Team's</v-btn>
        <v-btn value="Won">Won</v-btn>
        <v-btn value="Lost">Lost</v-btn>
      </v-btn-toggle>
      <div class="d-flex ga-2">
        <v-select v-model="model.value.deathPhase" :items="deaths" label="Died" class="flex-grow-1" />
        <v-number-input v-model="model.value.deathDay" :min="0" :max="999" :disabled="!model.value.deathPhase" control-variant="hidden" label="On day" style="max-width: 90px" />
      </div>
      <v-textarea v-model="model.value.modComment" label="Moderator's comment" rows="2" auto-grow max-rows="8" hint="Shown to everyone once the game is Finished." persistent-hint />

      <template v-if="!started(g)">
        <v-divider class="my-3" />
        <div v-if="!confirmRemove" class="d-flex justify-end">
          <v-btn size="small" variant="text" color="error" @click="confirmRemove = true">Remove {{ name }} from the game</v-btn>
        </div>
        <v-alert v-else type="warning" variant="tonal" density="compact">
          Take {{ name }} off the player list?
          <div class="d-flex justify-end ga-2 mt-2">
            <v-btn size="small" variant="text" @click="confirmRemove = false">Keep</v-btn>
            <v-btn size="small" color="error" variant="flat" @click="remove(close)">Remove</v-btn>
          </div>
        </v-alert>
      </template>
    </template>
  </FieldEditor>
</template>

<style scoped>
.swatch {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 1px solid #888;
  margin-right: 6px;
}
</style>
