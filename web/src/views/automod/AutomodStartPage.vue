<!-- Start an automod game (/automod/new, step 10; the old automod/new.php): a new game
     in Sign-up that Cassandra moderates, from a template you may start (Active, or Test
     for its owner and admins). The thread number is optional: left empty, Cassandra
     makes the thread herself. Times are typed on BGG's clock and sent in UTC. Limits
     (Todd, 2026-12-26; am_game_create): two automod games of yours in sign-up at a time,
     five started in any 30 days, twenty in sign-up on the whole site (admins exempt); the
     server refuses with its own message, shown on the form. The chosen template's flavor
     text links to its page. Login required. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { AmGameCreate } from 'cassy-shared/api'
import { amGameCreate, amStartable, ApiError } from 'cassy-shared/client'
import { computed, reactive, ref, watchEffect } from 'vue'
import LoadState from '@/components/LoadState.vue'
import { amLinks } from '@/lib/automod'
import { bggToday, bggToUtc, dayOf, toDate } from '@/lib/bggTime'

watchEffect(() => (document.title = 'Start an Automod Game'))
const links = amLinks
const startable = useQuery({ key: ['automod', 'startable'], query: amStartable })

const f = reactive({
  templateId: null as number | null,
  title: '',
  threadId: null as number | null,
  tieBreak: 'lhlv' as 'lhv' | 'lhlv',
  speed: 'Standard' as 'Standard' | 'Fast',
  dusk: '16:00',
  dawn: '08:00',
  dayMinutes: 60,
  nightMinutes: 30,
  startsWhenFull: true,
  startDay: bggToday() as string | null,
  startClock: '20:00',
  weekends: true,
})
const startDate = computed({ get: () => toDate(f.startDay), set: (d: Date | null) => (f.startDay = dayOf(d)) })
// Active templates first, then Test ones (the server sends each group by name); a Test one wears a small tag.
const templates = computed(() =>
  [...(startable.data.value ?? [])]
    .sort((a, b) => Number(a.mode === 'Test') - Number(b.mode === 'Test'))
    .map((t) => ({ value: t.id, title: `${t.name} (${t.players} players, by ${t.ownerName})`, test: t.mode === 'Test' })),
)
const chosen = computed(() => startable.data.value?.find((t) => t.id === f.templateId) ?? null)
const ready = computed(
  () =>
    !!f.templateId &&
    f.title.trim() !== '' &&
    (f.startsWhenFull || !!f.startDay) &&
    (f.speed === 'Standard' ? f.dusk !== f.dawn : f.dayMinutes > 0 && f.nightMinutes > 0),
)

const threadError = ref<string | null>(null)
const formError = ref<string | null>(null)
const busy = ref(false)
const made = ref<{ threadId: number | null } | null>(null)

function body(): AmGameCreate {
  return {
    templateId: f.templateId!,
    title: f.title,
    threadId: f.threadId || null,
    tieBreak: f.tieBreak,
    deadlines: f.speed === 'Standard' ? { speed: 'Standard', dusk: f.dusk, dawn: f.dawn } : { speed: 'Fast', dayMinutes: f.dayMinutes, nightMinutes: f.nightMinutes },
    startsWhenFull: f.startsWhenFull,
    start: f.startsWhenFull || !f.startDay ? null : bggToUtc(f.startDay, f.speed === 'Fast' ? f.startClock : '00:00'),
    weekends: f.weekends,
  }
}
async function submit() {
  threadError.value = formError.value = null
  busy.value = true
  try {
    await amGameCreate(body())
    made.value = { threadId: f.threadId || null }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    if (e instanceof ApiError && (e.code === 'bad_thread' || e.code === 'thread_in_use')) threadError.value = message
    else formError.value = message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <p class="mb-1"><router-link :to="links.list">Automod Templates</router-link></p>
  <h1 class="mb-2">Start an Automod Game</h1>

  <v-alert v-if="made" type="success" variant="tonal" class="form mb-4">
    <p>Your game is in sign-up. Cassandra moderates it from here.</p>
    <p v-if="made.threadId">Cassandra is posting the rules and the player list in <router-link :to="`/game/${made.threadId}`">its thread</router-link>.</p>
    <p v-else>Cassandra is making its thread on BGG; it shows in the front page's sign-up list within a minute or two.</p>
    <p class="mt-2"><a href="#" @click.prevent="made = null">Start another</a></p>
  </v-alert>

  <template v-else>
    <p class="form mb-3">
      Cassandra moderates the game by herself: she posts the rules, counts votes, carries out night orders and posts each dawn and
      dusk. You can have two automod games in sign-up at a time, and start up to five in any 30 days.
    </p>
    <LoadState :ready="!!startable.data.value" :error="startable.error.value" />
    <v-form v-if="startable.data.value" class="form" @submit.prevent="ready && submit()">
      <v-defaults-provider
        :defaults="{
          VTextField: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
          VSelect: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
          VNumberInput: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
          VDateInput: { variant: 'outlined', density: 'compact', hideDetails: 'auto', prependIcon: '' },
          VTimeInput: { variant: 'outlined', density: 'compact', hideDetails: 'auto', prependIcon: '' },
        }"
      >
        <v-table class="form-table">
          <tbody>
            <tr>
              <th>Template</th>
              <td>
                <v-select v-model="f.templateId" :items="templates" placeholder="Choose a template">
                  <template #item="{ item, props }">
                    <v-list-item v-bind="props">
                      <template v-if="item.test" #append><v-chip size="x-small" label>Test</v-chip></template>
                    </v-list-item>
                  </template>
                  <template #selection="{ item }">
                    {{ item.title }}<v-chip v-if="item.test" size="x-small" label class="ml-2">Test</v-chip>
                  </template>
                </v-select>
                <router-link v-if="chosen?.description" :to="links.template(chosen.id)" class="description d-block mt-1" v-html="chosen.description" />
              </td>
            </tr>
            <tr>
              <th><label for="am-title">Game Name</label></th>
              <td><v-text-field id="am-title" v-model="f.title" prefix="Auto-mod:" maxlength="189" counter="189" /></td>
            </tr>
            <tr>
              <th><label for="am-thread">BGG Thread ID</label></th>
              <td>
                <v-number-input
                  id="am-thread"
                  v-model="f.threadId"
                  :min="1"
                  control-variant="hidden"
                  clearable
                  :error-messages="threadError ?? undefined"
                  hint="Optional. Leave it empty and Cassandra makes the thread herself; or make it on BGG first and give its number."
                  persistent-hint
                  @update:model-value="threadError = null"
                />
              </td>
            </tr>
            <tr>
              <th>Tie Break</th>
              <td>
                <v-radio-group v-model="f.tieBreak" density="compact" hide-details>
                  <v-radio value="lhlv" label="Longest held last vote: the tied player whose last vote has stood longest" />
                  <v-radio value="lhv" label="Longest held vote: the tied player who has held any vote longest" />
                </v-radio-group>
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
              <th>Deadlines</th>
              <td>
                <div v-if="f.speed === 'Standard'" class="d-flex ga-2">
                  <v-time-input v-model="f.dusk" label="Dusk (BGG time)" format="ampm" />
                  <v-time-input v-model="f.dawn" label="Dawn (BGG time)" format="ampm" :error-messages="f.dusk === f.dawn ? 'Dusk and dawn need different times.' : undefined" />
                </div>
                <div v-else class="d-flex ga-2">
                  <v-number-input v-model="f.dayMinutes" label="Day (minutes)" :min="1" control-variant="stacked" />
                  <v-number-input v-model="f.nightMinutes" label="Night (minutes)" :min="1" control-variant="stacked" />
                </div>
                <v-checkbox v-model="f.weekends" label="Deadlines may fall on Saturday and Sunday" density="compact" hide-details />
              </td>
            </tr>
            <tr>
              <th>Start</th>
              <td>
                <v-checkbox v-model="f.startsWhenFull" label="As soon as the game is full" density="compact" hide-details />
                <div v-if="!f.startsWhenFull" class="d-flex ga-2 mt-1">
                  <v-date-input v-model="startDate" label="Not before (BGG day)" :min="new Date()" />
                  <v-time-input v-if="f.speed === 'Fast'" v-model="f.startClock" label="Time (BGG)" format="ampm" />
                </div>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-defaults-provider>
      <v-alert v-if="formError" type="error" variant="tonal" density="compact" class="mt-3">{{ formError }}</v-alert>
      <div class="d-flex mt-3">
        <v-spacer />
        <v-btn type="submit" color="primary" variant="flat" :disabled="!ready" :loading="busy">Start the Game</v-btn>
      </div>
    </v-form>
  </template>
</template>

<style scoped>
.form {
  max-width: 680px;
}
.form-table th {
  text-align: right;
  vertical-align: top;
  padding-top: 12px !important;
  width: 130px;
  white-space: nowrap;
}
.form-table td {
  padding-top: 6px !important;
  padding-bottom: 6px !important;
}
.description {
  font-size: 11px;
}
.description :deep(p) {
  margin: 0;
}
</style>
