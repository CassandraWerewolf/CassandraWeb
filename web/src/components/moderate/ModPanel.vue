<!-- The game page's Moderator Controls panel, for the game's editors while it isn't
     Finished or Canceled (and for level 1 admins, to close an abandoned game). Each
     tool is a classic link whose form opens next to it (FieldEditor, or a v-menu); the
     tall ones open beside it so they fit a laptop screen. Every save is an API call;
     the server decides who may do what (moderators only for the vote counter, cancel
     and delete; level 1 for closing), and its refusal shows in the page's message.
     Chat setup (7.5) and physics (7.6) are pages of their own, linked from here. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { GameEdit, GameSeat, GameSettings, GameSummary, OrderTargetType, SeatOrderSetup, VoteCounter } from 'cassy-shared/api'
import { ApiError, assignRoles, cancelGame, closeGame, deleteGame, geekMailRecipients, orderSetupSave, recountVotes, sendGeekMail, setGameSettings, setVoteCounter } from 'cassy-shared/client'
import { orderSetupQuery } from 'cassy-shared/queries'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BggSendMenu from '@/components/BggSendMenu.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import OrderLogDialog from '@/components/moderate/OrderLogDialog.vue'
import type { Save } from '@/components/moderate/GameDetails.vue'
import { holderName } from '@/lib/moderate'
import { useUserStore } from '@/stores/user'

const props = defineProps<{
  g: GameSummary
  edit: GameEdit | null
  seats: GameSeat[]
  save: Save
  /** Shows a sentence in the page's message (a GeekMail sent). */
  notify: (text: string) => void
}>()
const router = useRouter()
const id = computed(() => props.g.id)
const status = computed(() => props.g.status)
const running = computed(() => status.value === 'In Progress')
const signUp = computed(() => status.value === 'Sign-up')
/** Moderators only (not admins): the vote counter and delete, as the old pages. */
const moderator = computed(() => props.edit?.you.isModerator ?? false)
const user = useUserStore()
/**
 * Cancel: a game in Sign-up, by its moderators or a level 1 admin (game_cancel's own rule,
 * as cancel_game.php). An automod game's only moderator is Cassandra, so admins need it.
 */
const canCancel = computed(() => signUp.value && (moderator.value || user.level === 1))
const editor = computed(() => props.g.you.canEdit && props.edit !== null && (signUp.value || running.value))
const shown = computed(() => editor.value || canCancel.value || (running.value && props.g.you.canClose))

// ---------------------------------------------------------------------------
// Randomly Assign Roles: one role per seat; the server deals them out at random.

interface RoleRow {
  name: string
  hidden: boolean
}
const roleForm = computed<RoleRow[]>(() => {
  const typed = props.seats.map((s) => s.roleName ?? '').filter((r) => r)
  const rows = props.seats.map((_, i) => ({ name: typed[i] ?? '', hidden: false }))
  return rows.sort((a, b) => a.name.localeCompare(b.name))
})
const rolesReady = (rows: RoleRow[]) => rows.length > 0 && rows.every((r) => r.name.trim() !== '')
function saveRoles(rows: RoleRow[]) {
  props.save(() => assignRoles(id.value, { roles: rows.map((r) => ({ name: r.name, hidden: r.hidden })) }), 'The roles are dealt out: see the players table.')
}

// ---------------------------------------------------------------------------
// Remove, cancel, close.

function removeGame() {
  props.save(async () => {
    await deleteGame(id.value)
    await router.push('/me/games')
  }, 'The game is deleted.')
}
const cancel = () => props.save(() => cancelGame(id.value), 'The game is canceled. Cassandra will edit her sign-up post to say so.')
const close = () => props.save(() => closeGame(id.value), 'The game is closed (Finished).')

// ---------------------------------------------------------------------------
// The vote counter, and forcing a tally post.

const counterForm = computed<VoteCounter>(() => ({ ...(props.edit?.voteCounter ?? { mode: 'No', nightfall: true, noKill: true }) }))
const counterModes = [
  { value: 'No', title: 'Off' },
  { value: 'lhlv', title: 'On: ties go to the Longest Held Last Vote' },
  { value: 'lhv', title: 'On: ties go to the Longest Held Vote' },
]
function saveCounter(f: VoteCounter) {
  props.save(
    () => setVoteCounter(id.value, f),
    f.mode === 'No' ? 'The vote counter is off.' : 'The vote counter is on. Cassandra will post its rules in the thread.',
  )
}
/** Cassandra re-reads the thread now and posts the tally (the old "Force Vote Tally Post"). */
const recount = () =>
  props.save(() => recountVotes(id.value), 'Cassandra is reading the thread now; the tally is posted within a minute or two.')

// ---------------------------------------------------------------------------
// Settings: the API takes all five together, so each editor sends the others as they are.

const settings = computed<GameSettings>(() => ({
  ...(props.edit?.settings ?? { aliasDisplay: 'None', voteByAlias: false, physByAlias: false, missingHours: null, dawnChatReset: false }),
}))
function saveSettings(change: Partial<GameSettings>, done: string) {
  props.save(() => setGameSettings(id.value, { ...settings.value, ...change }), done)
}
const aliasDisplays = [
  { value: 'None', title: 'No aliases' },
  { value: 'Private', title: 'Private: only the player and the moderators see it' },
  { value: 'Public', title: 'Public: everyone sees it' },
]

// ---------------------------------------------------------------------------
// The Game Order Assistant: each seat's actions, targets, note and group.

const setupQ = useQuery(() => ({ ...orderSetupQuery(id.value), enabled: editor.value }))
const setupForm = computed(() => (setupQ.data.value ?? []).map((s) => ({ ...s })))
const targetTypes: { value: OrderTargetType; title: string }[] = [
  { value: 'none', title: 'Nobody' },
  { value: 'alive', title: 'The living' },
  { value: 'dead', title: 'The dead' },
  { value: 'all', title: 'Anyone' },
]
function saveSetup(rows: SeatOrderSetup[]) {
  const before = new Map((setupQ.data.value ?? []).map((s) => [s.seatId, s]))
  const changed = rows.filter((r) => {
    const b = before.get(r.seatId)
    return !b || b.actions !== r.actions || b.targetType !== r.targetType || b.noteAllowed !== r.noteAllowed || (b.groupName ?? '') !== (r.groupName ?? '')
  })
  if (!changed.length) return
  props.save(
    () =>
      orderSetupSave(id.value, {
        seats: changed.map((r) => ({ seatId: r.seatId, actions: r.actions, targetType: r.targetType, noteAllowed: r.noteAllowed, groupName: r.groupName?.trim() || null })),
      }),
    `The order setup is saved for ${changed.length} seat${changed.length === 1 ? '' : 's'}.`,
  )
}
const CELL_INPUTS = {
  VTextField: { variant: 'underlined', density: 'compact', singleLine: true, hideDetails: true },
  VSelect: { variant: 'underlined', density: 'compact', singleLine: true, hideDetails: true },
}
const logOpen = ref(false)

// ---------------------------------------------------------------------------
// GeekMail players (the old "PM Players"): one mail, sent on BGG as you, to the players
// (or only the living ones) and the game's other moderators. The server decides who.

const mailSubject = ref('')
const mailMessage = ref('')
const mailAliveOnly = ref(false)
const mailTo = ref<string[] | null>(null)
const mailToError = ref<string | null>(null)
async function loadRecipients() {
  mailTo.value = null
  mailToError.value = null
  try {
    mailTo.value = (await geekMailRecipients(id.value, mailAliveOnly.value)).names
  } catch (e) {
    mailToError.value = e instanceof ApiError ? e.message : "The list couldn't be loaded; try again."
  }
}
function mailOpened(open: boolean) {
  if (open) void loadRecipients()
}
watch(mailAliveOnly, () => void loadRecipients())
const mailReady = computed(() => mailSubject.value.trim() !== '' && mailMessage.value.trim() !== '' && (mailTo.value?.length ?? 0) > 0)
async function sendMail(password: { bggPassword?: string; remember: boolean }) {
  const r = await sendGeekMail(id.value, { subject: mailSubject.value, message: mailMessage.value, aliveOnly: mailAliveOnly.value, ...password })
  mailSubject.value = ''
  mailMessage.value = ''
  return `Your GeekMail went to ${r.sentTo} ${r.sentTo === 1 ? 'person' : 'people'} on BGG.`
}

// ---------------------------------------------------------------------------
// The Random Selector Tool: picks happen in the browser and send nothing, as before.

const pickCount = ref(1)
const pickFrom = ref<string[]>([])
const picked = ref<string[] | null>(null)
const holders = computed(() => props.seats.map(holderName).sort((a, b) => a.localeCompare(b)))
const allPicked = computed({
  get: () => pickFrom.value.length === holders.value.length,
  set: (all: boolean) => (pickFrom.value = all ? [...holders.value] : []),
})
function pick() {
  const pool = [...pickFrom.value]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  picked.value = pool.slice(0, pickCount.value)
}
</script>

<template>
  <v-table v-if="shown" class="mb-4">
    <thead>
      <tr><th class="text-center">Moderator Controls</th></tr>
    </thead>
    <tbody>
      <tr>
        <td class="text-center controls">
          <template v-if="editor">
            <div><router-link to="/help/moderators">Moderator's Guide</router-link></div>
            <div v-if="seats.length">
              <FieldEditor what="the roles" title="Randomly assign roles" :value="roleForm" ok-text="Deal the roles" allow-pristine :valid="rolesReady" width="440" location="start" @save="saveRoles">
                <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Randomly Assign Roles</a></template>
                <template #default="{ model }">
                  <p class="text-caption mb-2">
                    Type one role for each seat ({{ seats.length }}). Cassandra deals them out at random and saves them on the seats; the
                    players table then shows who got what. Tick "hidden" for a role the player isn't told: it goes in your comment for
                    that seat instead of its role name.
                  </p>
                  <div class="d-flex text-caption font-weight-bold mb-1">Roles<v-spacer /><span class="hidden-head">Hidden</span></div>
                  <div class="scroll">
                    <div v-for="(r, i) in model.value" :key="i" class="d-flex align-center ga-1 role-row">
                      <v-text-field v-model="r.name" :aria-label="`Role ${i + 1}`" density="compact" hide-details />
                      <v-checkbox-btn v-model="r.hidden" :aria-label="`Role ${i + 1} is hidden`" density="compact" class="flex-grow-0" />
                    </div>
                  </div>
                </template>
              </FieldEditor>
            </div>

            <div v-if="signUp && moderator">
              <FieldEditor what="this game" title="Remove this game?" :value="null" ok-text="Remove game" ok-color="error" allow-pristine location="bottom end" @save="removeGame">
                <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Remove this game from the Cassandra Database</a></template>
                <template #default>
                  <p class="text-body-2">This deletes the game from Cassandra with its sign-ups and chat rooms. It can't be undone.</p>
                </template>
              </FieldEditor>
            </div>

            <div v-if="g.threadId"><router-link :to="`/game/${g.threadId}/physics`">Activate/Configure Physics System</router-link></div>
            <div v-if="g.threadId"><router-link :to="`/game/${g.threadId}/chat/setup`">Activate/Configure Game Communications System</router-link></div>

            <template v-if="moderator">
              <div>
                <FieldEditor what="the vote counter" title="Automatic vote counter" :value="counterForm" width="400" location="bottom end" @save="saveCounter">
                  <template #activator="{ props: menu }">
                    <a v-bind="menu" href="#" @click.prevent>{{ g.autoVt === 'No' ? 'Activate Auto Vote Tally' : 'Auto Vote Tally Settings' }}</a>
                  </template>
                  <template #default="{ model }">
                    <v-select v-model="model.value.mode" :items="counterModes" label="Vote counter" class="mb-2" />
                    <v-checkbox v-model="model.value.nightfall" label="Allow nightfall votes" :disabled="model.value.mode === 'No'" />
                    <v-checkbox v-model="model.value.noKill" label="Allow no day kill votes" :disabled="model.value.mode === 'No'" />
                    <p class="text-caption mt-2 mb-0">When the counter is turned on or its rules change, Cassandra posts the rules in the game thread.</p>
                  </template>
                </FieldEditor>
              </div>
              <div v-if="running && g.autoVt !== 'No'">
                <FieldEditor what="the vote tally" title="Post the vote tally now?" :value="null" ok-text="Post tally" allow-pristine location="bottom end" @save="recount">
                  <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Force Vote Tally Post</a></template>
                  <template #default>
                    <p class="text-body-2">Cassandra reads the thread now and posts the current tally. It can take a minute or two.</p>
                  </template>
                </FieldEditor>
              </div>
            </template>

            <div>
              <FieldEditor what="the game orders" title="Game Order Assistant" :value="setupForm" width="820" location="start" @save="saveSetup">
                <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Activate/Modify Game Order Assistant</a></template>
                <template #default="{ model }">
                  <p class="text-caption mb-2">
                    <b>Actions</b> fit "Player: ____ Player"; put commas between them for more than one. <b>Targets</b> is who they may pick.
                    <b>Note</b> lets them add a few words. Players with the same <b>group</b> (wolves, masons) see each other's orders.
                  </p>
                  <div class="scroll tall">
                    <v-defaults-provider :defaults="CELL_INPUTS">
                      <v-table density="compact" fixed-header height="100%">
                        <thead>
                          <tr><th>Player</th><th>Actions</th><th>Targets</th><th class="text-center">Note</th><th>Group</th></tr>
                        </thead>
                        <tbody>
                          <tr v-for="s in model.value" :key="s.seatId" :class="{ dead: !s.alive }">
                            <td class="text-no-wrap">{{ s.player }}<template v-if="s.locked"> 🔒</template></td>
                            <td><v-text-field v-model="s.actions" :aria-label="`${s.player}: actions`" min-width="180" /></td>
                            <td><v-select v-model="s.targetType" :items="targetTypes" :aria-label="`${s.player}: targets`" min-width="110" /></td>
                            <td class="text-center"><v-checkbox-btn v-model="s.noteAllowed" :aria-label="`${s.player}: note`" class="d-inline-flex" /></td>
                            <td>
                              <v-text-field
                                :model-value="s.groupName ?? ''"
                                :aria-label="`${s.player}: group`"
                                min-width="100"
                                @update:model-value="(v: string) => (s.groupName = v || null)"
                              />
                            </td>
                          </tr>
                        </tbody>
                      </v-table>
                    </v-defaults-provider>
                  </div>
                </template>
              </FieldEditor>
            </div>
            <div v-if="running"><a href="#" @click.prevent="logOpen = true">Game Order Log</a></div>

            <div v-if="running">
              <FieldEditor
                what="the missing player warning"
                title="Missing Player Warning"
                :value="settings.missingHours"
                location="bottom end"
                @save="(h) => saveSettings({ missingHours: h || null }, h ? `Players are marked missing after ${h} hours without a post.` : 'The missing player warning is off.')"
              >
                <template #activator="{ props: menu }">
                  <a v-bind="menu" href="#" @click.prevent>{{ settings.missingHours ? `Missing Player Warning: ${settings.missingHours}hrs` : 'Activate Missing Player Warning System' }}</a>
                </template>
                <template #default="{ model }">
                  <v-number-input v-model="model.value" label="Warn when a player hasn't posted for (hours)" :min="1" :max="9999" control-variant="split" hint="Empty turns the warning off." persistent-hint autofocus />
                </template>
              </FieldEditor>
            </div>

            <div>
              <FieldEditor
                what="the alias settings"
                title="Alias settings"
                :value="{ aliasDisplay: settings.aliasDisplay, voteByAlias: settings.voteByAlias, physByAlias: settings.physByAlias }"
                width="400"
                location="bottom end"
                @save="(f) => saveSettings(f, 'The alias settings are saved.')"
              >
                <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Activate/Modify Alias Settings</a></template>
                <template #default="{ model }">
                  <v-select v-model="model.value.aliasDisplay" :items="aliasDisplays" label="Show aliases" />
                  <v-checkbox v-model="model.value.voteByAlias" label="Use aliases for voting" :disabled="model.value.aliasDisplay === 'None'" />
                  <v-checkbox v-model="model.value.physByAlias" label="Use aliases for physics" :disabled="model.value.aliasDisplay === 'None'" />
                  <p class="text-caption mt-2 mb-0">Give each player their alias and color from the pencil on their seat.</p>
                </template>
              </FieldEditor>
            </div>

            <div>
              <FieldEditor
                what="the dawn chat reset"
                title="Dawn chat reset"
                :value="settings.dawnChatReset"
                allow-pristine
                width="360"
                location="bottom end"
                @save="(on) => saveSettings({ dawnChatReset: on }, on ? 'Post limits now reset at each dawn.' : 'Post limits no longer reset at dawn.')"
              >
                <template #activator="{ props: menu }">
                  <a v-bind="menu" href="#" @click.prevent>Dawn Chat Reset: {{ settings.dawnChatReset ? 'On' : 'Off' }}</a>
                </template>
                <template #default="{ model }">
                  <v-switch v-model="model.value" :label="model.value ? 'On' : 'Off'" color="primary" inset hide-details />
                  <p class="text-caption mt-2 mb-0">
                    When on, every chat room's post limits start over at each dawn, and rooms locked by their limit unlock (Secure locks stay).
                  </p>
                </template>
              </FieldEditor>
            </div>

            <div v-if="moderator">
              <BggSendMenu link-text="GeekMail players" title="GeekMail players" width="480" location="start" :ready="mailReady" :send="sendMail" @sent="notify" @update:open="mailOpened">
                <v-checkbox v-if="!signUp" v-model="mailAliveOnly" label="Only living players" />
                <p class="text-caption mb-2">
                  <b>To:</b>
                  <template v-if="mailToError">{{ mailToError }}</template>
                  <template v-else-if="mailTo === null">…</template>
                  <template v-else-if="mailTo.length">{{ mailTo.join(', ') }}</template>
                  <template v-else>nobody</template>
                  <br />One GeekMail to everyone listed (the game's other moderators too), with a "Cc:" line naming them all at the top.
                </p>
                <v-text-field v-model="mailSubject" label="Subject" maxlength="100" />
                <v-textarea v-model="mailMessage" label="Message" rows="6" auto-grow max-rows="14" counter="10000" maxlength="10000" />
              </BggSendMenu>
            </div>

            <div>
              <v-menu :close-on-content-click="false" scroll-strategy="reposition" location="start" offset="4">
                <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Random Selector Tool</a></template>
                <v-card width="380" border class="field-editor">
                  <v-card-title class="editor-title">Random Selector Tool</v-card-title>
                  <v-card-text class="pt-2 pb-0">
                    <p class="text-caption mb-2">Pick players at random from the ones you tick. Nothing is saved or posted.</p>
                    <v-number-input v-model="pickCount" label="How many" :min="1" :max="Math.max(1, pickFrom.length)" control-variant="split" density="compact" variant="outlined" hide-details class="mb-2" />
                    <v-checkbox v-model="allPicked" label="Select all" density="compact" hide-details />
                    <div class="scroll picks">
                      <v-checkbox v-for="h in holders" :key="h" v-model="pickFrom" :value="h" :label="h" density="compact" hide-details />
                    </div>
                    <v-alert v-if="picked" type="success" variant="tonal" density="compact" class="mt-2"><b>Picked:</b> {{ picked.join(', ') }}</v-alert>
                  </v-card-text>
                  <v-card-actions>
                    <v-spacer />
                    <v-btn color="primary" :disabled="pickFrom.length < pickCount" @click="pick">{{ picked ? 'Pick again' : 'Pick' }}</v-btn>
                  </v-card-actions>
                </v-card>
              </v-menu>
            </div>
          </template>

          <div v-if="canCancel">
            <FieldEditor what="this game" title="Cancel this game?" :value="''" ok-text="Cancel game" ok-color="error" :valid="(v) => v.trim().toUpperCase() === 'CANCEL'" location="bottom end" @save="cancel">
              <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Cancel this game</a></template>
              <template #default="{ model }">
                <p class="text-body-2 mb-3">The game is marked Canceled for good, and Cassandra edits her sign-up post to say so.</p>
                <v-text-field v-model="model.value" label="Type CANCEL to confirm" autofocus />
              </template>
            </FieldEditor>
          </div>

          <div v-if="running && g.you.canClose">
            <FieldEditor what="this game" title="Close this game?" :value="null" ok-text="Close game" ok-color="error" allow-pristine location="bottom end" @save="close">
              <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Close this abandoned game (admins)</a></template>
              <template #default>
                <p class="text-body-2">
                  For a game its moderators left unfinished: it becomes Finished where it stands (phase and day kept), so its roles show
                  to everyone. Set the winner afterwards if it's known.
                </p>
              </template>
            </FieldEditor>
          </div>
        </td>
      </tr>
    </tbody>
  </v-table>

  <OrderLogDialog v-model="logOpen" :game-id="g.id" :today="g.day" />
</template>

<style scoped>
.controls > div {
  padding: 1px 0;
}
/* Long lists scroll inside the editor, so the editor fits beside its link on a laptop
   screen instead of being shifted over it. */
.scroll {
  max-height: min(300px, 40vh);
  overflow-y: auto;
}
.scroll.tall {
  max-height: min(420px, 55vh);
}
.picks {
  max-height: 220px;
  display: grid;
  grid-template-columns: 1fr 1fr;
}
.role-row {
  margin-bottom: 4px;
}
.hidden-head {
  width: 56px;
  text-align: center;
  white-space: nowrap;
}
.role-row :deep(.v-input) {
  margin-bottom: 0 !important;
}
tr.dead td {
  color: #777;
}
.editor-title {
  font-size: 13px;
  font-weight: bold;
  line-height: 1.4;
  padding-bottom: 0;
}
</style>
