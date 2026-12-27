<!-- The game page's details table (the old forum_table): moderators, dates, status,
     speed and deadlines, game days, most players, complexity, winner, the BGG thread,
     sub-threads and the description. For the game's editors (its moderators, and level
     1-2 admins once it's Finished) each row has a pencil whose editor opens next to it
     (FieldEditor) and saves through the API; the server decides what's allowed and its
     refusal shows in the page's message. Everyone else sees the table only. -->
<script setup lang="ts">
import { mdiClose } from '@mdi/js'
import type { GameEdit, GameSummary, Person } from 'cassy-shared/api'
import {
  addSubthread,
  deleteSubthread,
  setGameDates,
  setGameDeadlines,
  setGameDetails,
  setGameModerators,
  setGameStatus,
  setGameWinner,
} from 'cassy-shared/client'
import { computed, ref } from 'vue'
import CalendarLinks from '@/components/CalendarLinks.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import PlayerPicker from '@/components/PlayerPicker.vue'
import { bggToUtc, utcToBgg } from '@/lib/bggTime'
import { COMPLEXITIES, clock12, lengthText } from '@/lib/frontPage'
import { playerUrl, postsUrl } from '@/lib/game'
import { dayOf, toDate } from '@/lib/bggTime'
import { calendarGame, datesText, gameDaysText } from '@/lib/gamePage'
import { PHASES, statusMoves, type StatusForm } from '@/lib/moderate'

/** Runs a save and shows its message (the page's `run`): `done` is said on success. */
export type Save = (call: () => Promise<unknown>, done: string) => unknown

const props = defineProps<{
  g: GameSummary
  /** The editors' view of the game (GET /api/games/:id/edit); null for everyone else. */
  edit: GameEdit | null
  thread: number
  save: Save
}>()

const editor = computed(() => props.g.you.canEdit && props.edit !== null)
const signUp = computed(() => props.g.status === 'Sign-up')
const calendar = computed(() => calendarGame(props.g))
const id = computed(() => props.g.id)

// ---------------------------------------------------------------------------
// Moderators: the current ones, minus any taken off, plus any added.

const moderators = computed<Person[]>(() => props.edit?.moderators ?? [])
const newModerator = ref<Person | null>(null)
function addModerator(list: Person[]) {
  const p = newModerator.value
  if (p && !list.some((m) => m.id === p.id)) list.push(p)
  newModerator.value = null
}
function saveModerators(list: Person[]) {
  props.save(() => setGameModerators(id.value, list.map((m) => m.id)), 'The moderators are saved.')
}

// ---------------------------------------------------------------------------
// Dates: days on BGG's clock; a Fast game also has a start time.

interface DatesForm {
  start: Date | null
  end: Date | null
  startClock: string | null
  startsWhenFull: boolean
}
const datesForm = computed<DatesForm>(() => {
  const s = props.g.startDate ? utcToBgg(props.g.startDate) : null
  return {
    start: toDate(s?.day ?? null),
    end: toDate(props.g.endDate ? utcToBgg(props.g.endDate).day : null),
    startClock: s?.clock ?? null,
    startsWhenFull: props.g.startsWhenFull,
  }
})
function saveDates(f: DatesForm) {
  const start = dayOf(f.start)
  const end = dayOf(f.end)
  const body = {
    start: start ? bggToUtc(start, props.g.speed === 'Fast' ? (f.startClock ?? '00:00') : '00:00') : null,
    end: end ? bggToUtc(end) : null,
    startsWhenFull: signUp.value && f.startsWhenFull,
  }
  props.save(() => setGameDates(id.value, body), 'The dates are saved.')
}

// ---------------------------------------------------------------------------
// Status, phase and day.

const statusForm = computed<StatusForm>(() => ({ status: props.g.status, phase: props.g.phase, day: props.g.day }))
const canMove = computed(() => statusMoves(props.g.status).length > 1)
function saveStatus(f: StatusForm) {
  const finishing = f.status === 'Finished' && props.g.status !== 'Finished'
  props.save(
    () => setGameStatus(id.value, { status: f.status as 'Sign-up' | 'In Progress' | 'Finished', phase: f.phase, day: f.day }),
    finishing ? 'The game is Finished: its roles now show to everyone. Set the winner and end date if they are missing.' : 'The status is saved.',
  )
}

// ---------------------------------------------------------------------------
// Speed and deadlines: one editor (the API takes them together).

interface DeadlinesForm {
  speed: 'Standard' | 'Fast'
  dusk: string | null
  dawn: string | null
  dayMinutes: number | null
  nightMinutes: number | null
}
const deadlinesForm = computed<DeadlinesForm>(() => ({
  speed: props.g.speed,
  dusk: props.g.dusk,
  dawn: props.g.dawn,
  dayMinutes: props.g.dayMinutes ?? 60,
  nightMinutes: props.g.nightMinutes ?? 30,
}))
const deadlinesReady = (f: DeadlinesForm) => f.speed === 'Standard' || (!!f.dayMinutes && !!f.nightMinutes)
function saveDeadlines(f: DeadlinesForm) {
  const body =
    f.speed === 'Standard'
      ? ({ speed: 'Standard', dusk: f.dusk, dawn: f.dawn } as const)
      : ({ speed: 'Fast', dayMinutes: f.dayMinutes!, nightMinutes: f.nightMinutes! } as const)
  props.save(() => setGameDeadlines(id.value, body), 'The deadlines are saved.')
}

// ---------------------------------------------------------------------------
// The other details: each sends only its own field.

const complexities = COMPLEXITIES.map((c) => ({ value: c, title: c }))
const winners = [
  { value: null, title: 'None yet' },
  { value: 'Good', title: 'Good' },
  { value: 'Evil', title: 'Evil' },
  { value: 'Other', title: 'Other' },
]
const saveMaxPlayers = (n: number | null) => props.save(() => setGameDetails(id.value, { maxPlayers: n }), 'The most players is saved.')
const saveComplexity = (c: GameSummary['complex']) => props.save(() => setGameDetails(id.value, { complexity: c }), 'The complexity is saved.')
const saveWinner = (w: 'Good' | 'Evil' | 'Other' | null) => props.save(() => setGameWinner(id.value, w), 'The winner is saved.')
const saveThread = (t: number | null) => t && props.save(() => setGameDetails(id.value, { threadId: t }), 'The BGG thread is saved.')
const saveDescription = (d: string) => props.save(() => setGameDetails(id.value, { description: d.trim() || null }), 'The description is saved.')

// ---------------------------------------------------------------------------
// Sub-threads: added and removed one at a time.

const newSub = ref<number | null>(null)
function addSub(close: () => void) {
  const t = newSub.value
  if (!t) return
  newSub.value = null
  close()
  props.save(() => addSubthread(id.value, t), 'The sub-thread is added. Open it from here to set it up.')
}
/** The sub-thread waiting for "Remove it?", or null. */
const removingSub = ref<GameSummary['subthreads'][number] | null>(null)
function removeSub() {
  const s = removingSub.value
  removingSub.value = null
  if (s) props.save(() => deleteSubthread(id.value, s.id), `${s.title} is removed.`)
}
</script>

<template>
  <v-table class="details">
    <tbody>
      <tr>
        <th>
          Moderator
          <FieldEditor v-if="editor" what="the moderators" :value="moderators.map((m) => ({ ...m }))" width="380" @save="saveModerators">
            <template #default="{ model }">
              <v-list density="compact" class="py-0 mb-2">
                <v-list-item v-for="(m, i) in model.value" :key="m.id" :title="m.name">
                  <template #append>
                    <v-btn
                      :icon="mdiClose"
                      size="x-small"
                      variant="text"
                      :aria-label="`Remove ${m.name} as a moderator`"
                      :disabled="model.value.length === 1"
                      @click="model.value.splice(i, 1)"
                    />
                  </template>
                </v-list-item>
              </v-list>
              <div class="d-flex ga-2 align-start">
                <PlayerPicker v-model="newModerator" label="Add a moderator" class="flex-grow-1" />
                <v-btn color="primary" height="40" :disabled="!newModerator" @click="addModerator(model.value)">Add</v-btn>
              </div>
              <p class="text-caption mt-2 mb-0">A new moderator joins every chat room of the game. A game always keeps at least one.</p>
            </template>
          </FieldEditor>
        </th>
        <td>
          <template v-for="(m, i) in g.moderators" :key="m.id">
            <template v-if="i">, </template>
            <router-link :to="playerUrl(m.name)">{{ m.name }}</router-link>{{ ' ' }}<router-link :to="postsUrl(thread, m.name)">({{ m.posts }} posts)</router-link>
          </template>
        </td>
      </tr>

      <tr v-if="!g.parent">
        <th>
          Dates
          <FieldEditor v-if="editor" what="the dates" :value="datesForm" @save="saveDates">
            <template #default="{ model }">
              <v-checkbox v-if="signUp" v-model="model.value.startsWhenFull" label="Starts when full" class="mb-1" />
              <v-date-input v-model="model.value.start" label="Start (BGG day)" :disabled="signUp && model.value.startsWhenFull" prepend-icon="" />
              <v-time-input
                v-if="g.speed === 'Fast'"
                v-model="model.value.startClock"
                label="Start time (BGG)"
                format="ampm"
                prepend-icon=""
                :disabled="signUp && model.value.startsWhenFull"
              />
              <v-date-input v-model="model.value.end" label="End (BGG day)" :min="model.value.start ?? undefined" clearable prepend-icon="" />
            </template>
          </FieldEditor>
        </th>
        <td>
          <div class="d-flex align-center flex-wrap ga-2">
            {{ datesText(g) }}
            <v-spacer />
            <CalendarLinks v-if="calendar" :game="calendar" />
          </div>
        </td>
      </tr>

      <tr>
        <th>
          Status
          <FieldEditor v-if="editor && canMove && !g.parent" what="the status" :value="statusForm" @save="saveStatus">
            <template #default="{ model }">
              <v-select
                v-model="model.value.status"
                :items="statusMoves(g.status)"
                label="Status"
                hint="Sign-up → In Progress → Finished; a Finished game can go back to In Progress to correct a mistake."
                persistent-hint
                class="mb-3"
              />
              <div v-if="model.value.status === 'In Progress'" class="d-flex ga-2">
                <v-select v-model="model.value.phase" :items="PHASES" label="Phase" />
                <v-number-input v-model="model.value.day" label="Day" :min="0" :max="999" control-variant="split" />
              </div>
              <p v-if="model.value.status === 'Finished' && g.status !== 'Finished'" class="text-caption mt-2 mb-0">
                Finishing the game shows every role, team and comment to everyone.
              </p>
            </template>
          </FieldEditor>
        </th>
        <td>
          {{ g.status }}<template v-if="g.status !== 'Sign-up'"> - {{ g.phase }} {{ g.day }}</template>
          <template v-if="g.parent">
            of <router-link v-if="g.parent.threadId" :to="`/game/${g.parent.threadId}`">{{ g.parent.title }}</router-link><template v-else>{{ g.parent.title }}</template>
          </template>
        </td>
      </tr>

      <tr>
        <th>Speed</th>
        <td>{{ g.speed }}</td>
      </tr>
      <tr>
        <th>
          Deadlines
          <FieldEditor v-if="editor && !g.parent" what="the speed and deadlines" :value="deadlinesForm" :valid="deadlinesReady" @save="saveDeadlines">
            <template #default="{ model }">
              <v-btn-toggle v-model="model.value.speed" mandatory divided border color="primary" density="comfortable" class="mb-3">
                <v-btn value="Standard">Standard</v-btn>
                <v-btn value="Fast">Fast</v-btn>
              </v-btn-toggle>
              <template v-if="model.value.speed === 'Standard'">
                <v-time-input v-model="model.value.dusk" label="Dusk (BGG time)" format="ampm" prepend-icon="" />
                <v-time-input v-model="model.value.dawn" label="Dawn (BGG time)" format="ampm" prepend-icon="" />
              </template>
              <template v-else>
                <v-number-input v-model="model.value.dayMinutes" label="Day length (minutes)" :min="1" control-variant="stacked" />
                <v-number-input v-model="model.value.nightMinutes" label="Night length (minutes)" :min="1" control-variant="stacked" />
              </template>
            </template>
          </FieldEditor>
        </th>
        <td v-if="g.speed === 'Standard'">
          <div v-if="g.dusk">Dusk: {{ clock12(g.dusk) }} BGG</div>
          <div v-if="g.dawn">Dawn: {{ clock12(g.dawn) }} BGG</div>
        </td>
        <td v-else>
          <div>Day Length: {{ lengthText(g.dayMinutes) }}</div>
          <div>Night Length: {{ lengthText(g.nightMinutes) }}</div>
        </td>
      </tr>

      <tr v-if="gameDaysText(g.gameDays)">
        <th>Game Days</th>
        <td>{{ gameDaysText(g.gameDays) }}</td>
      </tr>

      <tr v-if="signUp">
        <th>
          Max Players
          <FieldEditor v-if="editor" what="the most players" :value="g.maxPlayers" @save="saveMaxPlayers">
            <template #default="{ model }">
              <v-number-input v-model="model.value" label="Most players" :min="1" :max="500" control-variant="split" hint="Empty: no limit." persistent-hint autofocus />
            </template>
          </FieldEditor>
        </th>
        <td>{{ g.maxPlayers }}</td>
      </tr>

      <tr v-if="!g.parent">
        <th>
          Complexity
          <FieldEditor v-if="editor" what="the complexity" :value="g.complex" @save="saveComplexity">
            <template #default="{ model }">
              <v-select v-model="model.value" :items="complexities" label="Complexity" hint="Its sub-threads take it too." persistent-hint>
                <template #item="{ props: item, item: c }">
                  <v-list-item v-bind="item">
                    <template #prepend><img :src="`/images/${c.value}_small.png`" alt="" class="mr-2" /></template>
                  </v-list-item>
                </template>
                <template #selection="{ item: c }"><img :src="`/images/${c.value}_small.png`" alt="" class="mr-2" />{{ c.title }}</template>
              </v-select>
            </template>
          </FieldEditor>
        </th>
        <td>
          <template v-if="g.complex"><img :src="`/images/${g.complex}_small.png`" :alt="g.complex" class="mr-1" />{{ g.complex }}</template>
        </td>
      </tr>

      <tr v-if="!g.parent && (g.winner || editor)">
        <th>
          Winner
          <FieldEditor v-if="editor" what="the winner" :value="g.winner" @save="saveWinner">
            <template #default="{ model }">
              <v-select v-model="model.value" :items="winners" label="Winner" hint="Other: not a team game, or neither side. Say more in the description." persistent-hint />
            </template>
          </FieldEditor>
        </th>
        <td>{{ g.winner }}</td>
      </tr>

      <tr v-if="editor">
        <th>
          BGG Thread
          <FieldEditor what="the BGG thread" :value="g.threadId" @save="saveThread">
            <template #default="{ model }">
              <v-number-input v-model="model.value" label="BGG thread number" :min="1" control-variant="hidden" autofocus />
              <p class="text-caption mt-2 mb-0">
                Change it only if the game moved to a new thread. Cassandra checks it on BGG, and the page's address changes with it.
              </p>
            </template>
          </FieldEditor>
        </th>
        <td>
          <a v-if="g.threadId" :href="`https://boardgamegeek.com/thread/${g.threadId}`">{{ g.threadId }}</a>
        </td>
      </tr>

      <tr v-if="!g.parent && (g.subthreads.length || editor)">
        <th>
          Sub-Threads
          <FieldEditor v-if="editor" what="the sub-threads" :value="null" title="Add a sub-thread" ok-text="Done" allow-pristine width="360">
            <template #default="{ close }">
              <div class="d-flex ga-2 align-start">
                <v-number-input v-model="newSub" label="BGG thread number" :min="1" control-variant="hidden" class="flex-grow-1" autofocus />
                <v-btn color="primary" height="40" :disabled="!newSub" @click="addSub(close)">Add</v-btn>
              </div>
              <p class="text-caption mt-2 mb-0">For a team's own thread. It takes this game's moderators and complexity; open it from here to set the rest.</p>
            </template>
          </FieldEditor>
        </th>
        <td>
          <div v-for="s in g.subthreads" :key="s.id" class="d-flex align-center">
            <router-link v-if="s.threadId" :to="`/game/${s.threadId}`">{{ s.title }}</router-link><template v-else>{{ s.title }}</template>
            <v-btn v-if="editor" :icon="mdiClose" size="x-small" variant="text" :aria-label="`Remove ${s.title}`" @click="removingSub = s" />
          </div>
        </td>
      </tr>

      <tr>
        <th>
          Description
          <FieldEditor v-if="editor" what="the description" :value="g.description ?? ''" width="480" @save="saveDescription">
            <template #default="{ model }">
              <v-textarea v-model="model.value" label="Description" rows="4" auto-grow max-rows="14" hint="Links are kept; other markup is removed." persistent-hint autofocus />
            </template>
          </FieldEditor>
        </th>
        <!-- Cleaned on the server (safeHtml: links only). -->
        <td class="description" v-html="g.description ?? ''" />
      </tr>
    </tbody>
  </v-table>

  <v-dialog :model-value="removingSub !== null" max-width="440" @update:model-value="(v: boolean) => !v && (removingSub = null)">
    <v-card v-if="removingSub" title="Remove this sub-thread?">
      <v-card-text>
        {{ removingSub.title }} is deleted from Cassandra with everything in it: its posts, votes and chat. Do this only if it was added by
        mistake.
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="removingSub = null">Cancel</v-btn>
        <v-btn color="error" variant="flat" @click="removeSub">Remove</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.details th {
  text-align: left;
  vertical-align: top;
  white-space: nowrap;
  width: 1%;
}
.description {
  white-space: pre-line;
}
</style>
