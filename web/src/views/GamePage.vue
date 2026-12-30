<!-- The game page (/game/:thread, the old show_game_stats.php) on real data (step
     7.2): the game's details, sign-up, your own comments, links to the tally, vote log,
     chat and thread, the players table (with your private notes while you play,
     moderate or are a guest), Wolfy
     Awards, the game's guests (people let into chat rooms without a seat, issue #68),
     non-players who posted and the game's time zone chart.
     What each viewer sees is decided on the server (roles, aliases and comments come
     back empty when hidden). The players' own actions (sign up, confirm, leave, ask for
     or step into a replacement, comments, notes) call the API. The game's editors also
     get the moderator tools (step 7.4): a pencil on the title, each detail and each
     seat, adding players during sign-up, "Edit all seats", the guest list, and the
     Moderator Controls panel. Login required, as the old page. -->
<script setup lang="ts">
import { mdiClose, mdiTableEdit } from '@mdi/js'
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import type { Person } from 'cassy-shared/api'
import { ApiError } from 'cassy-shared/client'
import {
  addSeat,
  askReplacement,
  confirmSignup,
  leaveSignup,
  postSignup,
  replaceInSeat,
  saveGameComment,
  setGameDetails,
  setGameGuests,
  setSeats,
  signUp,
  withdrawReplacement,
} from 'cassy-shared/client'
import { gameEditQuery, gameSeatsQuery, gameTimezonesQuery, keys, roleTypesQuery } from 'cassy-shared/queries'
import { computed, ref, watch } from 'vue'
import BggSendMenu from '@/components/BggSendMenu.vue'
import ClassicTable from '@/components/ClassicTable.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import LoadState from '@/components/LoadState.vue'
import PushMuteLink from '@/components/PushMuteLink.vue'
import GameDetails, { type Save } from '@/components/moderate/GameDetails.vue'
import ModPanel from '@/components/moderate/ModPanel.vue'
import SeatEditor from '@/components/moderate/SeatEditor.vue'
import NoteCell from '@/components/NoteCell.vue'
import PlayerPicker from '@/components/PlayerPicker.vue'
import ZoneChart from '@/components/ZoneChart.vue'
import { useGameNotes } from '@/composables/useGameNotes'
import { useThreadGame } from '@/composables/useThreadGame'
import type { Column } from '@/lib/columns'
import { articleUrl, playerUrl, postsUrl } from '@/lib/game'
import { seatRows, showsNotes, type SeatRow } from '@/lib/gamePage'
import { TEAMS, seatChanges, seatForm, started, type SeatForm } from '@/lib/moderate'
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
const signUpOpen = computed(() => game.value?.status === 'Sign-up')

const rows = computed<SeatRow[]>(() => seatRows(seatsQ.data.value?.seats ?? [], user.id))
const otherPosters = computed(() => seatsQ.data.value?.otherPosters ?? [])
const guests = computed(() => seatsQ.data.value?.guests ?? [])

// ---------------------------------------------------------------------------
// The players table.

/** Notes (Todd, 2026-12-25; moderators and guests, 2026-12-29): your private notes while the game runs; read-only once Finished. */
const notesShown = computed(() => !!game.value && showsNotes(game.value, rows.value.some((r) => notes.note(r.id) !== '')))
const notesReadonly = computed(() => status.value !== 'In Progress')
/** The Repl column: in a running game, for logged-in viewers. */
const replShown = computed(() => status.value === 'In Progress' && user.loggedIn)

// The moderator tools: the game's editors see a pencil on each seat while the game isn't Canceled.
const canEdit = computed(() => !!game.value?.you.canEdit && game.value.status !== 'Canceled')
const editQ = useQuery(() => ({ ...gameEditQuery(id.value), enabled: loaded.value && canEdit.value }))
const edit = computed(() => (canEdit.value ? (editQ.data.value ?? null) : null))
const typesQ = useQuery(() => ({ ...roleTypesQuery, enabled: canEdit.value }))
const types = computed(() => typesQ.data.value ?? [])
const seatList = computed(() => seatsQ.data.value?.seats ?? [])
const seatOf = (seatId: number) => seatList.value.find((s) => s.seatId === seatId)!
const seatEditing = computed(() => edit.value !== null)
/** The seat whose editor is open (its row is highlighted). */
const editingSeat = ref<number | null>(null)

const columns = computed<Column<SeatRow>[]>(() => [
  ...(seatEditing.value ? [{ key: 'edit', title: 'Edit', shown: true, sortable: false, align: 'center' as const }] : []),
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
/** The moderator tools' saves go the same way: the call, then its message, then the game reloads. */
const save: Save = (call, done) => doNow(call, done)

function saveTitle(title: string) {
  if (title.trim()) save(() => setGameDetails(id.value, { title }), 'The title is saved.')
}

// Adding a player during sign-up: someone with an account, or a BGG name new to Cassandra.
const newPlayer = ref<Person | null>(null)
const newName = ref('')
const byName = ref(false)
function addPlayer(close: () => void) {
  const body = byName.value ? { name: newName.value } : newPlayer.value ? { userId: newPlayer.value.id } : null
  if (!body) return
  const who = byName.value ? newName.value.trim() : newPlayer.value!.name
  close()
  newPlayer.value = null
  newName.value = ''
  save(() => addSeat(id.value, body), `${who} is on the player list.`)
}

// "Edit all seats": the players table's cells become inputs, with one Save for every change.
const bulk = ref(false)
const drafts = ref<Record<number, SeatForm>>({})
watch(bulk, (on) => {
  drafts.value = on ? Object.fromEntries(seatList.value.map((s) => [s.seatId, seatForm(s, types.value)])) : {}
})
const changedSeats = computed(() =>
  seatList.value
    .map((s) => ({ seat: s.seatId, ...seatChanges(seatForm(s, types.value), drafts.value[s.seatId] ?? seatForm(s, types.value)) }))
    .filter((c) => Object.keys(c).length > 1),
)
function saveAllSeats() {
  const seats = changedSeats.value
  bulk.value = false
  if (seats.length) save(() => setSeats(id.value, { seats }), `${seats.length} seat${seats.length === 1 ? '' : 's'} saved.`)
}
const typeItems = computed(() => types.value.map((t) => ({ value: t.id, title: t.type })))
const DEATHS = [
  { value: null, title: 'Alive' },
  { value: 'Day', title: 'Day' },
  { value: 'Night', title: 'Night' },
]
const cell = { variant: 'underlined', density: 'compact', hideDetails: true, singleLine: true } as const
const BULK_DEFAULTS = { VTextField: cell, VSelect: cell, VNumberInput: { ...cell, controlVariant: 'hidden' } }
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
// The old page's "Post a message in the sign-up thread": a reply on BGG as you.
const signupMessage = ref('I just signed up on Cassandra.')
async function postInThread(password: { bggPassword?: string; remember: boolean }) {
  await postSignup(id.value, { message: signupMessage.value, ...password })
  return 'Your reply is posted in the sign-up thread.'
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

// Guests (issue #68): people the moderators let into chat rooms without a seat, such as
// a mentor. The editors keep the list here and put guests in rooms on the chat setup page.
// The table shows to everyone once there are guests, and to the editors always.
const guestsShown = computed(() => guests.value.length > 0 || canEdit.value)
const newGuest = ref<Person | null>(null)
/**
 * Adds the picked person to the guest list being edited (once).
 *
 * @param list - the editor's copy of the guest list
 */
function addGuest(list: Person[]) {
  const p = newGuest.value
  if (p && !list.some((x) => x.id === p.id)) list.push(p)
  newGuest.value = null
}
/**
 * Saves the edited guest list (the whole list).
 *
 * @param list - every guest, after the editor's changes
 */
function saveGuests(list: Person[]) {
  save(() => setGameGuests(id.value, list.map((p) => p.id)), 'The guests are saved.')
}
</script>

<template>
  <LoadState :ready="ready" :error="error" />

  <template v-if="game">
    <h1 class="mb-3">
      <template v-if="g.number">{{ g.number }}) </template>{{ g.title }}
      <FieldEditor v-if="edit" what="the title" :value="g.title" width="420" @save="saveTitle">
        <template #default="{ model }">
          <v-text-field v-model="model.value" label="Title" counter="200" maxlength="200" :rules="[(v: string) => !!v.trim() || 'A game needs a title']" autofocus />
        </template>
      </FieldEditor>
    </h1>

    <v-row>
      <v-col cols="12" md="7">
        <GameDetails :g="g" :edit="edit" :thread="thread" :save="save" />
      </v-col>

      <v-col cols="12" md="5">
        <ModPanel :g="g" :edit="edit" :seats="seatList" :save="save" :notify="(text: string) => (notice = { text, error: false })" />

        <!-- Sign-up (the old "Sign Me UP!!!", "Confirm" and "Remove me" links). -->
        <v-table v-if="signUpOpen && (g.you.hasSeat || !g.you.canEdit)" class="mb-4">
          <thead><tr><th class="text-center">Sign-up</th></tr></thead>
          <tbody>
            <tr>
              <td class="text-center py-2">
                <template v-if="g.you.hasSeat">
                  You're signed up for this game.
                  <div v-if="g.you.needToConfirm"><a href="#" @click.prevent="confirmComing">Confirm</a> you're still coming.</div>
                  <div v-if="g.threadId">
                    <BggSendMenu link-text="Post in the sign-up thread" title="Post in the sign-up thread" location="bottom end" :ready="signupMessage.trim() !== ''" :send="postInThread" @sent="(text: string) => (notice = { text, error: false })">
                      <v-textarea v-model="signupMessage" label="Your reply in the thread" rows="3" auto-grow max-rows="10" counter="5000" maxlength="5000" />
                    </BggSendMenu>
                  </div>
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
      <div v-if="g.automodId"><router-link :to="`/automod/template/${g.automodId}`">Automod Template #{{ g.automodId }}</router-link></div>
      <div v-if="g.autoVt !== 'No'">
        <router-link :to="`/game/${thread}/tally`">Vote Tally</router-link> :
        <router-link :to="{ path: `/game/${thread}/tally`, query: { by: 'voter' } }">Inverted Tally</router-link> :
        <router-link :to="`/game/${thread}/votes`">Vote Log</router-link> :
        <a :href="`/api/games/${g.id}/votes`">JSON</a> :
        <router-link :to="`/game/${thread}/voteviewer`">VoteViewer</router-link>
      </div>
      <div v-if="g.chatRooms && g.you.canUseChat"><router-link :to="`/game/${thread}/chat`">Cassandra Communication System</router-link></div>
      <div><PushMuteLink :game-id="g.id" /></div>
    </div>

    <LoadState :ready="!!seatsQ.data.value" :error="seatsQ.error.value" />
    <v-row v-if="seatsQ.data.value">
      <v-col cols="12" :md="g.wolfys.length ? 9 : 12">
        <v-defaults-provider :defaults="bulk ? BULK_DEFAULTS : {}">
        <ClassicTable
          id="game.players"
          :game="String(thread)"
          title="Players"
          :columns="columns"
          :rows="rows"
          :row-props="(r) => ({ class: [r.alive ? 'alive' : '', r.id === editingSeat ? 'editing' : ''] })"
          empty="No players yet."
          class="mb-4"
        >
          <template #title>
            Players ({{ playersTitle }}){{ ' ' }}<router-link :to="`/game/${thread}/${g.you.canEdit ? 'all' : 'users'}`">({{ g.posts }} posts)</router-link>
            <FieldEditor v-if="seatEditing && !started(g) && !bulk" what="the player list" title="Add a player" :value="null" ok-text="Done" allow-pristine width="380">
              <template #default="{ close }">
                <v-btn-toggle v-model="byName" mandatory divided border density="compact" color="primary" class="mb-3">
                  <v-btn :value="false">Has an account</v-btn>
                  <v-btn :value="true">New to Cassandra</v-btn>
                </v-btn-toggle>
                <PlayerPicker v-if="!byName" v-model="newPlayer" label="Player" />
                <v-text-field v-else v-model="newName" label="BGG user name" maxlength="50" hint="Cassandra checks the name on BGG and makes the account." persistent-hint />
                <div class="d-flex justify-end mt-2">
                  <v-btn color="primary" :disabled="byName ? !newName.trim() : !newPlayer" @click="addPlayer(close)">Add player</v-btn>
                </div>
              </template>
            </FieldEditor>
            <v-btn v-if="seatEditing && rows.length && !bulk" size="x-small" variant="outlined" :prepend-icon="mdiTableEdit" class="ml-3" @click="bulk = true">Edit all seats</v-btn>
          </template>

          <template #item.edit="{ item }">
            <SeatEditor v-if="!bulk" :g="g" :seat="seatOf(item.id)" :types="types" :save="save" @update:open="(o) => (editingSeat = o ? item.id : null)" />
          </template>

          <template v-if="bulk" #item.roleName="{ item }">
            <v-text-field v-model="drafts[item.id]!.roleName" :aria-label="`${item.name}'s role name`" min-width="120" />
          </template>
          <template v-if="bulk" #item.roleType="{ item }">
            <v-select v-model="drafts[item.id]!.roleType" :items="typeItems" :aria-label="`${item.name}'s role type`" min-width="110" />
          </template>
          <template v-if="bulk" #item.death="{ item }">
            <div class="d-flex ga-1">
              <v-select v-model="drafts[item.id]!.deathPhase" :items="DEATHS" :aria-label="`${item.name}: died`" min-width="78" />
              <v-number-input v-model="drafts[item.id]!.deathDay" :min="0" :disabled="!drafts[item.id]!.deathPhase" :aria-label="`${item.name}: died on day`" min-width="36" max-width="44" />
            </div>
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
            <v-text-field v-if="bulk" v-model="drafts[item.id]!.alias" :aria-label="`${item.name}'s alias`" min-width="100" />
            <span v-else :style="item.aliasColor ? { color: item.aliasColor } : undefined">{{ item.alias }}</span>
          </template>

          <template #item.team="{ item }">
            <div v-if="bulk" class="d-flex ga-1">
              <v-select v-model="drafts[item.id]!.team" :items="[...TEAMS]" :aria-label="`${item.name}'s team`" min-width="72" />
              <v-select
                :model-value="drafts[item.id]!.result ?? ''"
                :items="[{ value: '', title: 'Team\'s' }, 'Won', 'Lost']"
                :aria-label="`${item.name}'s result`"
                min-width="72"
                @update:model-value="(r: string) => (drafts[item.id]!.result = (r || null) as 'Won' | 'Lost' | null)"
              />
            </div>
            <template v-else>
              {{ item.team }}
              <b v-if="item.override" :title="`The moderator recorded a ${item.override === 'Won' ? 'win' : 'loss'} for this player`">({{ item.override }})</b>
            </template>
          </template>

          <!-- Cleaned on the server (safeHtml: links only). -->
          <template #item.comment="{ item }"><span v-html="item.comment" /></template>

          <template #item.note="{ item }">
            <NoteCell :seat="item.name" :note="notes.note(item.id)" :readonly="notesReadonly" @save="(t) => saveNote(item, t)" />
          </template>
        </ClassicTable>
        </v-defaults-provider>

        <!-- "Edit all seats": one Save for the whole table, kept in view at the bottom of the window. -->
        <v-sheet v-if="bulk" border elevation="6" class="bulk-bar d-flex align-center ga-2 pa-2 mb-4">
          {{ changedSeats.length ? `${changedSeats.length} seat${changedSeats.length === 1 ? '' : 's'} changed` : 'No changes yet' }}
          <v-spacer />
          <v-btn @click="bulk = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!changedSeats.length" @click="saveAllSeats">Save all</v-btn>
        </v-sheet>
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

    <v-row v-if="otherPosters.length || guestsShown">
      <v-col v-if="guestsShown" cols="12" md="4">
        <ClassicTable id="game.guests" :game="String(thread)" title="Guests" :columns="nonPlayerColumns" :rows="guests" empty="No guests.">
          <template #title>
            Guests{{ ' ' }}<FieldEditor v-if="canEdit" what="the guests" :value="guests.map((p) => ({ id: p.id, name: p.name }))" width="380" @save="saveGuests">
              <template #default="{ model }">
                <v-list density="compact" class="py-0 mb-2">
                  <v-list-item v-for="(p, i) in model.value" :key="p.id" :title="p.name">
                    <template #append>
                      <v-btn :icon="mdiClose" size="x-small" variant="text" :aria-label="`Remove ${p.name} as a guest`" @click="model.value.splice(i, 1)" />
                    </template>
                  </v-list-item>
                </v-list>
                <div class="d-flex ga-2 align-start">
                  <PlayerPicker v-model="newGuest" label="Add a guest" class="flex-grow-1" />
                  <v-btn color="primary" height="40" :disabled="!newGuest" @click="addGuest(model.value)">Add</v-btn>
                </div>
                <p class="text-caption mt-2 mb-0">
                  A guest can be put in chat rooms without a seat, such as a mentor: add them to rooms on the chat setup page, and give them an
                  alias like "Name (Mentor)" there. Someone taken off this list leaves every room; their messages stay.
                </p>
              </template>
            </FieldEditor>
          </template>
          <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
          <template #item.posts="{ item }"><router-link :to="postsUrl(thread, item.name)">{{ item.posts }}</router-link></template>
        </ClassicTable>
      </v-col>
      <v-col v-if="otherPosters.length" cols="12" md="4">
        <ClassicTable id="game.nonPlayers" :game="String(thread)" title="Non-Players who posted" :columns="nonPlayerColumns" :rows="otherPosters">
          <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
          <template #item.posts="{ item }"><router-link :to="postsUrl(thread, item.name)">{{ item.posts }}</router-link></template>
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
.bulk-bar {
  position: sticky;
  bottom: 8px;
  z-index: 2;
}
:deep(tr.editing > td) {
  background: #fff8c4 !important;
}
/* The old players table: the living on white, the dead on the lavender cell color. */
:deep(tr.alive > td) {
  background: #ffffff !important;
}
</style>
