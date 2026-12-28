<!-- Automod games (/admin/automod, step 10; the old admin/automod_running.php and
     automod_post.php on one page). Level 1. Each automod game still going: its
     template, where it is, the next deadline (BGG time), the post it waits for, and its
     latest log lines (open a row to read them). A game stopped on a post BGG may or may
     not have got is resumed here: with the post's article id if it is in the thread,
     or left empty to post it again. Under the list, a message Cassandra posts in every
     automod game still going (the old page posted as the admin). -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { AmAdminGames } from 'cassy-shared/api'
import { amAdminGames, amAdminPost, amAdminResume } from 'cassy-shared/client'
import { ref, watchEffect } from 'vue'
import BbcodePreview from '@/components/BbcodePreview.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import LoadState from '@/components/LoadState.vue'
import { useSaveAction } from '@/composables/useSaveAction'
import { amLinks } from '@/lib/automod'
import { utcToBgg } from '@/lib/bggTime'

watchEffect(() => (document.title = 'Automod Games'))
const links = amLinks
const games = useQuery({ key: ['automod', 'admin'], query: amAdminGames })
const saver = useSaveAction(() => [['automod', 'admin']])
const open = ref(new Set<number>())
const toggle = (id: number) => {
  const s = new Set(open.value)
  if (s.has(id)) s.delete(id)
  else s.add(id)
  open.value = s
}

type Game = AmAdminGames[number]
/** A UTC time as BGG's clock shows it: "12/27 4:01 PM". */
function bggTime(iso: string | null): string {
  if (!iso) return ''
  const { day, clock } = utcToBgg(iso)
  const [h, m] = clock.split(':').map(Number) as [number, number]
  return `${day.slice(5).replace('-', '/')} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
function waitText(g: Game): string {
  const w = g.wait
  if (!w) return ''
  if (w.gaveUpAt) return `${w.kind}: BGG refused it${w.error ? ` (${w.error})` : ''}`
  if (w.unknown) return `${w.kind}: sent, but BGG didn't answer${w.error ? ` (${w.error})` : ''}`
  return w.sentAt ? `${w.kind}: sent` : `${w.kind}: waiting to be sent`
}
const resume = (g: Game, postId: number | null) =>
  saver.run(() => amAdminResume(g.id, postId), postId ? `${g.title} resumes with article ${postId}.` : `${g.title}: the post will be sent again.`)

const message = ref('')
async function postToAll() {
  let games: number | null = null
  await saver.run(async () => (games = (await amAdminPost(message.value)).games), 'Posted.')
  if (games !== null) {
    saver.notice.value = { text: `Cassandra is posting it in ${games} ${games === 1 ? 'game' : 'games'}.`, error: false }
    message.value = ''
  }
}
</script>

<template>
  <h1 class="mb-1">Automod Games</h1>
  <p class="mb-2"><router-link to="/admin">Admin Index Page</router-link> · <router-link :to="links.list">Automod Templates</router-link></p>
  <p class="mb-3 intro">The automod games still going. A game marked <strong>stopped</strong> waits on a post BGG may or may not have: look in the thread, then resume it.</p>

  <LoadState :ready="!!games.data.value" :error="games.error.value" />
  <template v-if="games.data.value">
    <div class="panel-title">Games ({{ games.data.value.length }})</div>
    <v-table class="classic-table mb-4" density="compact">
      <thead>
        <tr>
          <th>Game</th>
          <th>Template</th>
          <th>Where</th>
          <th>Next deadline (BGG)</th>
          <th>Waiting for</th>
          <th />
        </tr>
      </thead>
      <tbody>
        <tr v-if="!games.data.value.length"><td colspan="6">No automod game is going.</td></tr>
        <template v-for="g in games.data.value" :key="g.id">
          <tr :class="{ stuck: g.stuck }">
            <td>
              <router-link v-if="g.threadId" :to="`/game/${g.threadId}`">{{ g.title }}</router-link>
              <span v-else>{{ g.title }} <span class="note">(no thread yet)</span></span>
            </td>
            <td><router-link :to="links.template(g.template.id)">{{ g.template.name }}</router-link></td>
            <td class="nowrap">{{ g.status }}{{ g.status === 'In Progress' ? `, ${g.phase === 'day' ? 'Day' : 'Night'} ${g.day}` : '' }}</td>
            <td class="nowrap">{{ bggTime(g.deadline) }}</td>
            <td>
              <strong v-if="g.stuck" class="stopped">Stopped. </strong>{{ waitText(g) }}
              <FieldEditor
                v-if="g.stuck"
                :what="`resume ${g.title}`"
                :title="`Resume ${g.title}`"
                :value="null as number | null"
                ok-text="Resume"
                allow-pristine
                width="360"
                location="bottom end"
                @save="(v: number | null) => resume(g, v)"
              >
                <template #activator="{ props: menu }"><a href="#" class="ml-1" v-bind="menu" @click.prevent>[resume]</a></template>
                <template #default="{ model }">
                  <p class="text-body-2 mb-2">If the post is in the thread, give its article id (the number after "article/" in its link). Leave it empty to post it again.</p>
                  <v-number-input v-model="model.value" label="Article id (optional)" :min="1" control-variant="hidden" clearable />
                </template>
              </FieldEditor>
            </td>
            <td class="nowrap"><a href="#" @click.prevent="toggle(g.id)">{{ open.has(g.id) ? 'hide log' : `log (${g.log.length})` }}</a></td>
          </tr>
          <tr v-if="open.has(g.id)">
            <td colspan="6" class="log">
              <div v-for="(l, i) in g.log" :key="i"><span class="note nowrap">{{ bggTime(l.at) }}</span> <strong>{{ l.step }}</strong>: {{ l.message }}</div>
            </td>
          </tr>
        </template>
      </tbody>
    </v-table>
  </template>

  <div class="panel-title">Post to every automod game</div>
  <div class="box">
    <v-row density="compact">
      <v-col cols="12" md="6">
        <div class="note mb-1">Message (BBCode), posted by Cassandra</div>
        <v-textarea v-model="message" variant="outlined" density="compact" rows="5" auto-grow counter="10000" maxlength="10000" aria-label="Message (BBCode), posted by Cassandra" />
      </v-col>
      <v-col cols="12" md="6">
        <div class="note mb-1">Preview</div>
        <div class="preview"><BbcodePreview v-if="message.trim()" :text="message" /></div>
      </v-col>
    </v-row>
    <div class="d-flex">
      <v-spacer />
      <FieldEditor what="post" title="Post it in every automod game still going?" :value="null" ok-text="Post it" allow-pristine width="340" location="top start" @save="postToAll">
        <template #activator="{ props: menu }"><v-btn v-bind="menu" size="small" color="primary" variant="flat" :disabled="!message.trim()">Post to every game</v-btn></template>
        <template #default><p class="text-body-2">Cassandra posts it in each game's thread. It can't be taken back from here.</p></template>
      </FieldEditor>
    </div>
  </div>

  <v-snackbar :model-value="saver.notice.value !== null" :color="saver.notice.value?.error ? 'error' : undefined" timeout="5000" @update:model-value="(v: boolean) => !v && (saver.notice.value = null)">
    {{ saver.notice.value?.text }}
  </v-snackbar>
</template>

<style scoped>
.intro {
  max-width: 720px;
}
.box {
  border: 1px solid #8888ff;
  padding: 6px 10px;
  background: rgb(var(--v-theme-table-cell));
}
.note {
  color: #555;
  font-size: 11px;
}
.nowrap {
  white-space: nowrap;
}
.stopped {
  color: #b00020;
}
tr.stuck > td {
  background: #fff3f3 !important;
}
.log {
  font-size: 11px;
  padding: 4px 12px !important;
}
.preview {
  border: 1px solid #ccd;
  background: #fff;
  padding: 6px 8px;
  min-height: 112px;
}
</style>
