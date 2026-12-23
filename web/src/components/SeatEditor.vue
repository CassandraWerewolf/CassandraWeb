<!-- The editor for one seat of the players table, opened from the row's pencil and
     anchored to it, so it shows beside the player being edited however far down the
     list (the old page opened its forms at the top of the column). It changes the
     replacements, alias, role, team, result, death and moderator's comment, and can
     remove the player after a confirm. All Vuetify. -->
<script setup lang="ts">
import { mdiClose } from '@mdi/js'
import { computed, ref } from 'vue'
import FieldEditor from '@/components/FieldEditor.vue'
import type { GameData, GamePlayer } from '@/lib/game'
import { seatForm, type GameEdits, type SeatForm } from '@/lib/gameEdits'

const props = defineProps<{ data: GameData; player: GamePlayer; edits: GameEdits }>()
const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const form = computed(() => seatForm(props.player))
const roleTypes = computed(() => props.data.role_types.map((t) => ({ value: t, title: t || 'None' })))
const aliases = computed(() => props.data.game.alias_display !== 'None')
const deaths = [
  { value: '', title: 'Alive' },
  { value: 'Day', title: 'Day' },
  { value: 'Night', title: 'Night' },
]
/** v-btn-toggle can't hold null, so "follows the team" is "team" here. */
const RESULT_TEAM = 'team'

// The small "add a replacement" form inside the editor.
const taken = computed(() => new Set([...props.data.players.map((p) => p.name), ...props.data.moderators.map((m) => m.name)]))
const candidates = computed(() => props.data.users.filter((u) => u && !taken.value.has(u)))
const newName = ref<string | null>(null)
const newPhase = ref<'D' | 'N'>('D')
const newNumber = ref<number | null>(props.data.game.day ?? 1)
function addReplacement(f: SeatForm) {
  if (!newName.value || f.replacements.some((r) => r.name === newName.value)) return
  f.replacements.push({ name: newName.value, on: `${newPhase.value}${newNumber.value ?? 0}` })
  newName.value = null
}

const confirmRemove = ref(false)
function onOpen(open: boolean) {
  if (!open) confirmRemove.value = false
  emit('update:open', open)
}
</script>

<template>
  <FieldEditor :what="`${player.name}'s seat`" :value="form" width="440" @save="(f) => edits.seat(player.name, f)" @update:open="onOpen">
    <template #default="{ model, close }">
      <div class="text-caption mb-1"><b>Replaced by</b><template v-if="!model.value.replacements.length">: nobody yet</template></div>
      <v-list v-if="model.value.replacements.length" density="compact" class="py-0 mb-2">
        <v-list-item v-for="(r, i) in model.value.replacements" :key="r.name" :title="r.name" :subtitle="`from ${r.on}`">
          <template #append>
            <v-btn :icon="mdiClose" size="x-small" variant="text" :aria-label="`Remove ${r.name} as a replacement`" @click="model.value.replacements.splice(i, 1)" />
          </template>
        </v-list-item>
      </v-list>
      <div class="d-flex ga-2 align-start">
        <v-autocomplete v-model="newName" :items="candidates" label="Add a replacement" class="flex-grow-1" />
        <v-select v-model="newPhase" :items="[{ value: 'D', title: 'Day' }, { value: 'N', title: 'Night' }]" label="From" style="max-width: 86px" />
        <v-number-input v-model="newNumber" :min="0" control-variant="hidden" label="#" style="max-width: 56px" />
      </div>
      <div class="d-flex justify-end mt-n2 mb-2">
        <v-btn size="small" color="primary" :disabled="!newName" @click="addReplacement(model.value)">Add replacement</v-btn>
      </div>

      <div v-if="aliases" class="d-flex ga-2 align-start">
        <v-text-field v-model="model.value.alias" label="Alias" class="flex-grow-1" />
        <v-menu :close-on-content-click="false" location="bottom end">
          <template #activator="{ props: picker }">
            <v-btn v-bind="picker" variant="outlined" height="40" :aria-label="`Alias colour: ${model.value.aliasColor ?? 'none'}`">
              <span class="swatch" :style="{ background: model.value.aliasColor ?? 'transparent' }" />Colour
            </v-btn>
          </template>
          <v-color-picker
            :model-value="model.value.aliasColor ?? '#000000'"
            mode="hex"
            :modes="['hex']"
            show-swatches
            @update:model-value="(c: string) => (model.value.aliasColor = c)"
          />
        </v-menu>
      </div>

      <v-text-field v-model="model.value.roleName" label="Role name" />
      <v-select v-model="model.value.roleType" :items="roleTypes" label="Role type" />

      <div class="d-flex flex-wrap ga-3 mb-3">
        <div>
          <div class="text-caption">Team</div>
          <v-btn-toggle
            :model-value="model.value.team || undefined"
            divided
            border
            color="primary"
            density="compact"
            class="toggle"
            @update:model-value="(t: string | undefined) => (model.value.team = t ?? '')"
          >
            <v-btn value="Good">Good</v-btn>
            <v-btn value="Evil">Evil</v-btn>
            <v-btn value="Other">Other</v-btn>
          </v-btn-toggle>
        </div>
        <div>
          <div class="text-caption">Result</div>
          <v-btn-toggle
            :model-value="model.value.result ?? RESULT_TEAM"
            mandatory
            divided
            border
            color="primary"
            density="compact"
            class="toggle"
            @update:model-value="(r: string) => (model.value.result = r === RESULT_TEAM ? null : (r as 'Won' | 'Lost'))"
          >
            <v-btn :value="RESULT_TEAM" title="Won or lost with their team">Team's</v-btn>
            <v-btn value="Won">Won</v-btn>
            <v-btn value="Lost">Lost</v-btn>
          </v-btn-toggle>
        </div>
      </div>

      <div class="d-flex ga-2">
        <v-select v-model="model.value.deathPhase" :items="deaths" label="Died" />
        <v-number-input v-model="model.value.deathDay" label="on day" :min="0" control-variant="split" :disabled="!model.value.deathPhase" />
      </div>

      <v-textarea v-model="model.value.modComment" label="Moderator's comment" rows="2" auto-grow max-rows="8" />

      <v-alert v-if="confirmRemove" type="warning" variant="tonal" density="compact" class="mb-2">
        Remove {{ player.name }} from this game?
        <template #append>
          <v-btn size="small" @click="confirmRemove = false">No</v-btn>
          <v-btn size="small" color="error" @click="edits.removePlayer(player.name); close()">Remove</v-btn>
        </template>
      </v-alert>
      <v-btn v-else size="small" color="error" class="px-0" @click="confirmRemove = true">Remove {{ player.name }} from the game…</v-btn>
    </template>
  </FieldEditor>
</template>

<style scoped>
/* Team and result side by side. */
.toggle .v-btn {
  min-width: 0;
  padding: 0 10px;
}
.swatch {
  display: inline-block;
  width: 14px;
  height: 14px;
  margin-right: 6px;
  border: 1px solid #888;
}
</style>
