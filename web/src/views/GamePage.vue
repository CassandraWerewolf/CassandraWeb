<!-- The game page (/game/:thread, the old show_game_stats.php) on real data (step
     7.2): the game's details, sign-up, your own comments, links to the tally, vote log,
     chat and thread, the players table (with your private notes while you play), Wolfy
     Awards, non-players who posted, the chat archive and the game's time zone chart.
     What each viewer sees is decided on the server (roles, aliases and comments come
     back empty when hidden). The players' own actions (sign up, confirm, leave, ask for
     or step into a replacement, comments, notes) call the API; the moderator tools come
     with step 7.4 (their mockup is /mockup/game/:thread in development). Login
     required, as the old page. -->
<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { ApiError } from 'cassy-shared/client'
import { askReplacement, confirmSignup, leaveSignup, replaceInSeat, saveGameComment, signUp, withdrawReplacement } from 'cassy-shared/client'
import { gameChatRoomsQuery, gameSeatsQuery, gameTimezonesQuery, keys } from 'cassy-shared/queries'
import { computed, ref } from 'vue'
import CalendarLinks from '@/components/CalendarLinks.vue'
import ClassicTable from '@/components/ClassicTable.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import LoadState from '@/components/LoadState.vue'
import NoteCell from '@/components/NoteCell.vue'
import ZoneChart from '@/components/ZoneChart.vue'
import { useGameNotes } from '@/composables/useGameNotes'
import { useThreadGame } from '@/composables/useThreadGame'
import type { Column } from '@/lib/columns'
import { articleUrl, playerUrl, postsUrl } from '@/lib/game'
import { calendarGame, datesText, gameDaysText, seatRows, showsNotes, type SeatRow } from '@/lib/gamePage'
import { clock12, lengthText } from '@/lib/frontPage'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const { thread, gameId, game, error, ready } = useThreadGame()
const id = computed(() => gameId.value ?? 0)
const loaded = computed(() => gameId.value !== null)

const seatsQ = useQuery(() => ({ ...gameSeatsQuery(id.value), enabled: loaded.value }))
const zonesQ = useQuery(() => ({ ...gameTimezonesQuery(id.value), enabled: loaded.value }))
const notes = useGameNotes(() => id.value)

const g = computed(() => game.value!)
const status = computed(() => game.value?.effectiveStatus ?? null)
const finished = computed(() => status.value === 'Finished')
const signUpOpen = computed(() => game.value?.status === 'Sign-up')

const rows = computed<SeatRow[]>(() => seatRows(seatsQ.data.value?.seats ?? [], user.id))
const otherPosters = computed(() => seatsQ.data.value?.otherPosters ?? [])

// ---------------------------------------------------------------------------
// The players table.

/** Notes (Todd, 2026-12-25): a seat holder's private notes while the game runs; read-only once Finished. */
const notesShown = computed(() => !!game.value && showsNotes(game.value, rows.value.some((r) => notes.note(r.id) !== '')))
const notesReadonly = computed(() => status.value !== 'In Progress')
/** The Repl column: in a running game, for logged-in viewers. */
const replShown = computed(() => status.value === 'In Progress' && user.loggedIn)

const columns = computed<Column<SeatRow>[]>(() => [
  ...(replShown.value ? [{ key: 'repl', title: 'Repl', shown: true, sortable: false, align: 'center' as const }] : []),
  { key: 'name', title: 'Player', shown: true, locked: true, wrap: true, sortValue: (r) => r.name.toLowerCase() },
  // The whole seat's posts, replacements included, so a replaced seat sorts by all of them.
  { key: 'posts', title: 'Posts', shown: false, align: 'end' as const },
  ...(game.value?.aliases !== 'None' ? [{ key: 'alias', title: 'Alias', shown: true }] : []),
  { key: 'roleName', title: 'Role Name', shown: true, wrap: true },
  { key: 'roleType', title: 'Role Type', shown: true },
  { key: 'team', title: 'Team', shown: true },
  { key: 'death', title: 'Death', shown: true, sortValue: (r) => r.deathOrder },
  { key: 'comment', title: 'Comment', shown: true, wrap: true },
  // Empty notes sort last.
  ...(notesShown.value
    ? [{ key: 'note', title: 'Notes', shown: true, sortValue: (r: SeatRow) => (notes.note(r.id) ? `0${notes.note(r.id).toLowerCase()}` : '1') }]
    : []),
])

const playersTitle = computed(() => {
  const gm = game.value
  if (!gm) return ''
  return signUpOpen.value ? `${rows.value.length}/${gm.maxPlayers ?? '?'}` : `${gm.seats.alive}/${gm.seats.total}`
})

// ---------------------------------------------------------------------------
// The players' own actions. Each one asks the server, then the game's data reloads;
// a refusal shows the server's words.

const queryCache = useQueryCache()
const notice = ref<{ text: string; error: boolean } | null>(null)

function refreshGame() {
  void queryCache.invalidateQueries({ key: keys.game(id.value) })
  void queryCache.invalidateQueries({ key: keys.front })
  void queryCache.invalidateQueries({ key: ['lists'] })
}

const action = useMutation({
  mutation: async (a: { run: () => Promise<unknown>; done: string }) => {
    await a.run()
    return a.done
  },
  onSuccess: (done) => {
    notice.value = { text: done, error: false }
  },
  onError: (e) => {
    notice.value = { text: e instanceof ApiError ? e.message : 'Something went wrong; try again.', error: true }
  },
  onSettled: refreshGame,
})

/** An action waiting for "are you sure?" (the old pages' confirm boxes). */
const confirming = ref<{ title: string; text: string; button: string; run: () => Promise<unknown>; done: string } | null>(null)

function doNow(run: () => Promise<unknown>, done: string) {
  action.mutate({ run, done })
}
function confirmThen(c: NonNullable<typeof confirming.value>) {
  confirming.value = c
}
function confirmed() {
  const c = confirming.value
  confirming.value = null
  if (c) action.mutate({ run: c.run, done: c.done })
}

/** Sign-up: you're in it, it has room, and you don't moderate it. */
const full = computed(() => !!game.value?.maxPlayers && rows.value.length >= game.value.maxPlayers)

function join() {
  doNow(() => signUp(id.value), "You're signed up.")
}
function confirmComing() {
  doNow(() => confirmSignup(id.value), "Thanks: you've confirmed you're coming.")
}
function leave() {
  confirmThen({
    title: 'Leave this game?',
    text: `You'll be taken off the sign-up list for ${g.value.title}.`,
    button: 'Remove me',
    run: () => leaveSignup(id.value),
    done: "You're off the sign-up list.",
  })
}
function stepIn(r: SeatRow) {
  confirmThen({
    title: `Replace ${r.name}?`,
    text: `You'll take over ${r.name}'s seat in ${g.value.title}: their role, their place in the chat rooms, and their vote today.`,
    button: 'Replace',
    run: () => replaceInSeat(id.value, r.id),
    done: `You're in ${r.name}'s seat now.`,
  })
}
function askFor(r: SeatRow) {
  confirmThen({
    title: 'Ask for a replacement?',
    text: r.holding
      ? `Cassandra will post in the thread that your seat needs a replacement, and tell the moderators.`
      : `Cassandra will post in the thread that ${r.name}'s seat needs a replacement.`,
    button: 'Ask for one',
    run: () => askReplacement(id.value, r.id),
    done: 'The replacement request is in.',
  })
}
function withdraw(r: SeatRow) {
  doNow(() => withdrawReplacement(id.value, r.id), `${r.holding ? 'Your' : `${r.name}'s`} seat no longer asks for a replacement.`)
}

// "My Comments": your own words on the seat you hold (or held), public on your games
// page once the game is Finished. Not during sign-up, as the old page.
const mySeat = computed(() => rows.value.find((r) => r.holding) ?? rows.value.find((r) => r.mine) ?? null)
const showsMyComments = computed(() => !!mySeat.value && !signUpOpen.value)
function saveComment(text: string) {
  const seat = mySeat.value
  if (seat) doNow(() => saveGameComment(id.value, { seat: seat.id, text }), 'Your comment is saved.')
}

async function saveNote(r: SeatRow, text: string) {
  try {
    await notes.setNote(r.id, text)
  } catch (e) {
    notice.value = { text: e instanceof ApiError ? e.message : "Your note couldn't be saved; try again.", error: true }
  }
}

// ---------------------------------------------------------------------------
// The rest of the page.

const nonPlayerColumns: Column<{ id: number; name: string; posts: number }>[] = [
  { key: 'name', title: 'Player', shown: true, locked: true },
  { key: 'posts', title: 'Posts', shown: true, align: 'end' },
]

/** The chat archive: a game's rooms once it's Finished, and for its editors any time. */
const archiveShown = computed(() => !!game.value && game.value.chatRooms > 0 && (finished.value || game.value.you.canEdit))
const roomsQ = useQuery(() => ({ ...gameChatRoomsQuery(id.value), enabled: archiveShown.value }))
const archiveColumns: Column<{ id: number; name: string; messages: number | null }>[] = [
  { key: 'name', title: 'Room', shown: true, locked: true },
  { key: 'messages', title: 'Messages', shown: true, align: 'end' },
]

const calendar = computed(() => (game.value ? calendarGame(game.value) : null))
</script>

<template>
  <LoadState :ready="ready" :error="error" />

  <template v-if="game">
    <h1 class="mb-3"><template v-if="g.number">{{ g.number }}) </template>{{ g.title }}</h1>

    <v-alert v-if="g.you.canEdit" type="info" variant="tonal" density="compact" class="mb-3">
      The moderator tools (editing the game and its seats) come with step 7.4.
    </v-alert>

    <v-row>
      <v-col cols="12" md="7">
        <v-table class="details">
          <tbody>
            <tr>
              <th>Moderator</th>
              <td>
                <template v-for="(m, i) in g.moderators" :key="m.id">
                  <template v-if="i">, </template>
                  <router-link :to="playerUrl(m.name)">{{ m.name }}</router-link>{{ ' ' }}<router-link :to="postsUrl(thread, m.name)">({{ m.posts }} posts)</router-link>
                </template>
              </td>
            </tr>
            <tr v-if="!g.parent">
              <th>Dates</th>
              <td>
                <div class="d-flex align-center flex-wrap ga-2">
                  {{ datesText(g) }}
                  <v-spacer />
                  <CalendarLinks v-if="calendar" :game="calendar" />
                </div>
              </td>
            </tr>
            <tr>
              <th>Status</th>
              <td>
                {{ g.status }} - {{ g.phase }} {{ g.day }}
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
              <th>Deadlines</th>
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
            <tr v-if="signUpOpen">
              <th>Max Players</th>
              <td>{{ g.maxPlayers }}</td>
            </tr>
            <tr v-if="!g.parent">
              <th>Complexity</th>
              <td>
                <template v-if="g.complex"><img :src="`/images/${g.complex}_small.png`" :alt="g.complex" class="mr-1" />{{ g.complex }}</template>
              </td>
            </tr>
            <tr v-if="!g.parent && g.winner">
              <th>Winner</th>
              <td>{{ g.winner }}</td>
            </tr>
            <tr v-if="!g.parent && g.subthreads.length">
              <th>Sub-Threads</th>
              <td>
                <div v-for="s in g.subthreads" :key="s.id">
                  <router-link v-if="s.threadId" :to="`/game/${s.threadId}`">{{ s.title }}</router-link><template v-else>{{ s.title }}</template>
                </div>
              </td>
            </tr>
            <tr>
              <th>Description</th>
              <!-- Cleaned on the server (safeHtml: links only). -->
              <td class="description" v-html="g.description ?? ''" />
            </tr>
          </tbody>
        </v-table>
      </v-col>

      <v-col cols="12" md="5">
        <!-- Sign-up (the old "Sign Me UP!!!", "Confirm" and "Remove me" links). -->
        <v-table v-if="signUpOpen && (g.you.hasSeat || !g.you.canEdit)" class="mb-4">
          <thead><tr><th class="text-center">Sign-up</th></tr></thead>
          <tbody>
            <tr>
              <td class="text-center py-2">
                <template v-if="g.you.hasSeat">
                  You're signed up for this game.
                  <div v-if="g.you.needToConfirm"><a href="#" @click.prevent="confirmComing">Confirm</a> you're still coming.</div>
                  <div><a href="#" @click.prevent="leave">Remove me</a></div>
                </template>
                <a v-else-if="!full" href="#" class="sign-up" @click.prevent="join">Sign Me UP!!!</a>
                <template v-else>This game is full.</template>
              </td>
            </tr>
          </tbody>
        </v-table>

        <v-table v-if="showsMyComments">
          <thead>
            <tr>
              <th class="text-center">
                My Comments
                <FieldEditor what="your comment" :value="mySeat?.myComment ?? ''" width="420" location="bottom end" @save="saveComment">
                  <template #default="{ model }">
                    <v-textarea v-model="model.value" label="Your comment on this game" rows="3" auto-grow max-rows="10" counter="2000" maxlength="2000" autofocus />
                  </template>
                </FieldEditor>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="text-center">
                The comments you write here will be publicly viewable on
                <router-link :to="`${playerUrl(user.name)}/games-played`">your game page</router-link> after the game is finished.
              </td>
            </tr>
            <!-- Cleaned on the server (safeHtml: links only). -->
            <tr><td class="my-comment" v-html="mySeat?.myComment || '&nbsp;'" /></tr>
          </tbody>
        </v-table>
      </v-col>
    </v-row>

    <div class="links my-4">
      <div>
        <a v-if="g.threadId" :href="`https://boardgamegeek.com/thread/${g.threadId}`">Go to Game Thread</a>
        <template v-if="!signUpOpen && g.lastArticle"> : <a :href="articleUrl(g.lastArticle)">Last retrieved post</a></template>
      </div>
      <div v-if="g.automodId">Automod Template #{{ g.automodId }}</div>
      <div v-if="g.autoVt !== 'No'">
        <router-link :to="`/game/${thread}/tally`">Vote Tally</router-link> :
        <router-link :to="{ path: `/game/${thread}/tally`, query: { by: 'voter' } }">Inverted Tally</router-link> :
        <router-link :to="`/game/${thread}/votes`">Vote Log</router-link> :
        <a :href="`/api/games/${g.id}/votes`">JSON</a> :
        <router-link :to="`/game/${thread}/voteviewer`">VoteViewer</router-link>
      </div>
      <div v-if="g.chatRooms && g.you.canUseChat"><a :href="`/game/${thread}/chat`">Cassandra Communication System</a></div>
    </div>

    <LoadState :ready="!!seatsQ.data.value" :error="seatsQ.error.value" />
    <v-row v-if="seatsQ.data.value">
      <v-col cols="12" :md="g.wolfys.length ? 9 : 12">
        <ClassicTable
          id="game.players"
          :game="String(thread)"
          title="Players"
          :columns="columns"
          :rows="rows"
          :row-props="(r) => ({ class: [r.alive ? 'alive' : ''] })"
          empty="No players yet."
          class="mb-4"
        >
          <template #title>
            Players ({{ playersTitle }}){{ ' ' }}<router-link :to="`/game/${thread}/${g.you.canEdit ? 'all' : 'users'}`">({{ g.posts }} posts)</router-link>
          </template>

          <template #item.repl="{ item }">
            <template v-if="item.needReplace">
              <a v-if="item.holding || g.you.canEdit" href="#" title="Withdraw the replacement request" @click.prevent="withdraw(item)">cancel request</a>
              <a v-else href="#" title="Click to Replace this Player" @click.prevent="stepIn(item)"><img src="/images/i_replace.png" alt="Replace this player" /></a>
            </template>
            <a v-else-if="item.holding || g.you.canEdit" href="#" title="Click to Request a Replacement" @click.prevent="askFor(item)">
              <img src="/images/replace_me.png" alt="Request a replacement" />
            </a>
          </template>

          <template #item.name="{ item }">
            <!-- {{ ' ' }}: Vue drops a line break between two tags, and with it the space. -->
            <router-link :to="playerUrl(item.name)">{{ item.name }}</router-link>{{ ' ' }}<router-link :to="postsUrl(thread, item.name)">({{ item.ownPosts }} posts)</router-link>
            <span v-if="item.missing" class="missing" title="Hasn't posted in the game for the moderator's set number of hours"> (missing)</span>
            <div v-if="item.replacements.length">
              (replaced by
              <template v-for="(r, i) in item.replacements" :key="r.id">
                <template v-if="i">, </template>
                <router-link :to="playerUrl(r.name)">{{ r.name }}</router-link>{{ ' ' }}<router-link :to="postsUrl(thread, r.name)">({{ r.posts }} posts)</router-link><template v-if="r.on"> on {{ r.on }}</template></template>)
            </div>
          </template>

          <template #item.alias="{ item }">
            <span :style="item.aliasColor ? { color: item.aliasColor } : undefined">{{ item.alias }}</span>
          </template>

          <template #item.team="{ item }">
            {{ item.team }}
            <b v-if="item.override" :title="`The moderator recorded a ${item.override === 'Won' ? 'win' : 'loss'} for this player`">({{ item.override }})</b>
          </template>

          <!-- Cleaned on the server (safeHtml: links only). -->
          <template #item.comment="{ item }"><span v-html="item.comment" /></template>

          <template #item.note="{ item }">
            <NoteCell :seat="item.name" :note="notes.note(item.id)" :readonly="notesReadonly" @save="(t) => saveNote(item, t)" />
          </template>
        </ClassicTable>
      </v-col>

      <v-col v-if="g.wolfys.length" cols="12" md="3">
        <v-table>
          <thead><tr><th class="text-center">Wolfy Awards</th></tr></thead>
          <tbody>
            <tr v-for="a in g.wolfys" :key="`${a.award}-${a.year}`">
              <td><a :href="articleUrl(a.post)">{{ a.award }} ({{ a.year }})</a></td>
            </tr>
          </tbody>
        </v-table>
      </v-col>
    </v-row>

    <v-row v-if="otherPosters.length">
      <v-col cols="12" md="4">
        <ClassicTable id="game.nonPlayers" :game="String(thread)" title="Non-Players who posted" :columns="nonPlayerColumns" :rows="otherPosters">
          <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
          <template #item.posts="{ item }"><router-link :to="postsUrl(thread, item.name)">{{ item.posts }}</router-link></template>
        </ClassicTable>
      </v-col>
    </v-row>

    <v-row v-if="archiveShown && roomsQ.data.value?.length">
      <v-col cols="12" md="4">
        <ClassicTable id="game.chatArchive" :game="String(thread)" title="Chat Rooms" :columns="archiveColumns" :rows="roomsQ.data.value">
          <template #item.name="{ item }"><a :href="`/game/${thread}/chat?room=${item.id}`">{{ item.name }}</a></template>
          <template #item.messages="{ item }">{{ item.messages === null ? '' : item.messages.toLocaleString() }}</template>
        </ClassicTable>
      </v-col>
    </v-row>

    <div v-if="zonesQ.data.value?.people.length" class="mt-6">
      <ZoneChart :chart="zonesQ.data.value" title="Player Time Zone Chart" heading="h3" />
    </div>
  </template>

  <v-dialog :model-value="confirming !== null" max-width="440" @update:model-value="(v: boolean) => !v && (confirming = null)">
    <v-card v-if="confirming" :title="confirming.title">
      <v-card-text>{{ confirming.text }}</v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="confirming = null">Cancel</v-btn>
        <v-btn color="primary" variant="flat" @click="confirmed">{{ confirming.button }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-snackbar :model-value="notice !== null" :color="notice?.error ? 'error' : undefined" timeout="5000" @update:model-value="(v: boolean) => !v && (notice = null)">
    {{ notice?.text }}
  </v-snackbar>
</template>

<style scoped>
.details th {
  text-align: left;
  vertical-align: top;
  white-space: nowrap;
  width: 1%;
}
.description,
.my-comment {
  white-space: pre-line;
}
.sign-up {
  font-weight: bold;
}
.missing {
  color: #cc0000;
}
/* The old players table: the living on white, the dead on the lavender cell color. */
:deep(tr.alive > td) {
  background: #ffffff !important;
}
</style>
