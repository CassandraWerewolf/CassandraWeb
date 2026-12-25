<!-- MOCKUP, development builds only (/mockup/game/:thread): the phase 2 game page on
     sample data, kept for step 7.4's moderator tools (the pencils, seat editor, "Edit
     all seats", the moderator controls), which get their own approval before they move
     to the real page (views/GamePage.vue, step 7.2).
     The game page (/game/:thread, the old show_game_stats.php): the game's details,
     moderator controls and your own comments, links to the tally, vote log, chat and
     thread, the players table, Wolfy Awards, and non-players who posted. What each
     viewer sees follows the old rules (lib/gameViewer.ts). -->
<script setup lang="ts">
import { mdiTableEdit } from '@mdi/js'
import { useQuery } from '@pinia/colada'
import { timezonesQuery } from 'cassy-shared/queries'
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import ActionLink from '@/components/ActionLink.vue'
import ClassicTable from '@/components/ClassicTable.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import GameDetailsTable from '@/components/GameDetailsTable.vue'
import MockViewBar from '@/components/MockViewBar.vue'
import ModControls from '@/components/ModControls.vue'
import NoteCell from '@/components/NoteCell.vue'
import SeatEditor from '@/components/SeatEditor.vue'
import ZoneChart from '@/components/ZoneChart.vue'
import type { Column } from '@/lib/columns'
import { articleUrl, playerUrl, postsUrl, type GamePlayer, type Replacement } from '@/lib/game'
import { seatForm, useGameEdits, type SeatForm } from '@/lib/gameEdits'
import { useGameViewer } from '@/lib/gameViewer'
import { useGameStore } from '@/stores/game'
import { useNotesStore } from '@/stores/notes'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const thread = computed(() => String(route.params.thread))
const store = useGameStore()
const entry = computed(() => store.entry(thread.value))
const data = computed(() => entry.value.data)
const game = computed(() => data.value?.game ?? null)
const view = useGameViewer(data)
const notes = useNotesStore()
const edits = useGameEdits(thread, data)

watchEffect(() => {
  if (game.value) document.title = game.value.title
})

/** A link to another of this game's pages, keeping the mockup view. */
function gameLink(path: string, extra: Record<string, string> = {}) {
  const query: Record<string, string> = { ...extra }
  for (const key of ['as', 'status']) if (typeof route.query[key] === 'string') query[key] = route.query[key] as string
  return { path: `/game/${thread.value}${path}`, query }
}

/** One row of the players table: what this viewer may see of a seat. */
interface PlayerRow {
  id: string
  name: string
  /** The player's own posts (shown by their name). */
  ownPosts: number
  /** The seat's posts: the player's plus every replacement's (the Posts column). */
  posts: number
  replacements: Replacement[]
  needReplace: boolean
  own: boolean
  alive: boolean
  alias: string
  aliasColor: string | null
  roleName: string
  roleType: string
  team: string
  override: 'Won' | 'Lost' | null
  death: string
  deathOrder: number
  comment: string
  /** Your own note on this seat (only you see it). */
  note: string
}

function isAlive(p: GamePlayer) {
  return !p.death_phase || p.death_phase === 'Alive'
}

const playerRows = computed<PlayerRow[]>(() =>
  (data.value?.players ?? []).map((p) => {
    const sees = view.seesRole(p)
    const all = view.seesAllRoles.value
    const showAlias = data.value?.game.alias_display === 'Public' || sees
    return {
      id: p.name,
      name: p.name,
      ownPosts: p.posts,
      posts: p.posts + p.replacements.reduce((sum, r) => sum + r.posts, 0),
      replacements: p.replacements,
      needReplace: p.need_replace,
      own: view.isOwnSeat(p),
      alive: isAlive(p),
      alias: showAlias ? (p.alias ?? '') : '',
      aliasColor: p.alias_color,
      roleName: sees ? (p.role_name ?? '') : '',
      roleType: sees ? (p.role_type ?? '') : '',
      team: sees ? (p.team ?? '') : '',
      // The result mark shows only where everyone's team shows, not in your own view of a running game.
      override: all ? p.result_override : null,
      death: isAlive(p) ? 'Alive' : `${p.death_phase} ${p.death_day ?? ''}`.trim(),
      // Day 3 before Night 3 before Day 4; the living last.
      deathOrder: isAlive(p) ? Number.MAX_SAFE_INTEGER : (p.death_day ?? 0) * 2 + (p.death_phase === 'Night' ? 1 : 0),
      comment: all ? (p.mod_comment ?? '') : '',
      note: notes.get(thread.value, p.name),
    }
  }),
)

const playerColumns = computed<Column<PlayerRow>[]>(() => [
  ...(view.edit.value ? [{ key: 'edit', title: 'Edit', shown: true, sortable: false, align: 'center' as const }] : []),
  ...(view.showsReplaceColumn.value ? [{ key: 'repl', title: 'Repl', shown: true, sortable: false, align: 'center' as const }] : []),
  { key: 'name', title: 'Player', shown: true, locked: true, wrap: true, sortValue: (r) => r.name.toLowerCase() },
  // The whole seat's posts, replacements included, so a replaced seat sorts by all of them.
  { key: 'posts', title: 'Posts', shown: false, align: 'end' as const },
  ...(data.value?.game.alias_display !== 'None' ? [{ key: 'alias', title: 'Alias', shown: true }] : []),
  { key: 'roleName', title: 'Role Name', shown: true, wrap: true },
  { key: 'roleType', title: 'Role Type', shown: true },
  { key: 'team', title: 'Team', shown: true },
  { key: 'death', title: 'Death', shown: true, sortValue: (r) => r.deathOrder },
  { key: 'comment', title: 'Comment', shown: true, wrap: true },
  // Notes (Todd, 2026-12-25): a player holding a seat in the game (dead or alive) keeps
  // private notes on the other seats while the game is In Progress. Once it's Finished they
  // stay readable to their writer only, read-only, and the column shows only if there are
  // any. Nobody else ever gets the column. Empty notes sort last.
  ...(view.seat.value && (view.status.value === 'In Progress' || (view.finished.value && playerRows.value.some((r) => r.note)))
    ? [{ key: 'note', title: 'Notes', shown: true, sortValue: (r: PlayerRow) => (r.note ? `0${r.note.toLowerCase()}` : '1') }]
    : []),
])

/** The seat whose editor is open: its row is highlighted. */
const editingSeat = ref<string | null>(null)
const seatOf = (name: string) => data.value!.players.find((p) => p.name === name)!

/** Who can still be added: everyone who can log in, less the players and moderators. */
const newPlayers = computed(() => {
  const d = data.value
  if (!d) return []
  const taken = new Set([...d.players.map((p) => p.name), ...d.moderators.map((m) => m.name)])
  return d.users.filter((u) => u && !taken.has(u))
})

/** Your own comment ("My Comments"), on the seat you hold. */
const myComment = computed(() => (view.seat.value ? (seatOf(view.seat.value).user_comment ?? '') : ''))

// "Edit all seats": the players table's cells become inputs, with one Save for every change.
const bulk = ref(false)
const drafts = ref<Record<string, SeatForm>>({})
watch(bulk, (on) => {
  drafts.value = on ? Object.fromEntries((data.value?.players ?? []).map((p) => [p.name, seatForm(p)])) : {}
})
const changedSeats = computed(() => {
  const out: Record<string, SeatForm> = {}
  for (const p of data.value?.players ?? []) {
    const d = drafts.value[p.name]
    if (d && JSON.stringify(d) !== JSON.stringify(seatForm(p))) out[p.name] = d
  }
  return out
})
const changedCount = computed(() => Object.keys(changedSeats.value).length)
function saveSeats() {
  edits.seats(changedSeats.value)
  bulk.value = false
}
const roleTypes = computed(() => (data.value?.role_types ?? []).map((t) => ({ value: t, title: t || 'None' })))
const DEATHS = [
  { value: '', title: 'Alive' },
  { value: 'Day', title: 'Day' },
  { value: 'Night', title: 'Night' },
]
// The inputs inside the table's cells: no frame, no room for messages, so the rows stay short.
const cell = { variant: 'underlined', density: 'compact', hideDetails: true, singleLine: true } as const
const BULK_DEFAULTS = { VTextField: cell, VSelect: cell, VNumberInput: { ...cell, controlVariant: 'hidden' } }

const nonPlayerColumns: Column<{ id: string; name: string; posts: number }>[] = [
  { key: 'name', title: 'Player', shown: true, locked: true },
  { key: 'posts', title: 'Posts', shown: true, align: 'end' },
]
const nonPlayers = computed(() => (data.value?.non_players ?? []).map((p) => ({ id: p.name, ...p })))

// Sign-up (7.2 mockup): a game in Sign-up with room left, for a player not in it. A game
// only pretending to be in Sign-up (the mockup view) counts as having room, so the link shows.
const full = computed(
  () => game.value?.status === 'Sign-up' && !!game.value.max_players && (data.value?.players.length ?? 0) >= game.value.max_players,
)

// The game's own time zone chart, at the bottom as on the old page (7.2 mockup): the
// zones and everyone's zone from the real chart, kept to this game's players, their
// replacements and its moderators (what GET /api/games/:id/timezones will answer).
// The time zone endpoint needs a login (as the old chart did): logged out, no chart.
const user = useUserStore()
const zoneChart = useQuery(() => ({ ...timezonesQuery, enabled: user.loggedIn }))
const gameZones = computed(() => {
  const chart = zoneChart.data.value
  const d = data.value
  if (!chart || !d) return null
  const names = new Set([...d.players.flatMap((p) => [p.name, ...p.replacements.map((r) => r.name)]), ...d.moderators.map((m) => m.name)])
  return { zones: chart.zones, people: chart.people.filter((p) => names.has(p.name)) }
})

// The chat archive (7.2 mockup, sample rooms): a game's rooms once it's Finished, and
// for its editors any time; counts only then too, so a busy secret room shows nothing
// while the game runs.
const archiveColumns: Column<{ id: number; name: string; messages: number }>[] = [
  { key: 'name', title: 'Room', shown: true, locked: true },
  { key: 'messages', title: 'Messages', shown: true, align: 'end' },
]
const archiveRooms = computed(() => {
  const players = data.value?.players ?? []
  const [a, b] = [players[0]?.name ?? 'Player 1', players[1]?.name ?? 'Player 2']
  return [
    { id: 1, name: 'Wolf Chat', messages: 1412 },
    { id: 2, name: `Mod chat - ${a}`, messages: 86 },
    { id: 3, name: `Mod chat - ${b}`, messages: 41 },
    { id: 4, name: `Player chat - ${a}, ${b}`, messages: 203 },
    { id: 5, name: 'Dead Chat', messages: 655 },
  ]
})
</script>

<template>
  <v-alert v-if="entry.error" type="error" density="compact" class="mb-4">{{ entry.error }}</v-alert>
  <v-progress-linear v-else-if="entry.loading" indeterminate color="primary" class="mb-4" />

  <template v-if="data && game">
    <v-alert type="info" variant="tonal" density="compact" class="mb-3" closable>
      Mockup for approval: game {{ game.number }} from the dev VM (its copy of the site is from December 16). Pick who is
      looking below. The pencils open editors: a save changes this page until you reload and says what the real site
      would send. Action links say what they would do and change nothing; links to other pages go to the old addresses
      unless they're part of this mockup (tally and vote log).
      <div class="mt-1">
        <b>New for step 7.2:</b> the Sign-up box (pick "Another player" or "A player", then "Sign-up"); the posts pages
        (click any "posts" link); the Chat Rooms list (a Finished game, or the moderator; sample rooms); and the game's
        own time zone chart at the bottom.
      </div>
    </v-alert>
    <MockViewBar :seat="view.seat.value" :real-status="game.status" />

    <h1 class="mb-3">
      <template v-if="game.number">{{ game.number }}) </template>{{ game.title }}
      <FieldEditor v-if="view.edit.value" what="the title" :value="game.title" width="420" @save="edits.title">
        <template #default="{ model }">
          <v-text-field v-model="model.value" label="Title" :rules="[(v: string) => !!v.trim() || 'A game needs a title']" autofocus />
        </template>
      </FieldEditor>
    </h1>

    <v-row>
      <v-col cols="12" md="7">
        <GameDetailsTable :data="data" :view="view" :thread="thread" :edits="edits" />
      </v-col>

      <v-col cols="12" md="5">
        <ModControls v-if="view.showsModControls.value" :data="data" :view="view" :edits="edits" />

        <!-- Sign-up (the old "Sign Me UP!!!", "Confirm" and "Remove me" links). -->
        <v-table v-if="view.status.value === 'Sign-up' && (view.seat.value || view.viewer.value === 'other')" class="mb-4">
          <thead><tr><th class="text-center">Sign-up</th></tr></thead>
          <tbody>
            <tr>
              <td class="text-center py-2">
                <template v-if="view.seat.value">
                  You're signed up for this game.
                  <div v-if="game.automod_id"><ActionLink action="confirm you're still coming (Cassandra asks automod sign-ups to confirm)">Confirm</ActionLink></div>
                  <div><ActionLink action="take you off this game's sign-up list, after you confirm">Remove me</ActionLink></div>
                </template>
                <ActionLink v-else-if="!full" action="sign you up for this game">Sign Me UP!!!</ActionLink>
                <template v-else>This game is full.</template>
              </td>
            </tr>
          </tbody>
        </v-table>

        <v-table v-if="view.showsMyComments.value">
          <thead>
            <tr>
              <th class="text-center">
                My Comments
                <FieldEditor what="your comment" :value="myComment" width="420" location="bottom end" @save="(t) => edits.myComment(view.seat.value!, t)">
                  <template #default="{ model }">
                    <v-textarea v-model="model.value" label="Your comment on this game" rows="3" auto-grow max-rows="10" counter autofocus />
                  </template>
                </FieldEditor>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="text-center">
                The comments you write here will be publicly viewable on
                <a :href="`${playerUrl(view.seat.value!)}/games_played`">your game page</a> after the game is finished.
              </td>
            </tr>
            <tr><td class="my-comment">{{ myComment || '&nbsp;' }}</td></tr>
          </tbody>
        </v-table>
      </v-col>
    </v-row>

    <div class="links my-4">
      <div>
        <a :href="`https://boardgamegeek.com/thread/${game.thread_id}`">Go to Game Thread</a>
        <template v-if="view.status.value !== 'Sign-up' && data.last_article_id">
          : <a :href="articleUrl(data.last_article_id)">Last retrieved post</a>
        </template>
      </div>
      <div v-if="game.automod_id"><a :href="`/automod/template/${game.automod_id}`">Automod Template #{{ game.automod_id }}</a></div>
      <div v-if="game.auto_vt !== 'No'">
        <router-link :to="gameLink('/tally')">Vote Tally</router-link> :
        <router-link :to="gameLink('/tally', { by: 'voter' })">Inverted Tally</router-link> :
        <router-link :to="gameLink('/votes')">Vote Log</router-link> :
        <a :href="`/game/${thread}/votes/json`">JSON</a> :
        <a :href="`/game/${thread}/voteviewer`">VoteViewer</a>
      </div>
      <div v-if="data.chat_rooms"><a :href="`/game/${thread}/chat`">Cassandra Communication System</a></div>
      <div><ActionLink action="open the form to GeekMail every player">GeekMail Players</ActionLink></div>
    </div>

    <v-row>
      <v-col cols="12" :md="data.wolfy_awards.length ? 9 : 12">
        <v-defaults-provider :defaults="bulk ? BULK_DEFAULTS : {}">
        <ClassicTable
          id="game.players"
          :game="thread"
          title="Players"
          :columns="playerColumns"
          :rows="playerRows"
          :row-props="(r) => ({ class: [r.alive ? 'alive' : '', r.name === editingSeat ? 'editing' : ''] })"
          empty="No players yet."
          class="mb-4"
        >
          <template #title>
            Players ({{ view.status.value === 'Sign-up' ? `${data.players.length}/${game.max_players}` : `${data.players_alive}/${data.players.length}` }}){{ ' ' }}<router-link :to="gameLink(`/${view.edit.value ? 'all' : 'users'}`)">({{ data.total_posts }} posts)</router-link>
            <FieldEditor v-if="view.edit.value && !bulk" what="the player list" :value="null as string | null" @save="(n) => n && edits.addPlayer(n)">
              <template #default="{ model }">
                <v-autocomplete v-model="model.value" :items="newPlayers" label="Add a player" autofocus />
              </template>
            </FieldEditor>
            <v-btn v-if="view.edit.value && !bulk" size="x-small" variant="outlined" :prepend-icon="mdiTableEdit" class="bulk-button ml-3" @click="bulk = true">Edit all seats</v-btn>
          </template>

          <template #item.edit="{ item }">
            <SeatEditor v-if="!bulk" :data="data" :player="seatOf(item.name)" :edits="edits" @update:open="(o) => (editingSeat = o ? item.name : null)" />
          </template>

          <template v-if="bulk" #item.roleName="{ item }">
            <v-text-field v-model="drafts[item.name]!.roleName" :aria-label="`${item.name}'s role name`" min-width="120" />
          </template>
          <template v-if="bulk" #item.roleType="{ item }">
            <v-select v-model="drafts[item.name]!.roleType" :items="roleTypes" :aria-label="`${item.name}'s role type`" min-width="110" />
          </template>
          <template v-if="bulk" #item.alias="{ item }">
            <v-text-field v-model="drafts[item.name]!.alias" :aria-label="`${item.name}'s alias`" min-width="100" />
          </template>
          <template v-if="bulk" #item.death="{ item }">
            <div class="d-flex ga-1">
              <v-select v-model="drafts[item.name]!.deathPhase" :items="DEATHS" :aria-label="`${item.name}: died`" min-width="78" />
              <v-number-input
                v-model="drafts[item.name]!.deathDay"
                :min="0"
                :disabled="!drafts[item.name]!.deathPhase"
                :aria-label="`${item.name}: died on day`"
                min-width="36"
                max-width="44"
              />
            </div>
          </template>

          <template #item.repl="{ item }">
            <ActionLink v-if="item.needReplace" :action="`sign you up to replace ${item.name} (after you confirm)`" title="Click to Replace this Player">
              <img src="/images/i_replace.png" alt="Replace this player" />
            </ActionLink>
            <ActionLink v-else-if="item.own || view.edit.value" :action="`ask for a replacement for ${item.name} (after you confirm)`" title="Click to Request a Replacement">
              <img src="/images/replace_me.png" alt="Request a replacement" />
            </ActionLink>
          </template>

          <template #item.name="{ item }">
            <!-- {{ ' ' }}: Vue drops a line break between two tags, and with it the space. -->
            <a :href="playerUrl(item.name)">{{ item.name }}</a>{{ ' ' }}<router-link :to="postsUrl(thread, item.name)">({{ item.ownPosts }} posts)</router-link>
            <div v-if="item.replacements.length">
              (replaced by
              <template v-for="(r, i) in item.replacements" :key="r.name">
                <template v-if="i">, </template>
                <a :href="playerUrl(r.name)">{{ r.name }}</a>{{ ' ' }}<router-link :to="postsUrl(thread, r.name)">({{ r.posts }} posts)</router-link> on {{ r.on }}</template>)
            </div>
          </template>

          <template #item.alias="{ item }">
            <span :style="item.aliasColor ? { color: item.aliasColor } : undefined">{{ item.alias }}</span>
          </template>

          <template #item.note="{ item }"><NoteCell :seat="item.name" :note="item.note" :readonly="view.status.value !== 'In Progress'" @save="(t) => notes.set(thread, item.name, t)" /></template>

          <template #item.team="{ item }">
            <div v-if="bulk" class="d-flex ga-1">
              <v-select v-model="drafts[item.name]!.team" :items="['Good', 'Evil', 'Other']" :aria-label="`${item.name}'s team`" min-width="72" />
              <v-select
                :model-value="drafts[item.name]!.result ?? ''"
                :items="[{ value: '', title: 'Team\'s' }, 'Won', 'Lost']"
                :aria-label="`${item.name}'s result`"
                min-width="72"
                @update:model-value="(r: string) => (drafts[item.name]!.result = (r || null) as 'Won' | 'Lost' | null)"
              />
            </div>
            <template v-else>{{ item.team }}
            <b v-if="item.override" :title="`The moderator recorded a ${item.override === 'Won' ? 'win' : 'loss'} for this player`">({{ item.override }})</b></template>
          </template>
        </ClassicTable>
        </v-defaults-provider>

        <!-- "Edit all seats": one Save for the whole table, kept in view at the bottom of the window. -->
        <v-sheet v-if="bulk" border elevation="6" class="bulk-bar d-flex align-center ga-2 pa-2 mb-4">
          {{ changedCount ? `${changedCount} seat${changedCount === 1 ? '' : 's'} changed` : 'No changes yet' }}
          <v-spacer />
          <v-btn @click="bulk = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!changedCount" @click="saveSeats">Save all</v-btn>
        </v-sheet>
      </v-col>

      <v-col v-if="data.wolfy_awards.length" cols="12" md="3">
        <v-table>
          <thead><tr><th class="text-center">Wolfy Awards</th></tr></thead>
          <tbody>
            <tr v-for="a in data.wolfy_awards" :key="`${a.award}-${a.year}`">
              <td><a :href="articleUrl(a.award_post)">{{ a.award }} ({{ a.year }})</a></td>
            </tr>
          </tbody>
        </v-table>
      </v-col>
    </v-row>

    <v-row v-if="nonPlayers.length">
      <v-col cols="12" md="4">
        <ClassicTable id="game.nonPlayers" :game="thread" title="Non-Players who posted" :columns="nonPlayerColumns" :rows="nonPlayers">
          <template #item.name="{ item }">
            <a :href="playerUrl(item.name)">{{ item.name }}</a>
          </template>
          <template #item.posts="{ item }">
            <router-link :to="postsUrl(thread, item.name)">{{ item.posts }}</router-link>
          </template>
        </ClassicTable>
      </v-col>
    </v-row>

    <v-row v-if="data.chat_rooms && (view.finished.value || view.edit.value)">
      <v-col cols="12" md="4">
        <ClassicTable id="game.chatArchive" :game="thread" title="Chat Rooms" :columns="archiveColumns" :rows="archiveRooms">
          <template #item.name="{ item }">
            <a :href="`/game/${thread}/chat?room=${item.id}`">{{ item.name }}</a>
          </template>
          <template #item.messages="{ item }">{{ item.messages.toLocaleString() }}</template>
        </ClassicTable>
      </v-col>
    </v-row>

    <div v-if="gameZones" class="mt-6">
      <ZoneChart :chart="gameZones" title="Player Time Zone Chart" heading="h3" />
    </div>
  </template>
</template>

<style scoped>
/* "Edit all seats", in the players table's title line. */
.bulk-button {
  vertical-align: middle;
  font-weight: normal;
  background: #ffffff;
}
.bulk-bar {
  position: sticky;
  bottom: 0;
  z-index: 2;
}
.my-comment {
  white-space: pre-line;
}
/* The old players table: the living on white, the dead on the lavender cell color. */
:deep(tr.alive > td) {
  background: #ffffff !important;
}
/* The seat whose editor is open. */
:deep(tr.editing > td) {
  background: #fff6c8 !important;
}
</style>
