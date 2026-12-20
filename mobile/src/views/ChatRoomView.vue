<!-- One chat room, messenger style. Opens with the first unread message at the
     top of the screen (or at the bottom when nothing is new), then marks the room
     read so the badge drops. New messages glow moon silver and fade as they come
     into view. Scrolling up loads older messages. New messages arrive live
     (composables/useChatPolling.ts) and scroll into view if you're at the bottom.
     A room already loaded opens straight from the chat store. The tab bar is hidden
     here; the composer takes its place. -->
<script setup lang="ts">
import { mdiArrowLeft, mdiLightningBolt, mdiLockOutline, mdiSend, mdiWeatherNight, mdiWeatherSunny } from '@mdi/js'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import RoomIcon from '@/components/RoomIcon.vue'
import CassyAvatar from '@/components/CassyAvatar.vue'
import ChatText from '@/components/ChatText.vue'
import GameActionSheet from '@/components/GameActionSheet.vue'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'
import { useGamesStore } from '@/stores/games'
import { dayKey, dayLabel, formatClock } from '@/lib/time'
import { errorMessage } from '@/lib/errors'
import { activeStyles, composerHtml, toggleFormat, type FormatStyle } from '@/lib/chatFormat'
import type { CannotPostReason, ChatMessage, ChatPhase } from '@/api/types'

/** One row in the message stream. */
type StreamItem =
  | { type: 'day'; key: string; label: string }
  /** The game's phase changed since the message before: "Day 3" (sun) or "Night 3" (moon). */
  | { type: 'phase'; key: string; phase: 'day' | 'night'; label: string }
  | { type: 'new'; key: string }
  | { type: 'cassy'; key: number; text: string; iso: string; time: string; fresh: boolean }
  | {
      type: 'msg'
      key: number
      text: string
      /** When it was posted: the exact moment, and as shown ("9:41 AM"). */
      iso: string
      time: string
      mine: boolean
      /** First / last bubble in a run from the same person. */
      first: boolean
      last: boolean
      name: string
      initial: string
      color: string
      /** Their BGG avatar, or null: then the initial shows on their colour. */
      avatar: string | null
      /** Posted by someone else since your last visit: it glows until seen. */
      fresh: boolean
    }

const route = useRoute()
const router = useRouter()
const chat = useChatStore()
const session = useSessionStore()
const games = useGamesStore()

// Game actions: offered when you're playing (alive) in this room's game.
const actionSheet = ref(false)
const gameStatus = computed(() => games.list.find((g) => g.id === room.value?.game_id)?.action_status ?? null)
const actionNeeded = computed(() => {
  const a = gameStatus.value
  // Orange until every action has an order in (none or some).
  return !!a && !a.locked && a.has_actions && a.order_count < a.action_count
})

const roomId = computed(() => Number(route.params.roomId))
const room = computed(() => chat.roomById(roomId.value))
const messages = computed(() => chat.messagesByRoom[roomId.value] ?? [])
const phases = computed(() => chat.phasesByRoom[roomId.value] ?? [])

// The phases load when the room opens, and again when new messages arrive (a dawn
// may have come in), at most once a minute: one asked during that minute runs at
// its end, so a new phase isn't missed.
const PHASES_REFRESH_MS = 60_000
let phasesLoadedAt = 0
let phasesTimer: ReturnType<typeof setTimeout> | undefined
function refreshPhases() {
  const wait = phasesLoadedAt + PHASES_REFRESH_MS - Date.now()
  if (wait > 0) {
    phasesTimer ??= setTimeout(() => {
      phasesTimer = undefined
      refreshPhases()
    }, wait)
    return
  }
  phasesLoadedAt = Date.now()
  chat.loadPhases(roomId.value)
}
onUnmounted(() => clearTimeout(phasesTimer))

const readUpTo = ref<string | null>(null) // last_view at the moment the room opened: where "New messages" goes
const ready = ref(false)
const draft = ref('')
const sending = ref(false)
const error = ref('')
// The real text box inside v-textarea (found after it renders; see the composer section).
const textarea = ref<HTMLTextAreaElement | null>(null)

onMounted(async () => {
  if (!session.me) await session.load()
  if (!chat.loaded) await chat.load()
  if (!games.loaded) games.load()
  if (!room.value) return router.replace('/chat')
  readUpTo.value = room.value.last_view
  chat.viewing = roomId.value
  refreshPhases() // the Day/Night labels; not waited for
  try {
    // Loads back as far as your last-read point, so the room can open there. A room
    // opened before is already in the store, kept current by the live updates.
    if (!chat.messagesByRoom[roomId.value]) await chat.loadMessages(roomId.value, readUpTo.value)
  } catch (e) {
    error.value = errorMessage(e)
  }
  ready.value = true
  await nextTick()
  // The first unread message at the top of the screen, under the "New messages" line.
  const divider = document.querySelector('.new-divider')
  if (divider) divider.scrollIntoView({ block: 'start' })
  else toBottom()
  chat.markRead(roomId.value)
})

// --- Page fits the screen above the keyboard ------------------------------
// The messages scroll inside their own box and the composer sits under it in
// normal flow (not pinned with position: fixed). On iPhone, a text box in a
// pinned bar gets its selection highlight drawn in the wrong place once the
// keyboard shifts the page, so the page is instead sized to the visible area
// (visualViewport) and kept from scrolling.
// The messages' scrolling box is the infinite scroll (it loads older pages at the top).
const infinite = ref<{ $el: HTMLElement } | null>(null)
const scroller = computed<HTMLElement | null>(() => infinite.value?.$el ?? null)
const viewHeight = ref<number | null>(null)
const keyboardOpen = ref(false)
const nearBottom = () => {
  const s = scroller.value
  return !!s && s.scrollHeight - s.scrollTop - s.clientHeight < 60
}
function toBottom(smooth = false) {
  const s = scroller.value
  if (s) s.scrollTo({ top: s.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
}
async function fitViewport() {
  const vv = window.visualViewport
  if (!vv) return
  const stick = nearBottom()
  viewHeight.value = vv.height
  keyboardOpen.value = window.innerHeight - vv.height > 120
  if (window.scrollY || vv.offsetTop) window.scrollTo(0, 0)
  await nextTick()
  if (stick) toBottom()
}
onMounted(() => {
  window.visualViewport?.addEventListener('resize', fitViewport)
  window.visualViewport?.addEventListener('scroll', fitViewport)
  fitViewport()
})
onUnmounted(() => {
  if (chat.viewing === roomId.value) chat.viewing = null
  window.visualViewport?.removeEventListener('resize', fitViewport)
  window.visualViewport?.removeEventListener('scroll', fitViewport)
})

// New messages from the live updates: follow them down if you were at the bottom,
// otherwise leave you where you're reading. (Runs before the page updates, so
// "at the bottom" is measured before they're added.)
watch(
  () => messages.value.at(-1)?.id,
  async (last, before) => {
    if (!ready.value || last === undefined || before === undefined || last <= before) return
    refreshPhases()
    const stick = nearBottom()
    await nextTick()
    if (stick) toBottom(true)
  },
)

// --- People -------------------------------------------------------------
// The server sends display names only (aliases where set) and leaves out hidden
// members, so nothing here can reveal who is behind an alias.
const myAlias = computed(() => room.value?.my_alias ?? null)
const subtitle = computed(() => {
  if (!room.value) return ''
  const others = room.value.members.filter((m) => !m.mine).map((m) => m.name)
  return others.length ? `${room.value.game_title} · ${others.join(', ')}` : room.value.game_title
})
const nameOf = (m: ChatMessage) => (m.from === 'me' ? 'You' : (m.author.name ?? 'Unknown player'))

// --- Message stream -----------------------------------------------------
const GROUP_GAP_MS = 5 * 60 * 1000
/** Width (px) of the column of times shown by swiping left; the swipe stops there. */
const STAMP_COLUMN = 64
/** Past the column, a pull stretches at most this much further (as v-swipe does). */
const OVERPULL_MAX = 16
const OVERPULL_RESISTANCE = 50

// Swipe left for the times. v-drag reports how far the finger has moved; every
// message row follows it (CSS --slide), up to the column and a little past.
const slide = ref(0)
const sliding = ref(false)
let dragOrigin = { x: 0, y: 0 }
let notSideways = false
function resist(pull: number): number {
  const over = pull - STAMP_COLUMN
  return over <= 0 ? pull : STAMP_COLUMN + (OVERPULL_MAX * over) / (over + OVERPULL_RESISTANCE)
}
type DragState = { x: number; pointer: { x: number; y: number } }
const timeDrag = {
  axis: 'x' as const,
  translate: false,
  threshold: 8,
  onStart(state: DragState) {
    dragOrigin = state.pointer
    notSideways = false
    sliding.value = true
  },
  onMove(state: DragState) {
    if (notSideways) return
    // More up-and-down than sideways: a scroll, not a swipe. Let it go.
    if (Math.abs(state.pointer.y - dragOrigin.y) > Math.abs(state.pointer.x - dragOrigin.x)) {
      notSideways = true
      slide.value = 0
      return
    }
    slide.value = -resist(Math.max(0, -state.x))
  },
  onEnd() {
    sliding.value = false
    slide.value = 0
  },
}
const slideStyle = computed(() => ({
  '--slide': `${slide.value}px`,
  '--reveal': Math.min(1, -slide.value / STAMP_COLUMN),
}))
// Cassy's notices break a run of bubbles. Game orders arrive as ordinary posts in bold.
const isStatus = (m: ChatMessage) => m.from === 'cassy'
const sameRun = (a: ChatMessage | undefined, b: ChatMessage | undefined): boolean =>
  !!a && !!b && !isStatus(a) && !isStatus(b) &&
  a.from === b.from && a.author.name === b.author.name && dayKey(a.post_time) === dayKey(b.post_time) &&
  Math.abs(Date.parse(b.post_time) - Date.parse(a.post_time)) < GROUP_GAP_MS

/** The phase a moment falls in: the last one begun by then, or null before the first. */
function phaseAt(iso: string): ChatPhase | null {
  const t = Date.parse(iso)
  let found: ChatPhase | null = null
  for (const p of phases.value) {
    if (Date.parse(p.started_at) <= t) found = p
    else break
  }
  return found
}

// Flatten messages into display items: day separators, Day/Night labels, the
// "New messages" line, Cassy notices, and player messages grouped into runs.
// A phase gets a label before its first message; phases nobody wrote in are skipped.
const items = computed<StreamItem[]>(() => {
  const list = messages.value
  const out: StreamItem[] = []
  let dividerPlaced = false
  list.forEach((m, i) => {
    const prev = list[i - 1]
    const next = list[i + 1]
    if (!prev || dayKey(prev.post_time) !== dayKey(m.post_time)) {
      out.push({ type: 'day', key: `day-${m.id}`, label: dayLabel(m.post_time) })
    }
    const phase = phaseAt(m.post_time)
    if (phase && (!prev || phaseAt(prev.post_time) !== phase)) {
      const label = `${phase.phase === 'day' ? 'Day' : 'Night'} ${phase.day}`
      out.push({ type: 'phase', key: `phase-${m.id}`, phase: phase.phase, label })
    }
    const mine = m.from === 'me'
    const readTo = readUpTo.value
    if (!dividerPlaced && readTo && !mine && m.post_time > readTo) {
      out.push({ type: 'new', key: 'new' })
      dividerPlaced = true
    }
    const fresh = !!readTo && !mine && m.post_time > readTo
    if (m.from === 'cassy') {
      out.push({ type: 'cassy', key: m.id, text: m.message, iso: m.post_time, time: formatClock(m.post_time), fresh })
      return
    }
    const name = nameOf(m)
    const color = m.author.color ?? '#888888'
    out.push({
      type: 'msg',
      key: m.id,
      text: m.message,
      iso: m.post_time,
      time: formatClock(m.post_time),
      mine,
      first: !sameRun(prev, m),
      last: !sameRun(m, next),
      name,
      initial: name.charAt(0).toUpperCase(),
      color,
      avatar: m.author.avatar,
      fresh,
    })
  })
  return out
})

// --- Older messages and the new-message glow ------------------------------
// Scrolling to the top loads the page before (v-infinite-scroll keeps your place).
// The last page is reported as 'ok' too, because Vuetify only keeps your place
// for 'ok'; the next call then says 'empty' ("Start of chat").
async function loadOlder({ done }: { done: (status: 'ok' | 'empty' | 'error') => void }) {
  if (!chat.hasOlder[roomId.value]) return done('empty')
  try {
    await chat.loadOlder(roomId.value)
    done('ok')
  } catch {
    done('error')
  }
}
// New messages fade from glowing once they have been on screen (v-intersect).
const seen = ref(new Set<number>())
function markSeen(key: number, visible: boolean) {
  if (visible) seen.value.add(key)
}
const SEEN_OPTIONS = { threshold: 0.6 }

// --- Composer -----------------------------------------------------------
// The server decides (chat_user_can_post); the app only explains.
const locked = computed(() => !!room.value && !room.value.can_post)
const LOCK_REASONS: Record<CannotPostReason, string> = {
  room_locked: 'This room is locked. You can read it, but not post.',
  you_locked: "You've been locked out of posting here. You can still read it.",
  window_closed: "You've left this room. You can read what was posted while you were in it.",
  game_finished: 'This game is over. The room is read-only.',
  game_not_started: 'Only moderators can post before the game starts.',
  not_member: "You're not in this room.",
}
const lockText = computed(() => {
  const reason = room.value?.cannot_post_reason
  return reason ? LOCK_REASONS[reason] : 'You can read this room, but not post.'
})
// Post limits are rare. Each post counts one down; at 0 the server locks the room
// (or your place in it), and the room then shows as read-only.
const postLimit = computed(() => room.value?.post_limit ?? null)
const limitText = computed(() => {
  const l = postLimit.value
  if (!l) return ''
  if (l.remaining === 0) {
    return l.scope === 'room' ? `This room has used all ${l.max} of its posts` : `You've used all ${l.max} of your posts`
  }
  return `${l.remaining === 1 ? '1 post' : `${l.remaining} posts`} left of ${l.max}${l.scope === 'room' ? ' for this room' : ''}`
})
const canSend = computed(() => !!draft.value.trim() && !sending.value && !locked.value)

async function send() {
  if (!canSend.value) return
  sending.value = true
  error.value = ''
  try {
    await chat.send(roomId.value, draft.value.trim())
    draft.value = ''
    // Emptying the box doesn't always fire a selection change on iPhone, so the
    // format pill would stay up: clear the remembered selection here.
    sel.value = { start: 0, end: 0 }
    await nextTick()
    toBottom(true)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    sending.value = false
  }
}

// --- Format bar ---------------------------------------------------------
// Like Instagram: highlight text and a pill with Bold / Italics / Underline / Strikethrough
// floats above the text box (a layer over the messages, so the box never moves).
// It wraps the words in Discord markers, which the server turns into formatting
// when the message is sent. The box shows the markers and styles the words between
// them as you type, so it is its own preview: a styled copy of the text (mirror)
// is drawn under a text box whose own letters are invisible.
const sel = ref({ start: 0, end: 0 })
// Also checked against the text's length, so a selection left over from text that
// is gone (sent or deleted) can never keep the pill up.
const hasSelection = computed(() => sel.value.start !== sel.value.end && sel.value.end <= draft.value.length)
const styles = computed(() => activeStyles(draft.value, sel.value.start, sel.value.end))
// A trailing line break needs a character after it, or the copy is a line short.
const mirrorHtml = computed(() => composerHtml(draft.value) + (draft.value.endsWith('\n') ? '\u200b' : ''))
const mirror = ref<HTMLDivElement | null>(null)
const entry = ref<HTMLDivElement | null>(null)
const mirrorStyle = ref<Record<string, string>>({})
function syncScroll() {
  if (mirror.value && textarea.value) mirror.value.scrollTop = textarea.value.scrollTop
}
// The styled copy must sit exactly on the text box Vuetify draws. Rather than
// hard-code Vuetify's padding and font (which a Vuetify update could change), copy
// them from the real text box whenever it is created or changes size.
const COPIED = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth',
  'borderBottomWidth', 'borderLeftWidth', 'boxSizing', 'fontFamily', 'fontSize', 'fontWeight', 'fontStretch',
  'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'textTransform', 'tabSize'] as const
function alignMirror() {
  const t = textarea.value
  const box = entry.value
  if (!t || !box) return
  const cs = getComputedStyle(t)
  const a = t.getBoundingClientRect()
  const b = box.getBoundingClientRect()
  const style: Record<string, string> = {
    left: `${a.left - b.left}px`,
    top: `${a.top - b.top}px`,
    width: `${a.width}px`,
    height: `${a.height}px`,
  }
  for (const k of COPIED) style[k] = cs[k]
  mirrorStyle.value = style
  syncScroll()
}
let resizer: ResizeObserver | undefined
watch(
  entry,
  (el) => {
    resizer?.disconnect()
    textarea.value = el?.querySelector<HTMLTextAreaElement>('textarea:not(.v-textarea__sizer)') ?? null
    if (!textarea.value) return
    resizer = new ResizeObserver(alignMirror)
    resizer.observe(textarea.value)
    alignMirror()
  },
  { flush: 'post' },
)
let blurTimer: number | undefined

function readSelection() {
  const t = textarea.value
  if (t && document.activeElement === t) sel.value = { start: t.selectionStart, end: t.selectionEnd }
}
// Tapping a button can take focus from the text box for a moment: only hide the
// bar if focus really went somewhere else.
function onBlur() {
  clearTimeout(blurTimer)
  blurTimer = window.setTimeout(() => {
    if (document.activeElement !== textarea.value) sel.value = { start: 0, end: 0 }
  }, 250)
}
async function applyFormat(style: FormatStyle) {
  const t = textarea.value
  if (!t) return
  const r = toggleFormat(draft.value, t.selectionStart, t.selectionEnd, style)
  draft.value = r.text
  await nextTick()
  t.focus()
  t.setSelectionRange(r.start, r.end)
  sel.value = { start: r.start, end: r.end }
}
onMounted(() => document.addEventListener('selectionchange', readSelection))
onUnmounted(() => {
  document.removeEventListener('selectionchange', readSelection)
  clearTimeout(blurTimer)
  resizer?.disconnect()
})

// Enter sends; Shift+Enter adds a new line.
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    send()
  }
}
</script>

<template>
  <div v-if="room" class="chat" :style="viewHeight ? { height: `${viewHeight}px` } : undefined">
    <header class="top">
      <v-btn :icon="mdiArrowLeft" variant="text" aria-label="Back to chat rooms" @click="router.push('/chat')" />
      <RoomIcon :room="room" :size="36" />
      <div class="who">
        <div class="name display">{{ room.name }}</div>
        <div class="sub">{{ subtitle }}</div>
      </div>
    </header>

    <div v-if="!ready" class="scroller loading">
      <v-progress-circular indeterminate size="28" color="primary" />
    </div>
    <v-infinite-scroll v-else ref="infinite" class="scroller" side="start" margin="200" @load="loadOlder">
    <template #empty><div class="day start"><span>Start of chat</span></div></template>
    <template #error><div class="day start"><span>Couldn't load older messages</span></div></template>
    <template #loading><v-progress-circular indeterminate size="20" color="primary" class="my-2" /></template>
    <!-- Swipe left to see when each message was posted, as in Instagram: every
         message slides over (others' briefly off the left edge) and a column of times
         comes in from the right, stops there, and springs back on release. Date labels
         and "New messages" stay put. Vuetify's v-drag reports the pull (timeDrag);
         the browser keeps vertical swipes for scrolling. -->
    <main v-drag="timeDrag" class="stream" :class="{ sliding }" :style="slideStyle">

      <template v-for="it in items" :key="it.key">
        <div v-if="it.type === 'day'" class="day"><span>{{ it.label }}</span></div>

        <div v-else-if="it.type === 'phase'" class="phase" :class="it.phase">
          <v-icon :icon="it.phase === 'day' ? mdiWeatherSunny : mdiWeatherNight" size="15" />
          <span class="display">{{ it.label }}</span>
        </div>

        <div v-else-if="it.type === 'new'" class="new-divider"><span>New messages</span></div>

        <div v-else-if="it.type === 'cassy'" class="cassy-row">
          <div
            v-intersect="it.fresh ? { handler: (on: boolean) => markSeen(it.key, on), options: SEEN_OPTIONS } : undefined"
            class="cassy"
            :class="{ fresh: it.fresh, seen: seen.has(it.key) }"
          >
            <CassyAvatar :size="22" :viewable="false" />
            <span>{{ it.text }}</span>
          </div>
          <time class="stamp" :datetime="it.iso">{{ it.time }}</time>
        </div>

        <div
          v-else
          v-intersect="it.fresh ? { handler: (on: boolean) => markSeen(it.key, on), options: SEEN_OPTIONS } : undefined"
          class="msg"
          :class="{ mine: it.mine, first: it.first, last: it.last, fresh: it.fresh, seen: seen.has(it.key) }"
          :style="{ '--c': it.color }"
        >
          <div v-if="!it.mine" class="av" aria-hidden="true">
            <v-avatar
              v-if="it.last"
              :size="30"
              :image="it.avatar ?? undefined"
              :text="it.avatar ? undefined : it.initial"
              :color="it.avatar ? undefined : it.color"
              class="initial"
            />
          </div>
          <div class="col">
            <div v-if="it.first && !it.mine" class="author">{{ it.name }}</div>
            <div class="bubble"><ChatText :html="it.text" /></div>
          </div>
          <time class="stamp" :datetime="it.iso">{{ it.time }}</time>
        </div>
      </template>
    </main>
    </v-infinite-scroll>

    <footer class="composer" :class="{ 'kb-open': keyboardOpen }">
      <Transition name="pill">
        <v-sheet v-if="hasSelection && !locked" class="fmt-pill" rounded="pill" elevation="8">
          <v-btn-group rounded="pill" variant="text" density="comfortable" divided role="toolbar" aria-label="Format">
            <v-btn
              v-for="b in ([['bold', 'Bold'], ['italic', 'Italics'], ['underline', 'Underline'], ['strike', 'Strikethrough']] as const)"
              :key="b[0]"
              :class="['fmt', b[0]]"
              :active="styles[b[0]]"
              :aria-pressed="styles[b[0]]"
              color="primary"
              @pointerdown.prevent
              @mousedown.prevent
              @click="applyFormat(b[0])"
            >
              {{ b[1] }}
            </v-btn>
          </v-btn-group>
        </v-sheet>
      </Transition>
      <div v-if="locked" class="locked">
        <v-icon :icon="mdiLockOutline" size="18" />
        {{ lockText }}
        <v-btn
          v-if="gameStatus"
          size="small"
          variant="tonal"
          :prepend-icon="mdiLightningBolt"
          class="ml-1"
          @click="actionSheet = true"
        >
          Actions
        </v-btn>
      </div>
      <template v-else>
        <div v-if="postLimit" class="limit" :class="{ warn: postLimit.remaining <= 3 }">
          {{ limitText }}
        </div>
        <div v-if="error" class="err">{{ error }}</div>
        <div class="field">
          <v-btn
            v-if="gameStatus"
            :icon="mdiLightningBolt"
            density="compact"
            :variant="actionNeeded ? 'tonal' : 'text'"
            :color="actionNeeded ? 'warning' : undefined"
            :aria-label="actionNeeded ? 'Game actions (action needed)' : 'Game actions'"
            @click="actionSheet = true"
          />
          <div ref="entry" class="entry">
            <v-textarea
              v-model="draft"
              :placeholder="myAlias ? `Message as ${myAlias}` : 'Message'"
              aria-label="Message"
              class="composer-input"
              @input="readSelection(); syncScroll()"
              @scroll="syncScroll"
              @keydown="onKeydown"
              @select="readSelection"
              @keyup="readSelection"
              @mouseup="readSelection"
              @touchend="readSelection"
              @blur="onBlur"
            >
              <!-- Inside the box at the bottom right, like Instagram: it stays put
                   as the box grows upward. Pressing it keeps the keyboard up. -->
              <template #append-inner>
                <v-btn
                  class="send"
                  :icon="mdiSend"
                  color="primary"
                  variant="flat"
                  rounded="pill"
                  width="44"
                  height="32"
                  :disabled="!canSend"
                  aria-label="Send"
                  @pointerdown.prevent
                  @mousedown.prevent
                  @click="send"
                />
              </template>
            </v-textarea>
            <!-- eslint-disable-next-line vue/no-v-html -- escaped text plus fixed tags (composerHtml) -->
            <div ref="mirror" class="mirror" aria-hidden="true" :style="mirrorStyle" v-html="mirrorHtml" />
          </div>
        </div>
      </template>
    </footer>

    <GameActionSheet v-model="actionSheet" :game-id="room.game_id" :room-id="room.id" />
  </div>
</template>

<style scoped>
.chat {
  /* Exactly the visible screen (above the keyboard when it's up; set in fitViewport) */
  height: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.scroller {
  flex: 1;
  min-height: 0;
  overflow-x: hidden; /* the column of times waits off the right edge */
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* Header */
.top {
  flex: none;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: calc(env(safe-area-inset-top) + 6px) 12px 8px 4px;
  background: rgba(var(--v-theme-background), 0.8);
  backdrop-filter: blur(18px) saturate(160%);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.who {
  min-width: 0;
}
.name {
  font-size: 1.1rem;
  font-weight: 650;
  line-height: 1.2;
}
.sub {
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Swipe left for the times (timeDrag). The browser keeps vertical swipes for
   scrolling (Vuetify's v-drag would block them), and nothing is lifted or given a
   grab cursor: the conversation stays part of the page. */
.stream[data-v-drag-handle] {
  touch-action: pan-y;
  cursor: auto;
}
.stream[data-v-dragging] {
  box-shadow: none;
}
/* Every message row (avatar, name, bubble and its time) follows the pull; date
   labels and "New messages" stay put. Each time waits just past its row's right
   edge, faded until it comes in. */
.msg,
.cassy-row {
  position: relative;
  translate: var(--slide) 0;
  transition: translate 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}
.stamp {
  transition: opacity 0.2s ease;
}
.sliding .msg,
.sliding .cassy-row,
.sliding .stamp {
  transition: none;
}
.stamp {
  position: absolute;
  left: 100%;
  bottom: 10px;
  width: v-bind('STAMP_COLUMN + "px"');
  padding-left: 10px;
  box-sizing: border-box;
  font-size: 0.68rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: rgba(var(--v-theme-on-surface), 0.5);
  opacity: var(--reveal);
  pointer-events: none;
}
.cassy-row .stamp {
  top: 50%;
  bottom: auto;
  transform: translateY(-50%);
}

/* Stream */
.stream {
  /* Full width up to 640px. The width is needed: inside v-infinite-scroll (a flex
     column) auto margins alone shrink it to the widest message. */
  width: 100%;
  box-sizing: border-box;
  max-width: 640px;
  margin: 0 auto;
  /* At least the rest of the screen, so a short chat can be swiped for its times
     anywhere, the empty space below the last message included. */
  flex: 1 0 auto;
  padding: 8px 12px 16px;
  display: flex;
  flex-direction: column;
}
.loading {
  display: grid;
  place-items: center;
  padding: 40px;
}
.day {
  text-align: center;
  margin: 18px 0 6px;
}
.day span {
  font-size: 0.72rem;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 99px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.65);
}
/* New messages glow moon silver, then fade once they have been on screen. */
.msg.fresh .bubble,
.cassy.fresh {
  box-shadow:
    0 0 0 1px rgba(var(--v-theme-on-surface), 0.45),
    0 0 18px 2px rgba(var(--v-theme-on-surface), 0.28);
  transition: box-shadow 2.4s ease-out 0.6s;
}
.msg.fresh.seen .bubble,
.cassy.fresh.seen {
  box-shadow:
    0 0 0 1px rgba(var(--v-theme-on-surface), 0),
    0 0 18px 2px rgba(var(--v-theme-on-surface), 0);
}
/* Reduce Motion: a faint outline only, no glow spreading around the bubble. */
@media (prefers-reduced-motion: reduce) {
  .msg.fresh .bubble,
  .cassy.fresh {
    box-shadow: 0 0 0 1px rgba(var(--v-theme-on-surface), 0.35);
    transition: box-shadow 1.2s linear 0.6s;
  }
  .msg.fresh.seen .bubble,
  .cassy.fresh.seen {
    box-shadow: 0 0 0 1px rgba(var(--v-theme-on-surface), 0);
  }
}
.day.start {
  margin-top: 8px;
}
/* Day/Night labels: a sun or moon between hairlines, in the heading serif. Quieter
   than "New messages" (no colour, no capitals), louder than the date pills. */
.phase {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 18px 4px 6px;
  font-size: 0.82rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: rgba(var(--v-theme-on-surface), 0.72);
}
.phase::before,
.phase::after {
  content: '';
  flex: 1;
  height: 1px;
  background: rgba(var(--v-theme-on-surface), 0.14);
}
/* No gold for the sun: amber means "dusk is close" in this app. The moon is moonlight. */
.phase.night .v-icon {
  color: rgb(var(--v-theme-primary));
}
.new-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 16px 4px 4px;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(var(--v-theme-primary));
}
.new-divider::before,
.new-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: rgba(var(--v-theme-primary), 0.45);
}
.cassy-row {
  display: flex;
  justify-content: center;
}
.cassy {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 88%;
  margin: 10px 0;
  padding: 5px 14px 5px 5px;
  border-radius: 99px;
  font-size: 0.8rem;
  font-style: italic;
  background: rgba(var(--v-theme-primary), 0.1);
  border: 1px solid rgba(var(--v-theme-primary), 0.25);
  color: rgba(var(--v-theme-on-surface), 0.8);
}

/* Messages */
.msg {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin-top: 2px;
}
.msg.first {
  margin-top: 12px;
}
.msg.mine {
  justify-content: flex-end;
}
.av {
  width: 30px;
  flex: none;
}
.initial {
  font-size: 0.8rem;
  font-weight: 700;
  color: #fff;
}
.col {
  max-width: 78%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.mine .col {
  align-items: flex-end;
}
.author {
  margin: 0 0 3px 12px;
  font-size: 0.75rem;
  font-weight: 650;
  color: color-mix(in srgb, var(--c) 60%, rgb(var(--v-theme-on-surface)));
}
.bubble {
  padding: 9px 13px;
  border-radius: 20px;
  border-bottom-left-radius: 6px;
  font-size: 0.95rem;
  line-height: 1.38;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: color-mix(in srgb, var(--c) 16%, rgb(var(--v-theme-surface)));
  border: 1px solid color-mix(in srgb, var(--c) 30%, transparent);
}
.msg:not(.mine):not(.first) .bubble {
  border-top-left-radius: 6px;
}
.mine .bubble {
  border-radius: 20px;
  border-bottom-right-radius: 6px;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  border: 0;
}
.mine:not(.first) .bubble {
  border-top-right-radius: 6px;
}

/* Composer */
.composer {
  /* In normal flow under the messages, with no blur: both a pinned bar and a blur
     layer can make iPhone draw the selection away from the text. */
  position: relative;
  flex: none;
  z-index: 10;
  padding: 8px 12px calc(10px + env(safe-area-inset-bottom));
  background: rgb(var(--v-theme-background));
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
/* The home-bar gap isn't needed while the keyboard covers it */
.composer.kb-open {
  padding-bottom: 8px;
}
.field {
  max-width: 640px;
  margin: 0 auto;
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
/* The text box: Vuetify's v-textarea with its own letters made invisible, and a
   styled copy of the text (mirror) laid exactly over it. The mirror copies the
   real text box's size, padding and font at runtime (alignMirror), so the caret
   lines up. Bold is drawn with a stroke and italic is slanted Inter (no italic
   face is loaded), so neither changes a letter's width. */
.entry {
  position: relative;
  flex: 1;
  min-width: 0;
}
.composer-input :deep(textarea) {
  /* Vuetify fades the top of a textarea (for a floating label; we have none). On
     iPhone that mask puts the box on its own layer and Safari then draws the
     selection highlight and handles in the wrong place, so it's turned off here. */
  -webkit-mask-image: none;
  mask-image: none;
  color: transparent;
  -webkit-text-fill-color: transparent;
  caret-color: rgb(var(--v-theme-on-surface));
}
.composer-input :deep(textarea::placeholder) {
  -webkit-text-fill-color: rgba(var(--v-theme-on-surface), 0.45);
}
.composer-input :deep(textarea::selection) {
  background: rgba(var(--v-theme-primary), 0.3);
}
/* Send button: inside the box, pinned to its bottom edge so it stays put as the box
   grows upward, and sized to fit a one-line box. */
.composer-input :deep(.v-field--appended) {
  padding-inline-end: 4px;
}
.composer-input :deep(.v-field__append-inner) {
  align-self: stretch;
  align-items: flex-end;
  padding-top: 0;
  padding-bottom: 4px;
}
.mirror {
  position: absolute;
  margin: 0;
  overflow: hidden;
  pointer-events: none;
  border-style: solid;
  border-color: transparent;
  white-space: pre-wrap;
  overflow-wrap: break-word;
  word-break: normal;
  color: rgb(var(--v-theme-on-surface));
}
.mirror :deep(.mk) {
  opacity: 0.45;
}
.mirror :deep(.b),
.mirror :deep(.bi) {
  -webkit-text-stroke: 0.035em currentColor;
}
.mirror :deep(.i),
.mirror :deep(.bi) {
  font-style: italic;
}
.mirror :deep(.u) {
  text-decoration: underline;
}
.mirror :deep(.s) {
  text-decoration: line-through;
}
/* Format pill: a layer floating just above the composer while text is highlighted */
.fmt-pill {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  padding: 4px;
  white-space: nowrap;
}
.fmt {
  text-transform: none;
  letter-spacing: normal;
}
.fmt.bold {
  font-weight: 750;
}
.fmt.italic {
  font-style: italic;
}
.fmt.underline {
  text-decoration: underline;
}
.fmt.strike {
  text-decoration: line-through;
}
.pill-enter-active,
.pill-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.pill-enter-from,
.pill-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(6px) scale(0.96);
}
.limit,
.err,
.locked {
  max-width: 640px;
  margin: 0 auto 6px;
  font-size: 0.78rem;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), 0.65);
}
.limit.warn {
  color: rgb(var(--v-theme-warning));
  font-weight: 600;
}
.err {
  color: rgb(var(--v-theme-error));
}
.locked {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0 auto;
  padding: 10px;
}
</style>
