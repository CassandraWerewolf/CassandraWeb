<!-- The game form of "Add a New Game" (a new game in Sign-up): the old
     create_a_game.php's fields in the same order, as a two-column table with the labels on the left. Times are typed on BGG's
     clock and sent in UTC; the thread is checked on BGG by the server before anything is
     saved, and its refusal shows under the thread box. Emits the request body
     (GameCreate) when submitted. All Vuetify. -->
<script setup lang="ts">
import type { GameCreate } from 'cassy-shared/api'
import { computed, reactive, watch } from 'vue'
import { bggToUtc, bggToday } from '@/lib/bggTime'
import { COMPLEXITIES } from '@/lib/frontPage'
import { dayOf, toDate } from '@/lib/bggTime'

/** What the form holds; days and clock times are on BGG's clock. */
export interface GameFormModel {
  title: string
  threadId: number | null
  speed: 'Standard' | 'Fast'
  startsWhenFull: boolean
  /** `YYYY-MM-DD`. */
  startDay: string | null
  /** A Fast game's start time, `HH:MM`. */
  startClock: string | null
  dusk: string | null
  dawn: string | null
  dayMinutes: number | null
  nightMinutes: number | null
  approxLength: number | null
  maxPlayers: number | null
  complexity: GameCreate['complexity']
  description: string
}

const props = defineProps<{
  /** Who moderates it (the person filling the form). */
  moderator: string
  /** What the form starts with (blank fields when left out). */
  initial?: Partial<GameFormModel>
  /** The submit button's text. */
  submitText: string
  /** A refusal of the thread id (BGG has no such thread, or another game uses it). */
  threadError?: string | null
  /** A refusal for the whole form, shown above the button. */
  formError?: string | null
  busy?: boolean
}>()
const emit = defineEmits<{ submit: [body: GameCreate]; 'update:threadId': [] }>()

/** The old form's defaults: Standard, dusk 4 PM and dawn 5 PM, Medium length and complexity. */
const BLANK: GameFormModel = {
  title: '',
  threadId: null,
  speed: 'Standard',
  startsWhenFull: false,
  startDay: bggToday(),
  startClock: '20:00',
  dusk: '16:00',
  dawn: '17:00',
  dayMinutes: 60,
  nightMinutes: 30,
  approxLength: 14,
  maxPlayers: null,
  complexity: 'Medium',
  description: '',
}
const f = reactive<GameFormModel>({ ...BLANK, ...props.initial })
watch(
  () => f.threadId,
  () => emit('update:threadId'),
)

/** v-date-input works in Dates; the form keeps the BGG day as text. */
const startDate = computed({
  get: () => toDate(f.startDay),
  set: (d: Date | null) => (f.startDay = dayOf(d)),
})
const lengths = [
  { value: 7, title: 'Short (7 days)' },
  { value: 14, title: 'Medium (14 days)' },
  { value: 21, title: 'Long (21 days)' },
]
const complexities = COMPLEXITIES.map((c) => ({ value: c, title: c }))

const ready = computed(
  () =>
    f.title.trim() !== '' &&
    !!f.threadId &&
    (f.startsWhenFull || !!f.startDay) &&
    (f.speed === 'Standard' || (!!f.dayMinutes && !!f.nightMinutes)),
)

/** The request body, as the API takes it. */
function body(): GameCreate {
  return {
    title: f.title.trim(),
    threadId: f.threadId!,
    description: f.description.trim() || null,
    startsWhenFull: f.startsWhenFull,
    start: f.startsWhenFull || !f.startDay ? null : bggToUtc(f.startDay, f.speed === 'Fast' ? (f.startClock ?? '00:00') : '00:00'),
    approxLength: f.approxLength,
    maxPlayers: f.maxPlayers,
    complexity: f.complexity,
    deadlines:
      f.speed === 'Standard'
        ? { speed: 'Standard', dusk: f.dusk, dawn: f.dawn }
        : { speed: 'Fast', dayMinutes: f.dayMinutes!, nightMinutes: f.nightMinutes! },
  }
}
</script>

<template>
  <v-form class="game-form" @submit.prevent="ready && emit('submit', body())">
    <v-defaults-provider :defaults="{ VTextField: { variant: 'outlined', density: 'compact', hideDetails: 'auto' }, VSelect: { variant: 'outlined', density: 'compact', hideDetails: 'auto' }, VNumberInput: { variant: 'outlined', density: 'compact', hideDetails: 'auto' }, VDateInput: { variant: 'outlined', density: 'compact', hideDetails: 'auto', prependIcon: '' }, VTimeInput: { variant: 'outlined', density: 'compact', hideDetails: 'auto', prependIcon: '' } }">
      <v-table class="form-table">
        <tbody>
          <tr>
            <th>Moderator</th>
            <td>{{ moderator }}</td>
          </tr>
          <tr>
            <th><label for="gf-title">Game Name</label></th>
            <td><v-text-field id="gf-title" v-model="f.title" counter="200" maxlength="200" autofocus /></td>
          </tr>
          <tr>
            <th><label for="gf-thread">BGG Thread ID</label></th>
            <td>
              <v-number-input
                id="gf-thread"
                v-model="f.threadId"
                :min="1"
                control-variant="hidden"
                :error-messages="threadError ?? undefined"
                hint="The number in the thread's BGG address. Cassandra checks it on BGG."
                persistent-hint
              />
            </td>
          </tr>
          <tr>
            <th>Speed</th>
            <td>
              <v-btn-toggle v-model="f.speed" mandatory divided border color="primary" density="comfortable">
                <v-btn value="Standard">Standard</v-btn>
                <v-btn value="Fast">Fast</v-btn>
              </v-btn-toggle>
            </td>
          </tr>
          <tr>
            <th>Start Date</th>
            <td>
              <v-checkbox v-model="f.startsWhenFull" label="As soon as the game is full" density="compact" hide-details />
              <div v-if="!f.startsWhenFull" class="d-flex ga-2 mt-1">
                <v-date-input v-model="startDate" label="Start (BGG day)" :min="new Date()" />
                <v-time-input v-if="f.speed === 'Fast'" v-model="f.startClock" label="Start time (BGG)" format="ampm" />
              </div>
            </td>
          </tr>
          <tr>
            <th>Deadlines</th>
            <td>
              <div v-if="f.speed === 'Standard'" class="d-flex ga-2">
                <v-time-input v-model="f.dusk" label="Dusk (BGG time)" format="ampm" />
                <v-time-input v-model="f.dawn" label="Dawn (BGG time)" format="ampm" />
              </div>
              <div v-else class="d-flex ga-2">
                <v-number-input v-model="f.dayMinutes" label="Day length (minutes)" :min="1" control-variant="stacked" />
                <v-number-input v-model="f.nightMinutes" label="Night length (minutes)" :min="1" control-variant="stacked" />
              </div>
            </td>
          </tr>
          <tr>
            <th>Approx. Length</th>
            <td><v-select v-model="f.approxLength" :items="lengths" /></td>
          </tr>
          <tr>
            <th><label for="gf-max">Max Players</label></th>
            <td><v-number-input id="gf-max" v-model="f.maxPlayers" :min="1" :max="500" control-variant="stacked" hint="Leave empty for no limit." persistent-hint /></td>
          </tr>
          <tr>
            <th>Complexity</th>
            <td>
              <v-select v-model="f.complexity" :items="complexities">
                <template #item="{ props: item, item: c }">
                  <v-list-item v-bind="item">
                    <template #prepend><img :src="`/images/${c.value}_small.png`" alt="" class="mr-2" /></template>
                  </v-list-item>
                </template>
                <template #selection="{ item: c }"><img :src="`/images/${c.value}_small.png`" alt="" class="mr-2" />{{ c.title }}</template>
              </v-select>
            </td>
          </tr>
          <tr>
            <th>
              <label for="gf-desc">Description</label>
              <div class="sub">A brief description, not a full listing of the rules.</div>
            </th>
            <td><v-textarea id="gf-desc" v-model="f.description" variant="outlined" density="compact" rows="4" auto-grow hide-details /></td>
          </tr>
        </tbody>
      </v-table>
    </v-defaults-provider>
    <v-alert v-if="formError" type="error" variant="tonal" density="compact" class="mt-3">{{ formError }}</v-alert>
    <div class="d-flex mt-3">
      <v-spacer />
      <v-btn type="submit" color="primary" variant="flat" :disabled="!ready" :loading="busy">{{ submitText }}</v-btn>
    </div>
  </v-form>
</template>

<style scoped>
.game-form {
  max-width: 620px;
}
.form-table th {
  text-align: right;
  vertical-align: top;
  padding-top: 12px !important;
  width: 150px;
  white-space: nowrap;
}
.form-table td {
  padding-top: 6px !important;
  padding-bottom: 6px !important;
}
.sub {
  font-weight: normal;
  font-size: 0.85em;
  white-space: normal;
  color: #555;
}
</style>
