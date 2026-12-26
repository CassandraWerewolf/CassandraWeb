<!-- Physics setup, Settings tab (the old "Admin" tab): the move and item limits and when
     moves reset, when item and move orders are processed, and a whole setup copied from
     another game, downloaded as a JSON file or imported from one. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { GameHit, PhysicsDocument } from 'cassy-shared/api'
import { copyPhysics, exportPhysics, importPhysics, runPhysics, setPhysicsSchedule, setPhysicsSettings } from 'cassy-shared/client'
import { gameSearchQuery } from 'cassy-shared/queries'
import { computed, ref, watch } from 'vue'
import FieldEditor from '@/components/FieldEditor.vue'
import { chatTime } from '@/lib/chat'
import { DAILY, FREQUENCY_TEXT, RESET_TEXT, choices, physicsInUse, plural, type Frequency, type Setup } from '@/lib/physics'

const props = defineProps<{
  setup: Setup
  game: number
  /** Runs a save and shows its message (useSaveAction). */
  run: (call: () => Promise<unknown>, done: string) => Promise<unknown>
}>()

/** Without a setup only copy and import mean anything. */
const inUse = computed(() => physicsInUse(props.setup))

// ---- Limits ----
/** The limits form. */
interface LimitsForm {
  moveLimit: number | null
  itemLimit: number | null
  resetMoves: Setup['settings']['resetMoves']
}
const limits = (): LimitsForm => ({ moveLimit: props.setup.settings.moveLimit, itemLimit: props.setup.settings.itemLimit, resetMoves: props.setup.settings.resetMoves })
const numberOrNull = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v))
const saveLimits = (v: LimitsForm) => props.run(() => setPhysicsSettings(props.game, v), 'Saved the limits.')
const limitText = (n: number | null) => (n === null ? 'No limit' : String(n))

// ---- Schedule ----
type Kind = 'item' | 'movement'
/** One kind's schedule form; frequency "off": not processed on a schedule. */
interface RunForm {
  frequency: Frequency | 'off'
  minute: number
  hour: number | null
}
const runOf = (kind: Kind): RunForm => {
  const r = props.setup.schedule.find((x) => x.type === kind)
  return r ? { frequency: r.frequency, minute: r.minute, hour: r.hour } : { frequency: 'off', minute: 0, hour: null }
}
const lastRun = (kind: Kind) => props.setup.schedule.find((x) => x.type === kind)?.lastRun ?? null
/** A schedule in words: "Every hour at :15", "Once a day at 18:00". */
function runText(r: RunForm): string {
  if (r.frequency === 'off') return 'Not scheduled (a moderator runs them)'
  if (r.frequency === 'immediate') return FREQUENCY_TEXT.immediate
  const mm = String(r.minute).padStart(2, '0')
  return DAILY.has(r.frequency) ? `${FREQUENCY_TEXT[r.frequency]} at ${r.hour ?? 0}:${mm}` : `${FREQUENCY_TEXT[r.frequency]} at :${mm}`
}
const toApi = (r: RunForm) =>
  r.frequency === 'off' ? null : { frequency: r.frequency, minute: r.minute, hour: DAILY.has(r.frequency) ? (r.hour ?? 0) : null }
function saveRun(kind: Kind, v: RunForm) {
  const items = kind === 'item' ? v : runOf('item')
  const movement = kind === 'movement' ? v : runOf('movement')
  return props.run(() => setPhysicsSchedule(props.game, { items: toApi(items), movement: toApi(movement) }), `Saved when ${kind === 'item' ? 'item' : 'move'} orders are processed.`)
}
/** Carry out the waiting orders of one kind now (the old "Process" buttons). */
const runNow = (kind: Kind) =>
  props.run(async () => {
    const r = await runPhysics(props.game, kind === 'item' ? 'items' : 'moves')
    runNote.value = `${kind === 'item' ? 'Item' : 'Move'} orders: ${r.done} carried out, ${r.refused} refused.`
  }, `Processed the ${kind === 'item' ? 'item' : 'move'} orders.`)
const runNote = ref('')
const FREQUENCIES = [{ value: 'off', title: 'Not scheduled' }, ...choices(FREQUENCY_TEXT)]
const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: h, title: `${h}:00` }))

// ---- Copy, export, import ----
const typed = ref('')
const settled = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
watch(typed, (t) => {
  clearTimeout(timer)
  timer = setTimeout(() => (settled.value = t ?? ''), 300)
})
const found = useQuery(() => gameSearchQuery(settled.value))
const games = computed(() => (found.data.value ?? []).filter((g) => g.id !== props.game))
const gameText = (g: GameHit) => (g.number ? `${g.number}) ${g.title}` : g.title)
const done = (r: { locations: number; exits: number; templates: number; items: number }) =>
  `${plural(r.locations, 'location')}, ${plural(r.exits, 'exit')}, ${plural(r.templates, 'template')} and ${plural(r.items, 'item')}`
const copy = (g: GameHit | null) => g && props.run(async () => (copyNote.value = done(await copyPhysics(props.game, g.id))), `Copied the setup of ${g.title}.`)
const copyNote = ref('')

async function download() {
  await props.run(async () => {
    const doc = await exportPhysics(props.game)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 1)], { type: 'application/json' }))
    link.download = `physics-game-${props.game}.json`
    link.click()
    URL.revokeObjectURL(link.href)
  }, 'Downloaded the setup.')
}
async function upload(file: File | null) {
  if (!file) return
  await props.run(async () => {
    const doc = JSON.parse(await file.text()) as PhysicsDocument
    copyNote.value = done(await importPhysics(props.game, doc))
  }, `Imported ${file.name}.`)
}
</script>

<template>
  <table v-if="inUse" class="phys settings">
    <tbody>
      <tr>
        <th>Move limit</th>
        <td>{{ limitText(setup.settings.moveLimit) }} <span class="note">per player, until moves reset; a player's own limit (Players tab) wins</span></td>
        <td class="act" rowspan="3">
          <FieldEditor v-if="setup.settings.open" what="the limits" :value="limits()" width="320" location="bottom end" @save="saveLimits">
            <template #default="{ model }">
              <div class="d-flex ga-2">
                <v-text-field :model-value="model.value.moveLimit ?? ''" type="number" min="0" max="255" label="Move limit" placeholder="none" persistent-placeholder @update:model-value="(x) => (model.value.moveLimit = numberOrNull(x))" />
                <v-text-field :model-value="model.value.itemLimit ?? ''" type="number" min="0" max="255" label="Item limit" placeholder="none" persistent-placeholder @update:model-value="(x) => (model.value.itemLimit = numberOrNull(x))" />
              </div>
              <v-select v-model="model.value.resetMoves" :items="choices(RESET_TEXT)" label="Moves reset" />
            </template>
          </FieldEditor>
        </td>
      </tr>
      <tr>
        <th>Item limit</th>
        <td>{{ limitText(setup.settings.itemLimit) }} <span class="note">items a player may hold at once</span></td>
      </tr>
      <tr>
        <th>Moves reset</th>
        <td>{{ RESET_TEXT[setup.settings.resetMoves] }}</td>
      </tr>
      <tr v-for="kind in ['movement', 'item'] as const" :key="kind">
        <th>{{ kind === 'item' ? 'Item orders' : 'Move orders' }}</th>
        <td>
          {{ runText(runOf(kind)) }}
          <span v-if="lastRun(kind)" class="note"> · last run {{ chatTime(lastRun(kind)!) }}</span>
        </td>
        <td class="act">
          <v-btn v-if="setup.settings.open" size="x-small" variant="outlined" class="mr-1" @click="runNow(kind)">Process now</v-btn>
          <FieldEditor v-if="setup.settings.open" :what="`when ${kind === 'item' ? 'item' : 'move'} orders are processed`" :value="runOf(kind)" width="320" location="bottom end" @save="(v) => saveRun(kind, v)">
            <template #default="{ model }">
              <v-select v-model="model.value.frequency" :items="FREQUENCIES" label="Processed" />
              <div v-if="model.value.frequency !== 'off' && model.value.frequency !== 'immediate'" class="d-flex ga-2">
                <v-select v-if="DAILY.has(model.value.frequency)" v-model="model.value.hour" :items="HOURS" label="Hour (BGG time)" />
                <v-text-field :model-value="model.value.minute" type="number" min="0" max="59" label="Minute" @update:model-value="(x) => (model.value.minute = Math.min(59, Math.max(0, Number(x) || 0)))" />
              </div>
            </template>
          </FieldEditor>
        </td>
      </tr>
      <tr>
        <th>Names in notices</th>
        <td colspan="2">{{ setup.settings.byAlias ? 'Aliases' : 'Player names' }} <span class="note">(set by "Use aliases for physics" in the game's settings)</span></td>
      </tr>
    </tbody>
  </table>

  <p v-if="runNote" class="note mt-1">{{ runNote }}</p>

  <h3 :class="inUse ? 'mt-4 mb-1' : 'mb-1'">A whole setup</h3>
  <div class="tools">
    <FieldEditor v-if="setup.settings.open" what="a setup to copy" title="Copy the setup of another game" :value="null as GameHit | null" ok-text="Copy" :valid="(g) => g !== null" width="400" @save="copy">
      <template #activator="{ props: menu }"><v-btn v-bind="menu" size="small" variant="outlined">Copy from another game</v-btn></template>
      <template #default="{ model }">
        <v-autocomplete
          v-model="model.value"
          v-model:search="typed"
          :items="games"
          :item-title="gameText"
          return-object
          no-filter
          label="Game (title or number)"
          :no-data-text="settled ? 'No game found' : 'Type a title or number'"
        />
        <p class="text-caption">Its rooms, locations, exits, templates and items are added to this game's. Only games you moderate can be copied.</p>
      </template>
    </FieldEditor>
    <v-btn v-if="inUse" size="small" variant="outlined" @click="download">Download as a JSON file</v-btn>
    <FieldEditor v-if="setup.settings.open" what="a setup file" title="Import a setup file" :value="null as File | null" ok-text="Import" :valid="(f) => f !== null" width="380" @save="upload">
      <template #activator="{ props: menu }"><v-btn v-bind="menu" size="small" variant="outlined">Import a JSON file</v-btn></template>
      <template #default="{ model }">
        <v-file-input v-model="model.value" accept=".json,application/json" label="Setup file (at most 1 MB)" show-size />
        <p class="text-caption">A file downloaded from this page. Its parts are added to this game's. Files from the old site (XML) can't be read.</p>
      </template>
    </FieldEditor>
  </div>
  <p v-if="copyNote" class="note">Added {{ copyNote }}.</p>
</template>

<style scoped>
.settings th {
  width: 140px;
}
</style>
