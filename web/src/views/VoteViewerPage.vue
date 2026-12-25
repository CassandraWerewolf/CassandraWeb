<!-- VoteViewer (/game/:thread/voteviewer): replays a game's votes one at a time, day by
     day, with both tallies at each point, color tags for suspected alignments, text to
     paste into BGG or a Cassandra chat, and a link that keeps the day, the vote and the
     tags (?d=&v=&a=). Todd's own tool (werewolf/voteviewer/), moved into the site with
     its look and controls kept; the rules are the shared engine (cassy-shared/votes) and
     the data the vote log (GET /api/games/:id/votes). Tags never leave the browser. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { gameVotesQuery } from 'cassy-shared/queries'
import { ALIGNMENTS, buildViewer, decodeAlignments, encodeAlignments, exportText, tallyAt, voteTimeText, type Alignment, type ExportTarget, type ViewerVote } from 'cassy-shared/votes'
import { computed, reactive, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GameLinks from '@/components/GameLinks.vue'
import LoadState from '@/components/LoadState.vue'
import { useThreadGame } from '@/composables/useThreadGame'
import { articleUrl } from '@/lib/game'

const route = useRoute()
const router = useRouter()
const { thread, gameId, game, error, ready } = useThreadGame()
const votesQ = useQuery(() => ({ ...gameVotesQuery(gameId.value ?? 0), enabled: gameId.value !== null }))
const viewer = computed(() => (votesQ.data.value ? buildViewer(votesQ.data.value) : null))

watchEffect(() => {
  if (game.value) document.title = `VoteViewer for ${game.value.title}`
})

/** The day on screen (its place in viewer.days), and each day's replay point (-1: before the first vote). */
const dayIndex = ref(0)
const positions = ref<number[]>([])
/** Each player's tag, in viewer.players order. */
const tags = ref<Alignment[]>([])
const showPrevious = ref(true)
const open = reactive({ game: true, days: true, players: true, tally: true, inverted: true, export: true, settings: false })

// Start where the link says (?d= day number, ?v= vote, 0 for before the first; ?a= tags),
// else on the last vote of the last day; earlier days replayed to their end, as the old tool.
const started = ref(false)
watch(
  viewer,
  (g) => {
    if (!g || started.value) return
    started.value = true
    const d = Number(route.query.d)
    const found = g.days.findIndex((x) => x.day === d)
    dayIndex.value = found >= 0 ? found : Math.max(g.days.length - 1, 0)
    const v = typeof route.query.v === 'string' && /^\d+$/.test(route.query.v) ? Number(route.query.v) - 1 : null
    positions.value = g.days.map((x, i) => (i < dayIndex.value ? x.votes.length - 1 : i > dayIndex.value ? -1 : Math.min(v ?? x.votes.length - 1, x.votes.length - 1)))
    tags.value = typeof route.query.a === 'string' ? decodeAlignments(route.query.a, g.players.length) : g.players.map(() => 0 as Alignment)
  },
  { immediate: true },
)

const day = computed(() => viewer.value?.days[dayIndex.value] ?? null)
const position = computed({
  get: () => positions.value[dayIndex.value] ?? -1,
  set: (p: number) => {
    positions.value[dayIndex.value] = p
  },
})
const tagIndex = computed(() => new Map((viewer.value?.players ?? []).map((p, i) => [p, i])))
const alignmentOf = (name: string): Alignment => tags.value[tagIndex.value.get(name) ?? -1] ?? 0
const tally = computed(() => (viewer.value && day.value ? tallyAt(viewer.value, dayIndex.value, position.value, alignmentOf, showPrevious.value) : null))
const lastVote = computed(() => (day.value?.votes.length ?? 0) - 1)

// The address follows the replay, so it can be copied or bookmarked.
watch([dayIndex, position, tags], () => {
  if (!started.value || !day.value) return
  void router.replace({ query: { d: String(day.value.day), v: String(position.value + 1), a: encodeAlignments(tags.value) } })
}, { deep: true })
const link = computed(() => (typeof window === 'undefined' ? '' : window.location.origin + route.fullPath))

/** A vote's entry in the vote list: its number, "4*" for a nightfall on vote 4, "-4" for its unvote. */
function voteLabel(v: ViewerVote): string {
  if (v.kind === 'vote') return String(v.voteNum)
  const prev = day.value!.votes[v.previous!]!
  return v.kind === 'nightfall' ? `${prev.voteNum}*` : `-${prev.voteNum}`
}

// The players list and the tag buttons.
const selected = ref<string[]>([])
watch(dayIndex, () => (selected.value = []))
const dayPlayers = computed(() => [...(day.value?.players ?? [])].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())))
const cls = (a: Alignment) => ALIGNMENTS[a].toLowerCase()
function tag(a: Alignment) {
  const next = [...tags.value]
  for (const name of selected.value) {
    const i = tagIndex.value.get(name)
    if (i !== undefined) next[i] = a
  }
  tags.value = next
  selected.value = []
}

// The tag buttons' labels, renamable per game in Settings and kept in this browser.
const LABELS = ['Good', 'Evil', 'Third', 'Fourth', 'Fifth', 'Unknown']
/** Which tag each label (and button) sets, in LABELS order. */
const BUTTON_TAGS: Alignment[] = [1, 2, 3, 4, 5, 0]
const labelsKey = computed(() => `voteviewer.labels.${thread.value}`)
const labels = ref<string[]>([...LABELS])
watch(
  labelsKey,
  (key) => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
      labels.value = Array.isArray(saved) && saved.length === 6 && saved.every((s) => typeof s === 'string') ? saved : [...LABELS]
    } catch {
      labels.value = [...LABELS]
    }
  },
  { immediate: true },
)
const labelsChanged = computed(() => labels.value.some((l, i) => l !== LABELS[i]))
function saveLabels() {
  if (labelsChanged.value) localStorage.setItem(labelsKey.value, JSON.stringify(labels.value))
  else localStorage.removeItem(labelsKey.value)
}
function resetLabels() {
  labels.value = [...LABELS]
  saveLabels()
}
/** The old tool offered the fourth and fifth tags only in games with that many players. */
const tagDisabled = (a: Alignment) => !selected.value.length || (a === 4 && (viewer.value?.players.length ?? 0) < 5) || (a === 5 && (viewer.value?.players.length ?? 0) < 6)

// Export: copies the text for a BGG post or a Cassandra chat message.
const parts = reactive({ tally: true, inverted: true, alignment: false })
const canExport = computed(() => (parts.tally || parts.inverted) && position.value > -1)
const copied = ref('')
async function copy(target: ExportTarget) {
  if (!tally.value || !day.value) return
  const text = exportText(tally.value, day.value.day, target, parts, alignmentOf)
  try {
    await navigator.clipboard.writeText(text)
    copied.value = target === 'bgg' ? 'Copied for BGG.' : 'Copied for Cassandra.'
  } catch {
    copied.value = "Couldn't copy: your browser refused."
  }
  setTimeout(() => (copied.value = ''), 3000)
}
</script>

<template>
  <LoadState :ready="ready && !!viewer" :error="error ?? votesQ.error.value" />
  <div v-if="game && viewer" class="voteviewer">
    <GameLinks :thread="thread" :title="game.title" />

    <button class="section_button" :aria-expanded="open.game" @click="open.game = !open.game">{{ open.game ? '-' : '+' }}</button>&nbsp;<b>Game</b>
    <div v-show="open.game" class="vv-section">
      <b>{{ game.title }}</b><br />
      <a v-if="game.threadId" :href="`https://boardgamegeek.com/thread/${game.threadId}`" target="_blank" rel="noopener">https://boardgamegeek.com/thread/{{ game.threadId }}</a>
    </div>
    <hr />

    <button class="section_button" :aria-expanded="open.days" @click="open.days = !open.days">{{ open.days ? '-' : '+' }}</button>&nbsp;<b>Days</b>
    <div v-show="open.days" class="vv-section">
      <button class="record_button" :disabled="dayIndex === 0" aria-label="First day" @click="dayIndex = 0">&lt;&lt;</button>
      <button class="record_button" :disabled="dayIndex === 0" aria-label="Previous day" @click="dayIndex--">&lt;</button>
      <select v-model.number="dayIndex" class="lstDays" aria-label="Day">
        <option v-if="!viewer.days.length" :value="0">No days available</option>
        <option v-for="(d, i) in viewer.days" :key="d.day" :value="i">Day {{ d.day }}</option>
      </select>
      <button class="record_button" :disabled="dayIndex >= viewer.days.length - 1" aria-label="Next day" @click="dayIndex++">&gt;</button>
      <button class="record_button" :disabled="dayIndex >= viewer.days.length - 1" aria-label="Last day" @click="dayIndex = viewer.days.length - 1">&gt;&gt;</button>
    </div>
    <hr />

    <template v-if="day && tally">
      <button class="section_button" :aria-expanded="open.players" @click="open.players = !open.players">{{ open.players ? '-' : '+' }}</button>&nbsp;<b>Players</b>
      <div v-show="open.players" class="vv-section">
        <div class="inline">
          <select v-model="selected" multiple class="players" :size="dayPlayers.length || 1" aria-label="Players">
            <option v-for="p in dayPlayers" :key="p" :value="p" :class="`opt${ALIGNMENTS[alignmentOf(p)]}`">{{ p }}</option>
          </select>
        </div>
        <div class="inline">
          <template v-for="(a, i) in BUTTON_TAGS" :key="a">
            <button :class="`opt${ALIGNMENTS[a]}`" :disabled="tagDisabled(a)" @click="tag(a)">{{ labels[i] }}</button>
            <br v-if="i % 2 === 1" />
          </template>
        </div>
      </div>
      <hr />

      <div class="voteDiv">
        <b>Votes</b>
        <label class="show-previous"><input v-model="showPrevious" type="checkbox" />Show previous votes</label>
        <div class="vv-section">
          <button class="record_button" :disabled="position < 0" aria-label="Before the first vote" @click="position = -1">&lt;&lt;</button>
          <button class="record_button" :disabled="position < 0" aria-label="Previous vote" @click="position--">&lt;</button>
          <select v-model.number="position" class="lstVotes" :disabled="!day.votes.length" aria-label="Vote">
            <option :value="-1"></option>
            <option v-for="v in day.votes" :key="v.id" :value="v.id">{{ voteLabel(v) }}</option>
          </select>
          <button class="record_button" :disabled="position >= lastVote" aria-label="Next vote" @click="position++">&gt;</button>
          <button class="record_button" :disabled="position >= lastVote" aria-label="Last vote" @click="position = lastVote">&gt;&gt;</button>
        </div>
      </div>
      <hr />

      <div class="voteDiv">
        <button class="section_button" :aria-expanded="open.tally" @click="open.tally = !open.tally">{{ open.tally ? '-' : '+' }}</button>&nbsp;<b>DAY {{ day.day }} VOTE TALLY</b>
        <div v-show="open.tally" class="vv-section tally">
          Player ({{ tally.alive }}/{{ tally.total }}) - # - Voted by<br /><br />
          <template v-for="r in tally.tally" :key="r.name">
            <b><span :class="cls(r.alignment)">{{ r.name }}</span></b> - {{ r.count }} -
            <template v-for="(k, i) in r.marks" :key="i"><template v-if="i">, </template><span :class="[cls(k.alignment), { strike: !k.active, highlight: k.highlight }]">{{ k.name }}{{ k.nightfalled ? '*' : '' }}({{ k.voteNum }})</span></template><br />
          </template>
          <br />Not voting:
          <template v-if="tally.notVoting.length">
            <template v-for="(p, i) in tally.notVoting" :key="p.name"><template v-if="i">, </template><span :class="cls(p.alignment)">{{ p.name }}</span></template>
          </template>
          <template v-else>N/A</template>
        </div>
      </div>
      <hr />

      <div class="voteDiv">
        <button class="section_button" :aria-expanded="open.inverted" @click="open.inverted = !open.inverted">{{ open.inverted ? '-' : '+' }}</button>&nbsp;<b>DAY {{ day.day }} INVERTED TALLY</b>
        <div v-show="open.inverted" class="vv-section tally">
          Voter - # - Voted on<br /><br />
          <template v-for="r in tally.inverted" :key="r.name">
            <b><span :class="cls(r.alignment)">{{ r.name }}</span></b> - {{ r.count }} -
            <template v-for="(k, i) in r.marks" :key="i"><template v-if="i">, </template><span :class="[cls(k.alignment), { strike: !k.active, highlight: k.highlight }]">{{ k.name }}{{ k.nightfalled ? '*' : '' }}({{ k.voteNum }})</span></template><br />
          </template>
          <br />Not voting:
          <template v-if="tally.notVoting.length">
            <template v-for="(p, i) in tally.notVoting" :key="p.name"><template v-if="i">, </template><span :class="cls(p.alignment)">{{ p.name }}</span></template>
          </template>
          <template v-else>N/A</template>
        </div>
      </div>
      <hr />

      <div v-if="tally.current" class="vv-section current">
        <span :class="cls(alignmentOf(tally.current.voter))">{{ tally.current.voter }}</span>
        <template v-if="tally.current.kind === 'vote'"> voted for <span :class="cls(alignmentOf(tally.current.votee!))">{{ tally.current.votee }}</span></template>
        <template v-else-if="tally.current.kind === 'nightfall'"> voted nightfall</template>
        <template v-else> unvoted</template>
        at <a :href="articleUrl(tally.current.articleId)" target="_blank" rel="noopener">{{ voteTimeText(tally.current.postedAt) }}</a>
      </div>
      <hr />

      <button class="section_button" :aria-expanded="open.export" @click="open.export = !open.export">{{ open.export ? '-' : '+' }}</button>&nbsp;<b>Tally Export</b>
      <div v-show="open.export" class="vv-section">
        <label><input v-model="parts.tally" type="checkbox" />Vote Tally</label>
        <label><input v-model="parts.inverted" type="checkbox" />Inverted Tally</label>
        <label><input v-model="parts.alignment" type="checkbox" />Alignment</label>
        <button :disabled="!canExport" @click="copy('bgg')">BGG</button>
        <button :disabled="!canExport" @click="copy('cassandra')">Cassandra</button>
        <span v-if="copied" role="status">{{ copied }}</span><br /><br />
        Link to current vote: <a :href="link">{{ link }}</a>
      </div>
      <hr />

      <button class="section_button" :aria-expanded="open.settings" @click="open.settings = !open.settings">{{ open.settings ? '-' : '+' }}</button>&nbsp;<b>Settings</b>
      <div v-show="open.settings" class="vv-section">
        <p>You can edit the button labels here</p>
        <template v-for="(a, i) in BUTTON_TAGS" :key="a">
          <input v-model="labels[i]" type="text" :class="`opt${ALIGNMENTS[a]}`" :aria-label="`Label for ${LABELS[i]}`" @change="saveLabels" />
          <br v-if="i % 2 === 1" />
        </template>
        <br />
        <button class="btnReset" :disabled="!labelsChanged" @click="resetLabels">Reset</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* The old tool's look (werewolf/voteviewer/voteviewer.css), kept inside the site's page. */
.voteviewer {
  background: #ecedee;
  font-family: verdana, 'lucida grande', arial, sans-serif;
  font-size: 0.75rem;
  line-height: 1.45em;
  padding: 8px;
}
.vv-section {
  margin: 10px 0 20px 5px;
}
.voteDiv {
  margin: 0;
}
.inline {
  display: inline-block;
  vertical-align: middle;
  margin: 0;
}
.show-previous {
  padding-left: 10%;
}
select {
  border: 1px solid #646464;
  border-radius: 5px;
  background: #fff;
  cursor: pointer;
  margin-right: 10pt;
  overflow: hidden;
  scrollbar-width: none;
  width: 110pt;
}
.lstDays {
  margin: 4px;
  padding: 3px;
  width: 80px;
}
.lstVotes {
  margin: 4px;
  padding: 3px;
  width: 50px;
}
select option:checked {
  background: linear-gradient(#ffff00, #ffff00);
  color: #000;
  -webkit-text-fill-color: #000;
}
button {
  background: #c2c2c2;
  border: 1px solid #646464;
  border-radius: 5px;
  color: #000;
  cursor: pointer;
  display: inline-block;
  height: 24px;
  margin: 4px;
  opacity: 0.85;
  padding: 3px;
  text-align: center;
  vertical-align: middle;
  width: 80px;
}
button:hover,
button:focus {
  opacity: 1;
}
button:disabled {
  cursor: auto;
  opacity: 0.5;
}
.record_button {
  width: 65px;
}
.section_button {
  height: 22px;
  width: 20px;
  padding: 0;
}
input {
  background: #c2c2c2;
  border: 1px solid #646464;
  border-radius: 5px;
  color: #000;
  display: inline-block;
  margin: 4px;
  opacity: 0.85;
  padding: 3px;
  text-align: center;
  vertical-align: middle;
}
input[type='checkbox'] {
  cursor: pointer;
  appearance: auto;
}
input[type='text'] {
  max-height: 24px;
  width: 80px;
}
.optUnknown {
  color: #000;
}
.unknown {
  color: #000;
}
.optGood {
  background: #008000;
  color: #fff;
}
.good {
  color: #008000;
}
.optEvil {
  background: #ff0000;
  color: #fff;
}
.evil {
  color: #ff0000;
}
.optThird {
  background: #0000ff;
  color: #fff;
}
.third {
  color: #0000ff;
}
.optFourth {
  background: #ffa500;
  color: #fff;
}
.fourth {
  color: #ffa500;
}
.optFifth {
  background: #800080;
  color: #fff;
}
.fifth {
  color: #800080;
}
.btnReset {
  margin-left: 46px;
  width: 100px;
}
.highlight {
  background: #ffff00;
}
.strike {
  text-decoration: line-through;
}
</style>
