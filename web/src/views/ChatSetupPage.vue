<!-- Chat setup (step 7.5; the old configure_chat.php, "Cassandra Communications System -
     Configuration"): one classic table, a shaded row per room with its members under it.
     Every change opens next to what it changes (FieldEditor) and sends an explicit value,
     never a toggle (GET and the changes under /api/games/:id/chat/setup, step 5.5c). The
     game's moderators only, while it is in Sign-up or In Progress; the server refuses
     anyone else in its own words, shown here. Besides seats, a room can hold the game's
     guests (people let in without a seat, such as a mentor; issue #68), listed on the
     game page; their places take every setting a seat's does. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { ChatLock, SetupPerson, SetupPlace, SetupRoom } from 'cassy-shared/api'
import {
  addPlace,
  chatSetup,
  createRoom,
  deleteRooms,
  lockPlace,
  lockRoom,
  makeModChats,
  makePairChats,
  removePlace,
  resetPlace,
  resetRoom,
  setPlace,
  setRoom,
  setWindow,
} from 'cassy-shared/client'
import { keys } from 'cassy-shared/queries'
import { computed, ref } from 'vue'
import FieldEditor from '@/components/FieldEditor.vue'
import LoadState from '@/components/LoadState.vue'
import LockPicker from '@/components/chat/LockPicker.vue'
import { useSaveAction } from '@/composables/useSaveAction'
import { useThreadGame } from '@/composables/useThreadGame'
import { bggToUtc, utcToBgg } from '@/lib/bggTime'
import { chatTime } from '@/lib/chat'

const { thread, gameId, game, error: gameError } = useThreadGame()
const id = computed(() => gameId.value ?? 0)
const setupKey = computed(() => keys.game(id.value, 'chatSetup'))
const setupQ = useQuery(() => ({ key: setupKey.value, query: () => chatSetup(id.value), enabled: gameId.value !== null }))
const setup = computed(() => setupQ.data.value)
const saver = useSaveAction(() => [setupKey.value])
const run = saver.run

// Room and member names as the page shows them.
const placeName = (p: SetupPlace) => (p.alias ? `${p.alias} (${p.name ?? 'Unknown'})` : (p.name ?? 'Unknown'))
const limitText = (max: number | null, left: number | null) => (max === null ? 'none' : `${left ?? max} of ${max} left`)
const lockText = (lock: ChatLock) => (lock === 'Off' ? 'unlocked' : lock === 'On' ? 'locked' : 'locked for good')
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
/** What a member may read. Open at or before the room was made: the whole room. */
function windowText(r: SetupRoom, p: SetupPlace): string {
  const whole = !p.open || (!!r.created && p.open <= r.created)
  if (p.close) return `${whole ? 'Start' : chatTime(p.open!)} to ${chatTime(p.close)} (closed)`
  return whole ? 'The whole room' : `From ${chatTime(p.open!)}`
}

// Selecting rooms to delete.
const selected = ref<number[]>([])
async function deleteSelected() {
  const ids = selected.value
  await run(() => deleteRooms(id.value, ids), `Deleted ${plural(ids.length, 'room')}, with their messages.`)
  selected.value = []
}

// A new room: name, room limit, members (every moderator is added too, by the server).
interface NewRoom {
  name: string
  maxPosts: number | null
  members: number[]
}
const seats = computed(() => (setup.value?.people ?? []).filter((p) => p.kind === 'seat'))
const seatLabel = (p: SetupPerson) => (p.name ?? 'Unknown') + (p.dead ? ' (dead)' : '')
function addRoom(v: NewRoom) {
  const name = v.name.trim() || 'Unnamed Chat Room'
  void run(
    () => createRoom(id.value, { name, maxPosts: v.maxPosts, members: v.members.map((seat) => ({ seat, profileColor: true })) }),
    `Made the room "${name}" with ${plural(v.members.length, 'player')} and every moderator.`,
  )
}

// Rooms for every player at once.
interface Bulk {
  roomMaxPosts: number | null
  playerMaxPosts: number | null
  profileColor: boolean
}
const BULK: Bulk = { roomMaxPosts: null, playerMaxPosts: null, profileColor: true }
const modChats = (v: Bulk) => run(() => makeModChats(id.value, { ...v, kind: 'mod' }), 'Made the mod chats; players who already had one were skipped.')
const pairChats = (v: Bulk) => run(() => makePairChats(id.value, v), 'Made the pair rooms; pairs that already had one were skipped.')

// One room.
function saveRoom(r: SetupRoom, v: { name: string; maxPosts: number | null }) {
  const name = v.name.trim() || 'Unnamed Chat Room'
  void run(() => setRoom(id.value, r.id, { name, maxPosts: v.maxPosts }), `Saved the room "${name}".`)
}
const roomLock = (r: SetupRoom, lock: ChatLock) => run(() => lockRoom(id.value, r.id, lock), `"${r.name}" is now ${lockText(lock)}.`)
const roomReset = (r: SetupRoom) => run(() => resetRoom(id.value, r.id), `Reset the posts of "${r.name}".`)
const guests = computed(() => (setup.value?.people ?? []).filter((p) => p.kind === 'guest'))
/** Someone "+ Add a member" offers: a seat ("seat:<id>") or a guest ("user:<id>"). */
interface Candidate {
  title: string
  value: string
  person: SetupPerson
}
/**
 * The seats and guests not in a room yet, seats first.
 *
 * @param r - the room
 * @returns what its "+ Add a member" list offers
 */
const notIn = (r: SetupRoom): Candidate[] => [
  ...seats.value.filter((p) => !r.places.some((x) => x.seatId === p.seatId)).map((p) => ({ title: seatLabel(p), value: `seat:${p.seatId}`, person: p })),
  ...guests.value
    .filter((p) => !r.places.some((x) => x.seatId === null && x.userId === p.userId))
    .map((p) => ({ title: `${p.name} (guest)`, value: `user:${p.userId}`, person: p })),
]
/**
 * Adds the chosen seat or guest to a room, in their profile color.
 *
 * @param r - the room
 * @param choice - the chosen candidate's value, or null for none
 */
function addMember(r: SetupRoom, choice: string | null) {
  const c = notIn(r).find((x) => x.value === choice)
  if (!c) return
  const member = c.person.kind === 'guest' ? { user: c.person.userId, profileColor: true } : { seat: c.person.seatId!, profileColor: true }
  void run(() => addPlace(id.value, r.id, member), `Added ${c.person.name} to "${r.name}".`)
}

// One member.
interface PlaceForm {
  color: string
  alias: string
  hidden: boolean
  maxPosts: number | null
}
const placeForm = (p: SetupPlace): PlaceForm => ({ color: p.color, alias: p.alias ?? '', hidden: p.hidden, maxPosts: p.maxPosts })
function savePlace(r: SetupRoom, p: SetupPlace, v: PlaceForm) {
  // Moderators: color and alias only.
  const change = p.moderator ? { color: v.color, alias: v.alias.trim() || null } : { color: v.color, alias: v.alias.trim() || null, hidden: v.hidden, maxPosts: v.maxPosts }
  void run(() => setPlace(id.value, r.id, p.id, change), `Saved ${placeName({ ...p, alias: change.alias })} in "${r.name}".`)
}
const placeLock = (r: SetupRoom, p: SetupPlace, lock: ChatLock) => run(() => lockPlace(id.value, r.id, p.id, lock), `${placeName(p)} in "${r.name}" is now ${lockText(lock)}.`)
const placeReset = (r: SetupRoom, p: SetupPlace) => run(() => resetPlace(id.value, r.id, p.id), `Reset the posts of ${placeName(p)} in "${r.name}".`)
const placeRemove = (r: SetupRoom, p: SetupPlace) => run(() => removePlace(id.value, r.id, p.id), `Removed ${placeName(p)} from "${r.name}".`)

// What a member may read: the whole room, from now on, nothing new, or between two times (BGG time).
type WindowMode = 'all' | 'open_now' | 'close_now' | 'between'
interface WindowForm {
  mode: WindowMode
  open: string
  close: string
}
/** A UTC time as the datetime-local box wants it, in BGG time. */
const local = (iso: string | null) => {
  if (!iso) return ''
  const { day, clock } = utcToBgg(iso)
  return `${day}T${clock}`
}
const windowForm = (r: SetupRoom, p: SetupPlace): WindowForm => ({
  mode: windowText(r, p) === 'The whole room' ? 'all' : 'between',
  open: local(p.open),
  close: local(p.close),
})
const toUtc = (v: string) => bggToUtc(v.slice(0, 10), v.slice(11, 16))
/** The room's start, for "the whole room" (an open time is always stored). */
const roomStart = (r: SetupRoom) => r.created ?? '2000-01-01T00:00:00.000Z'
function saveWindow(r: SetupRoom, p: SetupPlace, v: WindowForm) {
  const body =
    v.mode === 'all'
      ? { mode: 'set' as const, open: roomStart(r), close: null }
      : v.mode === 'between'
        ? { mode: 'set' as const, open: toUtc(v.open), close: v.close ? toUtc(v.close) : null }
        : { mode: v.mode }
  void run(() => setWindow(id.value, r.id, p.id, body), `Changed what ${placeName(p)} reads in "${r.name}".`)
}
const windowValid = (v: WindowForm) => v.mode !== 'between' || (!!v.open && (!v.close || v.close > v.open))
</script>

<template>
  <LoadState v-if="!game" :ready="false" :error="gameError" />
  <template v-else>
    <h1 class="mb-1">Chat Setup for {{ game.title }}</h1>
    <p class="mb-3"><router-link :to="`/game/${thread}`">Go to Game Page</router-link> · <router-link :to="`/game/${thread}/chat`">Go to Chat Page</router-link></p>

    <LoadState v-if="!setup" :ready="false" :error="setupQ.error.value" />
    <template v-else>
      <div class="tools mb-2">
        <FieldEditor what="a new room" title="Add a Chat Room" :value="{ name: '', maxPosts: null, members: [] } as NewRoom" ok-text="Make Room" allow-pristine width="380" @save="addRoom">
          <template #activator="{ props: menu }"><v-btn v-bind="menu" variant="flat" color="primary" size="small">Add a Chat Room</v-btn></template>
          <template #default="{ model }">
            <v-text-field v-model="model.value.name" label="Room name" maxlength="100" placeholder="Unnamed Chat Room" />
            <v-number-input v-model="model.value.maxPosts" :min="0" :max="9999" control-variant="hidden" label="Room post limit (blank: none)" clearable />
            <div class="text-caption mb-1">Players in the room (every moderator is added too)</div>
            <div class="checks">
              <v-checkbox v-for="p in seats" :key="p.seatId!" v-model="model.value.members" :value="p.seatId" :label="seatLabel(p)" />
            </div>
          </template>
        </FieldEditor>

        <FieldEditor what="mod chats" title="A mod chat for each player" :value="{ ...BULK }" ok-text="Make Rooms" allow-pristine width="360" @save="modChats">
          <template #activator="{ props: menu }"><v-btn v-bind="menu" size="small" variant="outlined">Mod chat for each player</v-btn></template>
          <template #default="{ model }">
            <p class="text-caption mb-2">One room per player with every moderator, "Mod chat - &lt;name&gt;". Players who already have one are skipped.</p>
            <v-number-input v-model="model.value.playerMaxPosts" :min="0" :max="9999" control-variant="hidden" label="Each player's post limit (blank: none)" clearable />
            <v-checkbox v-model="model.value.profileColor" label="Each player's own profile color" />
          </template>
        </FieldEditor>

        <FieldEditor what="pair chats" title="A room for every pair of players" :value="{ ...BULK }" ok-text="Make Rooms" allow-pristine width="360" @save="pairChats">
          <template #activator="{ props: menu }"><v-btn v-bind="menu" size="small" variant="outlined">Room for every pair</v-btn></template>
          <template #default="{ model }">
            <p class="text-caption mb-2">
              Up to {{ (seats.length * (seats.length - 1)) / 2 }} rooms for {{ seats.length }} players, "Player chat - A, B". Pairs that already have a room are skipped.
            </p>
            <v-number-input v-model="model.value.roomMaxPosts" :min="0" :max="9999" control-variant="hidden" label="Each room's post limit (blank: none)" clearable />
            <v-number-input v-model="model.value.playerMaxPosts" :min="0" :max="9999" control-variant="hidden" label="Each player's post limit (blank: none)" clearable />
            <v-checkbox v-model="model.value.profileColor" label="Each player's own profile color" />
          </template>
        </FieldEditor>

        <v-spacer />
        <FieldEditor
          v-if="selected.length"
          what="the selected rooms"
          :title="`Delete ${plural(selected.length, 'room')}?`"
          :value="null"
          ok-text="Delete"
          ok-color="error"
          allow-pristine
          location="bottom end"
          @save="deleteSelected"
        >
          <template #activator="{ props: menu }"><v-btn v-bind="menu" size="small" variant="outlined" color="error">Delete selected rooms ({{ selected.length }})</v-btn></template>
          <p class="mb-2">Their messages go too. This can't be undone.</p>
        </FieldEditor>
      </div>

      <p v-if="!setup.rooms.length" class="mb-2">This game has no chat rooms yet.</p>
      <table v-else class="setup">
        <thead>
          <tr>
            <th class="pick" />
            <th>Room / member</th>
            <th>Lock</th>
            <th>Posts</th>
            <th>Reads</th>
            <th class="act" />
          </tr>
        </thead>
        <tbody v-for="r in setup.rooms" :key="r.id">
          <tr class="room-row">
            <td class="pick"><input v-model="selected" type="checkbox" :value="r.id" :aria-label="`Select ${r.name}`" /></td>
            <td>
              <b>{{ r.name }}</b>
              <FieldEditor :what="`the room ${r.name}`" :value="{ name: r.name, maxPosts: r.maxPosts }" @save="(v) => saveRoom(r, v)">
                <template #default="{ model }">
                  <v-text-field v-model="model.value.name" label="Room name" maxlength="100" />
                  <v-number-input v-model="model.value.maxPosts" :min="0" :max="9999" control-variant="hidden" label="Room post limit (blank: none)" clearable />
                </template>
              </FieldEditor>
              <span class="note">{{ plural(r.messageCount, 'message') }}<template v-if="r.created"> · made {{ chatTime(r.created) }}</template></span>
            </td>
            <td><LockPicker :model-value="r.lock" :what="`the room ${r.name}`" @update:model-value="(l) => roomLock(r, l)" /></td>
            <td>
              Room: {{ limitText(r.maxPosts, r.remainingPosts) }}
              <a v-if="r.maxPosts !== null" href="#" @click.prevent="roomReset(r)">Reset</a>
            </td>
            <td />
            <td class="act" />
          </tr>
          <tr v-for="p in r.places" :key="p.id" class="place-row" :class="{ mod: p.moderator }">
            <td class="pick" />
            <td class="member">
              <span class="swatch" :style="{ background: p.color }" />
              <span :style="{ color: p.color }">{{ placeName(p) }}</span>
              <span v-if="p.moderator" class="note"> moderator</span>
              <span v-if="p.guest" class="note"> guest</span>
              <span v-if="p.hidden" class="note"> hidden</span>
              <FieldEditor :what="placeName(p)" :value="placeForm(p)" width="300" @save="(v) => savePlace(r, p, v)">
                <template #default="{ model }">
                  <div class="d-flex ga-2 align-start">
                    <v-text-field v-model="model.value.alias" label="Alias (blank: their name)" maxlength="50" class="flex-grow-1" />
                    <v-menu :close-on-content-click="false" location="bottom end">
                      <template #activator="{ props: picker }">
                        <v-btn v-bind="picker" variant="outlined" height="40" :aria-label="`Color: ${model.value.color}`"
                          ><span class="swatch" :style="{ background: model.value.color }" />Color</v-btn
                        >
                      </template>
                      <v-color-picker
                        :model-value="model.value.color"
                        mode="hex"
                        :modes="['hex']"
                        show-swatches
                        @update:model-value="(c: string) => (model.value.color = c.slice(0, 7))"
                      />
                    </v-menu>
                  </div>
                  <template v-if="!p.moderator">
                    <v-number-input v-model="model.value.maxPosts" :min="0" :max="9999" control-variant="hidden" label="Post limit (blank: none)" clearable />
                    <v-checkbox v-model="model.value.hidden" label="Hidden (reads the room, never listed or shown typing)" />
                  </template>
                </template>
              </FieldEditor>
            </td>
            <td><LockPicker v-if="!p.moderator" :model-value="p.lock" :what="placeName(p)" @update:model-value="(l) => placeLock(r, p, l)" /></td>
            <td>
              <template v-if="!p.moderator">
                {{ limitText(p.maxPosts, p.remainingPosts) }}
                <a v-if="p.maxPosts !== null" href="#" @click.prevent="placeReset(r, p)">Reset</a>
              </template>
            </td>
            <td>
              <template v-if="!p.moderator">
                <span :class="{ closed: !!p.close }">{{ windowText(r, p) }}</span>
                <FieldEditor :what="`what ${placeName(p)} reads`" :value="windowForm(r, p)" :valid="windowValid" width="330" location="bottom end" @save="(v) => saveWindow(r, p, v)">
                  <template #default="{ model }">
                    <v-radio-group v-model="model.value.mode" density="compact" hide-details class="mb-2">
                      <v-radio value="all" label="The whole room" />
                      <v-radio value="open_now" label="From now on only (nothing earlier)" />
                      <v-radio value="close_now" label="Nothing new from now (close)" />
                      <v-radio value="between" label="Between two times (BGG time)" />
                    </v-radio-group>
                    <template v-if="model.value.mode === 'between'">
                      <v-text-field v-model="model.value.open" type="datetime-local" label="From" />
                      <v-text-field v-model="model.value.close" type="datetime-local" label="Until (blank: still open)" clearable />
                    </template>
                  </template>
                </FieldEditor>
              </template>
              <span v-else class="note">every room, always</span>
            </td>
            <td class="act">
              <FieldEditor
                v-if="!p.moderator"
                :what="placeName(p)"
                :title="`Remove ${placeName(p)} from ${r.name}?`"
                :value="null"
                ok-text="Remove"
                ok-color="error"
                allow-pristine
                location="bottom end"
                @save="placeRemove(r, p)"
              >
                <template #activator="{ props: menu }"><a href="#" v-bind="menu" @click.prevent>Remove</a></template>
                <p class="mb-2">They stop reading the room. Their earlier messages stay.</p>
              </FieldEditor>
            </td>
          </tr>
          <tr class="add-row">
            <td class="pick" />
            <td colspan="5">
              <FieldEditor v-if="notIn(r).length" :what="`a member of ${r.name}`" :title="`Add to ${r.name}`" :value="{ choice: null as string | null }" ok-text="Add" @save="(v) => addMember(r, v.choice)">
                <template #activator="{ props: menu }"><a href="#" v-bind="menu" @click.prevent>+ Add a member</a></template>
                <template #default="{ model }">
                  <v-select v-model="model.value.choice" :items="notIn(r)" item-title="title" item-value="value" label="Player or guest" />
                </template>
              </FieldEditor>
            </td>
          </tr>
        </tbody>
      </table>
      <p class="note mt-2 legend">
        Locks: <b>open</b>, <b style="color: #1b7a3a">green</b> (a reset or the dawn chat reset unlocks), <b style="color: #b00020">red</b> (only a moderator
        unlocks). A member's place goes with their seat, so a replacement takes it over. Moderators are in every room. Guests (listed on the game
        page) join only the rooms you add them to; give a mentor an alias like "Name (Mentor)".
      </p>
    </template>
  </template>

  <v-snackbar
    :model-value="saver.notice.value !== null"
    :color="saver.notice.value?.error ? 'error' : undefined"
    timeout="5000"
    @update:model-value="(v: boolean) => !v && (saver.notice.value = null)"
  >
    {{ saver.notice.value?.text }}
  </v-snackbar>
</template>

<style scoped>
.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  max-width: 1000px;
}
.setup {
  border-collapse: collapse;
  width: 100%;
  max-width: 1000px;
}
.setup th {
  background: #d1d1e1;
  border: 1px solid #8888ff;
  padding: 2px 6px;
  text-align: left;
}
.setup td {
  border-bottom: 1px solid #ddd;
  padding: 1px 6px;
  vertical-align: middle;
}
.room-row td {
  background: #f5f5ff;
  border-top: 2px solid #8888ff;
  padding-top: 3px;
  padding-bottom: 3px;
}
.member {
  padding-left: 22px !important;
}
.mod td {
  color: #555;
}
.add-row td {
  padding-left: 28px;
  padding-bottom: 6px;
  border-bottom: 0;
}
.pick {
  width: 24px;
}
.act {
  width: 70px;
}
.note {
  color: #666;
  font-size: 0.92em;
}
.legend {
  max-width: 1000px;
}
.closed {
  color: #b00020;
}
.swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border: 1px solid #888;
  margin-right: 4px;
  vertical-align: middle;
}
.setup :deep(.v-btn--icon) {
  margin: 0 4px 0 2px;
}
.checks {
  max-height: 200px;
  overflow-y: auto;
}
</style>
