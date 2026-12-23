<!-- The game page's details: a two-column v-table of labels and values (the old
     forum_table), with an anchored editor (FieldEditor) on each field an editor may
     change. All the inputs are Vuetify's. -->
<script setup lang="ts">
import { mdiClose } from '@mdi/js'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import CalendarLinks from '@/components/CalendarLinks.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import type { CalendarGame } from '@/lib/calendar'
import { COMPLEXITIES, type Complexity } from '@/lib/frontPage'
import { playerUrl, postsUrl, type GameData } from '@/lib/game'
import { PHASES, statusChoices, toDate, type GameEdits, type DatesForm, type DeadlinesForm, type StatusForm } from '@/lib/gameEdits'
import type { GameViewer } from '@/lib/gameViewer'

const props = defineProps<{ data: GameData; view: GameViewer; thread: string; edits: GameEdits }>()

const game = computed(() => props.data.game)
const view = props.view
const users = computed(() => props.data.users.filter((u) => u))

const signUp = computed(() => view.status.value === 'Sign-up')

const dates = computed(() => {
  const g = game.value
  if (view.status.value === 'Sign-up' && g.swf === 'Yes') return 'Starts When Full'
  return `${g.start ?? '?'} to ${g.end ?? '?'}`
})

/** The game's dates for the calendar links; none until it has real dates (not "Starts When Full"). */
const calendarGame = computed<CalendarGame | null>(() => {
  const g = game.value
  if (!g.start_day || !g.end_day_after || dates.value === 'Starts When Full') return null
  return { title: g.title, thread_id: g.thread_id, start_day: g.start_day, end_day_after: g.end_day_after }
})

// What each editor starts from (FieldEditor copies it when it opens).
const moderators = computed(() => props.data.moderators.map((m) => m.name))
const datesForm = computed<DatesForm>(() => ({
  start: toDate(game.value.start_day),
  end: toDate(game.value.end_day),
  swf: game.value.swf === 'Yes',
  time: game.value.start_time,
}))
// From the status the page shows: the mockup can show a finished game "as if In Progress".
const shownStatus = computed(() => view.status.value ?? game.value.status)
const statusForm = computed<StatusForm>(() => ({ status: shownStatus.value, phase: game.value.phase, day: game.value.day }))
const route = useRoute()
const router = useRouter()
function saveStatus(f: StatusForm) {
  props.edits.status(f)
  // Drop the mockup's "as if In Progress", so the page shows the status just saved.
  if (route.query.status) router.replace({ query: { ...route.query, status: undefined } })
}
const deadlinesForm = computed<DeadlinesForm>(() => ({
  dusk: game.value.dusk,
  dawn: game.value.dawn,
  dayLength: game.value.day_length,
  nightLength: game.value.night_length,
}))
const subThreads = computed(() => props.data.sub_threads.map((s) => s.thread_id))
const subTitle = (id: number) => props.data.sub_threads.find((s) => s.thread_id === id)?.title ?? `BGG thread ${id}`
const newSub = ref<number | null>(null)
function addSub(ids: number[]) {
  if (newSub.value && !ids.includes(newSub.value)) ids.push(newSub.value)
  newSub.value = null
}

const complexities = COMPLEXITIES.map((c) => ({ value: c as Complexity | null, title: c }))
const winners = ['', 'Good', 'Evil', 'Other']
</script>

<template>
  <v-table class="details">
    <tbody>
      <tr>
        <th>
          Moderator
          <FieldEditor v-if="view.edit.value" what="the moderators" :value="moderators" @save="edits.moderators">
            <template #default="{ model }">
              <v-autocomplete
                v-model="model.value"
                :items="users"
                label="Moderators"
                multiple
                chips
                closable-chips
                autofocus
                :rules="[(v: string[]) => v.length > 0 || 'A game needs a moderator']"
              />
            </template>
          </FieldEditor>
        </th>
        <td>
          <template v-for="(m, i) in data.moderators" :key="m.name">
            <template v-if="i">, </template>
            <a :href="playerUrl(m.name)">{{ m.name }}</a>{{ ' ' }}<a :href="postsUrl(thread, m.name)">({{ m.posts }} posts)</a>
          </template>
        </td>
      </tr>
      <tr v-if="!data.parent">
        <th>
          Dates
          <FieldEditor v-if="view.edit.value" what="the dates" :value="datesForm" @save="edits.dates">
            <template #default="{ model }">
              <!-- "Starts when full" only means something during sign-up; after that the game has real dates. -->
              <v-checkbox v-if="signUp" v-model="model.value.swf" label="Starts when full" class="mb-1" />
              <v-date-input v-model="model.value.start" label="Start" :disabled="signUp && model.value.swf" prepend-icon="" />
              <v-date-input v-model="model.value.end" label="End" :disabled="signUp && model.value.swf" :min="model.value.start ?? undefined" prepend-icon="" />
              <v-time-input
                v-if="game.deadline_speed === 'Fast'"
                v-model="model.value.time"
                label="Start time (BGG)"
                format="ampm"
                prepend-icon=""
                :disabled="signUp && model.value.swf"
              />
            </template>
          </FieldEditor>
        </th>
        <td>
          <div class="d-flex align-center flex-wrap ga-2">
            {{ dates }}
            <v-spacer />
            <CalendarLinks v-if="calendarGame" :game="calendarGame" />
          </div>
        </td>
      </tr>
      <tr>
        <th>
          Status
          <FieldEditor v-if="view.edit.value" what="the status" :value="statusForm" @save="saveStatus">
            <template #default="{ model }">
              <v-select v-model="model.value.status" :items="statusChoices(shownStatus)" label="Status" hint="A game's status only moves forward." persistent-hint class="mb-3" />
              <div v-if="model.value.status === 'In Progress'" class="d-flex ga-2">
                <v-select v-model="model.value.phase" :items="PHASES" label="Phase" />
                <v-number-input v-model="model.value.day" label="Day" :min="0" control-variant="split" />
              </div>
            </template>
          </FieldEditor>
        </th>
        <td>
          {{ view.status.value }} - {{ game.phase }} {{ game.day }}
          <template v-if="data.parent">
            of <router-link :to="`/game/${data.parent.thread_id}`">{{ data.parent.title }}</router-link>
          </template>
        </td>
      </tr>
      <tr>
        <th>
          Speed
          <FieldEditor v-if="view.edit.value" what="the speed" :value="game.deadline_speed" @save="edits.speed">
            <template #default="{ model }">
              <v-btn-toggle v-model="model.value" mandatory divided border color="primary" density="comfortable">
                <v-btn value="Standard">Standard</v-btn>
                <v-btn value="Fast">Fast</v-btn>
              </v-btn-toggle>
              <p class="text-caption mt-2">Standard games have a dusk and dawn each day; fast games have set day and night lengths.</p>
            </template>
          </FieldEditor>
        </th>
        <td>{{ game.deadline_speed }}</td>
      </tr>
      <tr>
        <th>
          Deadlines
          <FieldEditor v-if="view.edit.value" what="the deadlines" :value="deadlinesForm" @save="edits.deadlines">
            <template #default="{ model }">
              <template v-if="game.deadline_speed === 'Standard'">
                <v-time-input v-model="model.value.dusk" label="Dusk (BGG time)" format="ampm" prepend-icon="" />
                <v-time-input v-model="model.value.dawn" label="Dawn (BGG time)" format="ampm" prepend-icon="" />
              </template>
              <template v-else>
                <v-time-input v-model="model.value.dayLength" label="Day length (hours:minutes)" format="24hr" prepend-icon="" />
                <v-time-input v-model="model.value.nightLength" label="Night length (hours:minutes)" format="24hr" prepend-icon="" />
              </template>
            </template>
          </FieldEditor>
        </th>
        <td v-if="game.deadline_speed === 'Standard'">
          <div v-if="game.lynch_time">Dusk: {{ game.lynch_time }} BGG</div>
          <div v-if="game.na_deadline">Dawn: {{ game.na_deadline }} BGG</div>
        </td>
        <td v-else>
          <div>Day Length: {{ game.day_length }}</div>
          <div>Night Length: {{ game.night_length }}</div>
        </td>
      </tr>
      <tr v-if="data.game_days">
        <th>Game Days</th>
        <td>{{ data.game_days }}</td>
      </tr>
      <tr v-if="view.status.value === 'Sign-up'">
        <th>
          Max Players
          <FieldEditor v-if="view.edit.value" what="the most players" :value="game.max_players" @save="edits.maxPlayers">
            <template #default="{ model }">
              <v-number-input v-model="model.value" label="Most players" :min="1" control-variant="split" autofocus />
            </template>
          </FieldEditor>
        </th>
        <td>{{ game.max_players }}</td>
      </tr>
      <tr v-if="!data.parent">
        <th>
          Complexity
          <FieldEditor v-if="view.edit.value" what="the complexity" :value="game.complex" @save="edits.complexity">
            <template #default="{ model }">
              <v-select v-model="model.value" :items="complexities" label="Complexity" clearable>
                <template #item="{ props: item, item: c }">
                  <v-list-item v-bind="item">
                    <template #prepend><img :src="`/images/${c.value}_small.png`" alt="" class="mr-2" /></template>
                  </v-list-item>
                </template>
                <template #selection="{ item: c }">
                  <img :src="`/images/${c.value}_small.png`" alt="" class="mr-2" />{{ c.title }}
                </template>
              </v-select>
            </template>
          </FieldEditor>
        </th>
        <td>
          <template v-if="game.complex">
            <img :src="`/images/${game.complex}_small.png`" :alt="game.complex" class="mr-1" />{{ game.complex }}
          </template>
        </td>
      </tr>
      <tr v-if="!data.parent && view.showsWinner.value">
        <th>
          Winner
          <FieldEditor v-if="view.edit.value" what="the winner" :value="game.winner ?? ''" @save="edits.winner">
            <template #default="{ model }">
              <v-btn-toggle v-model="model.value" mandatory divided border color="primary" density="comfortable">
                <v-btn v-for="w in winners" :key="w" :value="w">{{ w || 'None yet' }}</v-btn>
              </v-btn-toggle>
            </template>
          </FieldEditor>
        </th>
        <td>{{ game.winner }}</td>
      </tr>
      <tr v-if="view.edit.value">
        <th>
          BGG Thread id
          <FieldEditor what="the BGG thread" :value="game.thread_id" @save="edits.threadId">
            <template #default="{ model }">
              <v-number-input
                v-model="model.value"
                label="BGG thread id"
                :min="1"
                control-variant="hidden"
                hint="The number in the thread's address: boardgamegeek.com/thread/…"
                persistent-hint
                autofocus
              />
            </template>
          </FieldEditor>
        </th>
        <td>{{ game.thread_id }}</td>
      </tr>
      <tr v-if="!data.parent && (data.sub_threads.length || view.edit.value)">
        <th>
          Sub-Threads
          <FieldEditor v-if="view.edit.value" what="the sub-threads" :value="subThreads" width="400" @save="edits.subThreads">
            <template #default="{ model }">
              <v-list v-if="model.value.length" density="compact" class="py-0 mb-2">
                <v-list-item v-for="(id, i) in model.value" :key="id" :title="subTitle(id)" :subtitle="`Thread ${id}`">
                  <template #append>
                    <v-btn :icon="mdiClose" size="x-small" variant="text" :aria-label="`Remove ${subTitle(id)}`" @click="model.value.splice(i, 1)" />
                  </template>
                </v-list-item>
              </v-list>
              <p v-else class="text-caption mb-2">No sub-threads yet.</p>
              <v-number-input v-model="newSub" label="Add a sub-thread by its BGG thread id" :min="1" control-variant="hidden" @keydown.enter="addSub(model.value)">
                <template #append-inner>
                  <v-btn size="small" variant="text" color="primary" :disabled="!newSub" @click="addSub(model.value)">Add</v-btn>
                </template>
              </v-number-input>
            </template>
          </FieldEditor>
        </th>
        <td>
          <div v-for="s in data.sub_threads" :key="s.thread_id">
            <router-link :to="`/game/${s.thread_id}`">{{ s.title }}</router-link>
          </div>
        </td>
      </tr>
      <tr>
        <th>
          Description
          <FieldEditor v-if="view.edit.value" what="the description" :value="game.description ?? ''" width="480" @save="edits.description">
            <template #default="{ model }">
              <v-textarea v-model="model.value" label="Description" rows="5" auto-grow max-rows="14" counter autofocus />
            </template>
          </FieldEditor>
        </th>
        <!-- Shown as text: the old page printed it as raw HTML (see the inventory). -->
        <td class="description">{{ game.description }}</td>
      </tr>
    </tbody>
  </v-table>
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
