<!-- The game page's Moderator Controls panel (the moderator, while the game isn't
     Finished). Each tool is a classic link that opens its form right under it (an
     anchored FieldEditor, or a v-menu for the Random Selector), instead of the old
     floating box at the top of the panel. The tall ones (roles, game orders, random
     selector) open beside their link instead, over the details table, so they fit a
     laptop screen without covering the link. The links are plain <a href="#"> like
     ActionLink; everything else is Vuetify. Physics and Game Communications are pages of
     their own and still go to the old site. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FieldEditor from '@/components/FieldEditor.vue'
import type { GameData, SeatOrders } from '@/lib/game'
import { shuffleRoles, type AliasForm, type GameEdits, type RoleForm, type TallyForm } from '@/lib/gameEdits'
import type { GameViewer } from '@/lib/gameViewer'

const props = defineProps<{ data: GameData; view: GameViewer; edits: GameEdits }>()
const view = props.view
const game = computed(() => props.data.game)
const status = computed(() => view.status.value)
const route = useRoute()
const router = useRouter()

/** Who holds each seat now: its last replacement, or the player. */
const holder = (p: GameData['players'][number]) => p.replacements.at(-1)?.name ?? p.name
const seats = computed(() => props.data.players.map((p) => p.name))

// Randomly Assign Roles: one role per seat, starting from the role names already typed.
const roleForm = computed<RoleForm>(() => ({
  roles: props.data.players.map((p) => p.role_name ?? '').sort((a, b) => a.localeCompare(b)).map((name) => ({ name, hidden: false })),
  shuffle: null,
}))
const rolesReady = (f: RoleForm) => !!f.shuffle

// A game can be removed only before it starts (delete_game.php's rule; the old panel showed the link anyway).
const removable = computed(() => status.value === 'Scheduled' || status.value === 'Sign-up')
function removeGame() {
  props.edits.deleteGame()
  router.push('/')
}
function cancelGame() {
  props.edits.cancelGame()
  // Drop the mockup's "as if Sign-up", so the page shows the game as Canceled.
  if (route.query.status) router.replace({ query: { ...route.query, status: undefined } })
}

const tallyForm = computed<TallyForm>(() => ({ tiebreak: 'lhlv', nightfall: true, noKill: true }))
const aliasForm = computed<AliasForm>(() => ({
  display: game.value.alias_display,
  votes: game.value.vote_by_alias === 'Yes',
  physics: game.value.phys_by_alias === 'Yes',
}))
const aliasDisplays = [
  { value: 'None', title: 'No aliases' },
  { value: 'Private', title: 'Private: only the player and the moderator see it' },
  { value: 'Public', title: 'Public: everyone sees it' },
]
const CELL_INPUTS = {
  VTextField: { variant: 'underlined', density: 'compact', singleLine: true },
  VSelect: { variant: 'underlined', density: 'compact', singleLine: true },
}
const ordersForm = computed<Record<string, SeatOrders>>(() =>
  Object.fromEntries(props.data.players.map((p) => [p.name, { ...p.orders }])),
)

// The Random Selector Tool: picks happen in the browser and send nothing, as before.
const pickCount = ref(1)
const pickFrom = ref<string[]>([])
const picked = ref<string[] | null>(null)
const holders = computed(() => props.data.players.map(holder).sort((a, b) => a.localeCompare(b)))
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
  <v-table class="mb-4">
    <thead>
      <tr><th class="text-center">Moderator Controls</th></tr>
    </thead>
    <tbody>
      <tr>
        <td class="text-center controls">
          <div>
            <FieldEditor
              what="the roles"
              title="Randomly assign roles"
              :value="roleForm"
              ok-text="Assign roles"
              :valid="rolesReady"
              width="640"
              location="start"
              @save="(f) => edits.assignRoles(f.shuffle!)"
            >
              <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Randomly Assign Roles</a></template>
              <template #default="{ model }">
                <p class="text-caption mb-2">
                  Type one role for each seat, then Shuffle to see who gets what. Tick "hidden" for a role the player isn't
                  told: it goes in your comment for that seat instead of its role name.
                </p>
                <v-row density="compact">
                  <v-col cols="6">
                    <div class="d-flex text-caption font-weight-bold mb-1">
                      Roles ({{ model.value.roles.length }})<v-spacer /><span class="hidden-head">Hidden</span>
                    </div>
                    <div class="scroll">
                      <div v-for="(r, i) in model.value.roles" :key="i" class="d-flex align-center ga-1 role-row">
                        <v-text-field
                          v-model="r.name"
                          :aria-label="`Role ${i + 1}`"
                          hide-details
                          @update:model-value="model.value.shuffle = null"
                        />
                        <v-checkbox-btn
                          v-model="r.hidden"
                          :aria-label="`Role ${i + 1} is hidden`"
                          density="compact"
                          class="flex-grow-0"
                          @update:model-value="model.value.shuffle = null"
                        />
                      </div>
                    </div>
                  </v-col>
                  <v-col cols="6">
                    <div class="d-flex align-center mb-1">
                      <span class="text-caption font-weight-bold">Who gets what</span>
                      <v-spacer />
                      <v-btn size="small" variant="outlined" color="primary" @click="model.value.shuffle = shuffleRoles(seats, model.value.roles)">
                        {{ model.value.shuffle ? 'Shuffle again' : 'Shuffle' }}
                      </v-btn>
                    </div>
                    <div class="scroll">
                      <v-table v-if="model.value.shuffle" density="compact">
                        <tbody>
                          <tr v-for="d in model.value.shuffle" :key="d.seat">
                            <td>{{ d.seat }}</td>
                            <td>{{ d.role }}<i v-if="d.hidden"> (hidden)</i></td>
                          </tr>
                        </tbody>
                      </v-table>
                      <p v-else class="text-caption">Shuffle to see the deal. Nothing is saved until you click Assign roles.</p>
                    </div>
                  </v-col>
                </v-row>
              </template>
            </FieldEditor>
          </div>

          <div v-if="removable">
            <FieldEditor what="this game" title="Remove this game?" :value="null" ok-text="Remove game" ok-color="error" allow-pristine location="bottom end" @save="removeGame">
              <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Remove this game from the Cassandra Database</a></template>
              <template #default>
                <p class="text-body-2">This deletes the game from Cassandra with its players, posts, votes and chat. It can't be undone.</p>
              </template>
            </FieldEditor>
          </div>

          <div v-if="status === 'Sign-up'">
            <FieldEditor
              what="this game"
              title="Cancel this game?"
              :value="''"
              ok-text="Cancel game"
              ok-color="error"
              :valid="(v) => v.trim().toUpperCase() === 'CANCEL'"
              location="bottom end"
              @save="cancelGame"
            >
              <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Cancel this game</a></template>
              <template #default="{ model }">
                <p class="text-body-2 mb-3">The game is marked Canceled for good, and Cassandra edits her sign-up post to say so.</p>
                <v-text-field v-model="model.value" label="Type CANCEL to confirm" autofocus />
              </template>
            </FieldEditor>
          </div>

          <div><a :href="`/configure_physics.php?game_id=${game.id}`">Activate/Configure Physics System</a></div>

          <template v-if="status === 'In Progress'">
            <div v-if="game.auto_vt === 'No'">
              <FieldEditor what="the vote tally" title="Turn on the auto vote tally" :value="tallyForm" ok-text="Turn on" allow-pristine location="bottom end" @save="edits.tally">
                <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Activate Auto Vote Tally</a></template>
                <template #default="{ model }">
                  <div class="text-caption">Tie breaker</div>
                  <v-radio-group v-model="model.value.tiebreak" density="compact" hide-details class="mb-2">
                    <v-radio value="lhlv" label="Longest Held Last Vote" />
                    <v-radio value="lhv" label="Longest Held Vote" />
                  </v-radio-group>
                  <v-checkbox v-model="model.value.nightfall" label="Allow nightfall votes" />
                  <v-checkbox v-model="model.value.noKill" label="Allow no-kill votes" />
                  <p class="text-caption mt-2">Cassandra posts these rules in the game thread. They can't be changed later.</p>
                </template>
              </FieldEditor>
            </div>
            <div v-else>
              <FieldEditor what="the vote tally" title="Post the vote tally now?" :value="null" ok-text="Post tally" allow-pristine location="bottom end" @save="edits.postTally">
                <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Force Vote Tally Post</a></template>
                <template #default>
                  <p class="text-body-2">Cassandra posts the current tally in the game thread. It can take up to a minute.</p>
                </template>
              </FieldEditor>
              <!-- Mockup only: this game's tally is already on, so the form that turns it on can't be seen otherwise. -->
              <div class="mock-note">(mockup: <a href="#" @click.prevent="game.auto_vt = 'No'">show the tally as off</a>)</div>
            </div>

            <div><a :href="`/configure_chat.php?game_id=${game.id}`">Activate/Configure Game Communications System</a></div>

            <div v-if="data.chat_rooms">
              <FieldEditor what="the game orders" title="Game Order Assistant" :value="ordersForm" width="820" location="start" @save="edits.orders">
                <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Activate/Modify Game Order Assistant</a></template>
                <template #default="{ model }">
                  <p class="text-caption mb-2">
                    <b>Order</b> fits "Player: ____ Player"; put commas between words for more than one order.
                    <b>Choices</b> is who they may pick: none, the living, the dead or anyone. <b>Own text</b> lets them
                    type an order of their own. Players with the same <b>group</b> (wolves, masons) see each other's orders;
                    give them the same order too.
                  </p>
                  <div class="scroll tall">
                    <!-- Underlined inputs in the table's cells, as in "Edit all seats", so the rows stay short. -->
                    <v-defaults-provider :defaults="CELL_INPUTS">
                    <v-table density="compact" class="orders" fixed-header height="100%">
                      <thead>
                        <tr><th>Player</th><th>Order</th><th>Choices</th><th class="text-center">Own text</th><th>Group</th></tr>
                      </thead>
                      <tbody>
                        <tr v-for="(o, name) in model.value" :key="name">
                          <td class="text-no-wrap">{{ name }}</td>
                          <td><v-text-field v-model="o.description" :aria-label="`${name}: order`" hide-details min-width="180" /></td>
                          <td><v-select v-model="o.choices" :items="data.order_choices" :aria-label="`${name}: choices`" hide-details min-width="100" /></td>
                          <td class="text-center"><v-checkbox-btn v-model="o.own_text" :aria-label="`${name}: own text`" class="d-inline-flex" /></td>
                          <td><v-text-field v-model="o.group" :aria-label="`${name}: group`" hide-details min-width="100" /></td>
                        </tr>
                      </tbody>
                    </v-table>
                    </v-defaults-provider>
                  </div>
                </template>
              </FieldEditor>
            </div>

            <div>
              <FieldEditor what="the missing player warning" title="Missing Player Warning" :value="game.missing_hr ?? 0" location="bottom end" @save="edits.missingWarning">
                <template #activator="{ props: menu }">
                  <a v-bind="menu" href="#" @click.prevent>{{ game.missing_hr ? `Missing Player Warning: ${game.missing_hr}hrs` : 'Activate Missing Player Warning System' }}</a>
                </template>
                <template #default="{ model }">
                  <v-number-input v-model="model.value" label="Warn when a player hasn't posted for (hours)" :min="0" control-variant="split" hint="0 turns the warning off." persistent-hint autofocus />
                </template>
              </FieldEditor>
            </div>

            <div>
              <FieldEditor what="the alias settings" title="Alias settings" :value="aliasForm" width="400" location="bottom end" @save="edits.aliases">
                <template #activator="{ props: menu }"><a v-bind="menu" href="#" @click.prevent>Activate/Modify Alias Settings</a></template>
                <template #default="{ model }">
                  <v-select v-model="model.value.display" :items="aliasDisplays" label="Show aliases" />
                  <v-checkbox v-model="model.value.votes" label="Use aliases for voting" :disabled="model.value.display === 'None'" />
                  <v-checkbox v-model="model.value.physics" label="Use aliases for physics" :disabled="model.value.display === 'None'" />
                  <p class="text-caption mt-2">Give each player their alias and colour from the pencil on their seat.</p>
                </template>
              </FieldEditor>
            </div>
          </template>

          <div v-if="status === 'Sign-up' || status === 'In Progress'">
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
                  <v-alert v-if="picked" type="success" variant="tonal" density="compact" class="mt-2">
                    <b>Picked:</b> {{ picked.join(', ') }}
                  </v-alert>
                </v-card-text>
                <v-card-actions>
                  <v-spacer />
                  <v-btn color="primary" :disabled="pickFrom.length < pickCount" @click="pick">{{ picked ? 'Pick again' : 'Pick' }}</v-btn>
                </v-card-actions>
              </v-card>
            </v-menu>
          </div>
        </td>
      </tr>
    </tbody>
  </v-table>
</template>

<style scoped>
.controls > div {
  padding: 1px 0;
}
/* Long lists scroll inside the editor, so the editor fits under its link on a laptop
   screen instead of being shifted up over it. */
.scroll {
  max-height: min(230px, 30vh);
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
  width: 48px;
  text-align: center;
  white-space: nowrap;
}
.role-row :deep(.v-input) {
  margin-bottom: 0 !important;
}
.orders :deep(.v-input) {
  margin-bottom: 0 !important;
}
.mock-note {
  font-size: 11px;
  opacity: 0.7;
}
.editor-title {
  font-size: 13px;
  font-weight: bold;
  line-height: 1.4;
  padding-bottom: 0;
}
</style>
