<!-- One chat room, messenger style, or one thread in it (/chat/<room>/thread/<first
     message>). A room opens with the first unread message at the top of the screen
     (or at the bottom when nothing is new), then marks the room read so the badge
     drops. New messages glow moon silver and fade as they come into view. Scrolling
     up loads older messages. New lines, edits and reactions arrive on the live
     stream (the shared useLiveStore) and scroll into view if you're at the bottom.
     A long press on a message (a right click with a mouse) opens its menu: react,
     reply, reply in a thread, edit your own within 5 minutes, copy. The tab bar is
     hidden here; the composer takes its place. -->
<script setup lang="ts">
import { mdiArrowLeft, mdiBellOffOutline, mdiBellOutline, mdiClose, mdiContentCopy, mdiEyeOffOutline, mdiForumOutline, mdiHistory, mdiLightningBolt, mdiLockOutline, mdiPencilOutline, mdiReply, mdiSend, mdiTuneVariant, mdiWeatherNight, mdiWeatherSunny } from '@mdi/js'
import { useQuery } from '@pinia/colada'
import type { ChatMessage, ChatPhase } from 'cassy-shared/api'
import type { CannotPostReason } from 'cassy-shared/chat'
import { chatMessageVersions } from 'cassy-shared/client'
import { chatPhasesQuery, chatRoomQuery } from 'cassy-shared/queries'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppSheet from '@/components/AppSheet.vue'
import RoomIcon from '@/components/RoomIcon.vue'
import CassyAvatar from '@/components/CassyAvatar.vue'
import ChatText from '@/components/ChatText.vue'
import GameActionSheet from '@/components/GameActionSheet.vue'
import { useChatStore } from '@/stores/chat'
import { useLiveStore } from 'cassy-shared/queries'
import { usePushStore } from '@/stores/push'
import { useSessionStore } from '@/stores/session'
import { useGamesStore } from '@/stores/games'
import { formatAgo } from '@/composables/useNow'
import { dayKey, dayLabel, formatClock } from '@/lib/time'
import { errorMessage } from '@/lib/errors'
import { activeStyles, composerHtml, plainText, toggleFormat, typedText, type FormatStyle } from '@/lib/chatFormat'

/** A message's reactions, as the stream shows them. */
type Reactions = ChatMessage['reactions']

/** One row in the message stream. */
type StreamItem =
  | { type: 'day'; key: string; label: string }
  /** The game's phase changed since the message before: "Day 3" (sun) or "Night 3" (moon). */
  | { type: 'phase'; key: string; phase: 'day' | 'night'; label: string }
  | { type: 'new'; key: string }
  | { type: 'cassy'; key: number; text: string; iso: string; time: string; fresh: boolean }
  /** A message the moderator hid: players see only that something was there. */
  | { type: 'gone'; key: number; iso: string; time: string }
  | {
      type: 'msg'
      key: number
      message: ChatMessage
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
      /** Their BGG avatar, or null: then the initial shows on their color. */
      avatar: string | null
      /** Posted by someone else since your last visit: it glows until seen. */
      fresh: boolean
      /** The game's editors still see a hidden message, marked as hidden. */
      hidden: boolean
      /** The thread's first message, at the top of the thread screen. */
      root: boolean
    }

/** Quick reactions offered in a message's menu. */
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🐺'] as const
/** Your own messages can be edited this long after posting (the server's rule). */
const EDIT_MS = 5 * 60 * 1000

const route = useRoute()
const router = useRouter()
const chat = useChatStore()
const live = useLiveStore()
const push = usePushStore()

// Mute the room's game: no notifications from it on any device (Settings →
// Notifications lists the muted games).
const muteMenu = ref(false)
const muteNote = ref<string | null>(null)
const muteNoteOpen = computed({ get: () => muteNote.value !== null, set: (v) => !v && (muteNote.value = null) })
const gameMuted = computed(() => (room.value ? push.isMuted(room.value.gameId) : false))
async function toggleMute() {
  if (!room.value) return
  const muting = !gameMuted.value
  muteMenu.value = false
  try {
    await push.setMute(room.value.gameId, muting)
    muteNote.value = muting ? `${room.value.gameTitle} is muted on all your devices.` : `${room.value.gameTitle} can notify you again.`
  } catch (e) {
    muteNote.value = errorMessage(e)
  }
}
const session = useSessionStore()
const games = useGamesStore()

const roomId = computed(() => Number(route.params.roomId))
/** The thread on screen (its first message), or null for the room's main flow. */
const rootId = computed(() => (route.name === 'thread' ? Number(route.params.rootId) : null))
const inThread = computed(() => rootId.value !== null)

// The room (from the chat list, or on its own when the list doesn't have it) and its members.
const detail = useQuery(() => chatRoomQuery(roomId.value))
const room = computed(() => chat.roomById(roomId.value) ?? detail.data.value?.room)
const phasesQuery = useQuery(() => chatPhasesQuery(roomId.value))
const phases = computed<ChatPhase[]>(() => (inThread.value ? [] : (phasesQuery.data.value ?? [])))
const messages = computed(() =>
  rootId.value === null ? (chat.messagesByRoom[roomId.value] ?? []) : (chat.threads[rootId.value] ?? []),
)

// Game orders: offered when you hold a living seat in this room's game.
const actionSheet = ref(false)
const myGame = computed(() => games.games.find((g) => g.id === room.value?.gameId) ?? null)
const actionNeeded = computed(() => {
  const a = myGame.value?.orders
  // Orange until every action has an order in (none or some).
  return !!a && a.alive && !a.locked && a.orderCount < a.actionCount
})

// The phases load when the room opens, and again when new messages arrive (a dawn
// may have come in), at most once a minute: one asked during that minute runs at
// its end, so a new phase isn't missed.
const PHASES_REFRESH_MS = 60_000
let phasesLoadedAt = Date.now()
let phasesTimer: ReturnType<typeof setTimeout> | undefined
function refreshPhases() {
  if (inThread.value) return
  const wait = phasesLoadedAt + PHASES_REFRESH_MS - Date.now()
  if (wait > 0) {
    phasesTimer ??= setTimeout(() => {
      phasesTimer = undefined
      refreshPhases()
    }, wait)
    return
  }
  phasesLoadedAt = Date.now()
  void phasesQuery.refetch()
}
onUnmounted(() => clearTimeout(phasesTimer))

/** Your read pointer when the room opened: the "New messages" line goes after it. */
const readUpTo = ref<number | null>(null)
const ready = ref(false)
const draft = ref('')
const sending = ref(false)
const error = ref('')
// The real text box inside v-textarea (found after it renders; see the composer section).
const textarea = ref<HTMLTextAreaElement | null>(null)

/** Marks what's on screen read: the room up to its newest line, or the thread. */
function markRead() {
  if (rootId.value !== null) void chat.markThreadRead(rootId.value).catch(() => {})
  else void chat.markRead(roomId.value).catch(() => {})
}

onMounted(async () => {
  await session.ensure()
  if (!room.value) await Promise.all([chat.loaded ? null : chat.load(), detail.refresh().catch(() => {})])
  if (!room.value) return router.replace('/chat')
  readUpTo.value = inThread.value ? null : room.value.lastReadId
  chat.viewing = roomId.value
  live.setRoom(roomId.value) // typing in this room comes on the stream
  // Restore a draft left here (the app may have reloaded for an update).
  draft.value = sessionStorage.getItem(draftKey.value) ?? ''
  try {
    if (rootId.value !== null) await chat.loadThread(rootId.value)
    // Loads back as far as your read pointer, so the room can open there. A room
    // opened before is already in the store, kept current by the live stream.
    else if (!chat.messagesByRoom[roomId.value]) await chat.loadMessages(roomId.value, readUpTo.value)
    else await chat.catchUp(roomId.value)
  } catch (e) {
    error.value = errorMessage(e)
  }
  ready.value = true
  await nextTick()
  // The first unread message at the top of the screen, under the "New messages" line.
  const divider = document.querySelector('.new-divider')
  if (divider) divider.scrollIntoView({ block: 'start' })
  else toBottom()
  markRead()
})

// Drafts are kept per room (and thread) for this visit, so leaving and coming
// back, or an update reloading the app, never loses what you typed.
const draftKey = computed(() => `cassandra.draft.${roomId.value}${rootId.value === null ? '' : `.${rootId.value}`}`)
watch(draft, (text) => {
  if (text) sessionStorage.setItem(draftKey.value, text)
  else sessionStorage.removeItem(draftKey.value)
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
  if (live.room === roomId.value) live.setRoom(null)
  window.visualViewport?.removeEventListener('resize', fitViewport)
  window.visualViewport?.removeEventListener('scroll', fitViewport)
})

// New messages from the live stream: follow them down if you were at the bottom,
// otherwise leave you where you're reading; someone else's line, seen here, is read.
// (Runs before the page updates, so "at the bottom" is measured before they're added.)
watch(
  () => messages.value.at(-1)?.id,
  async (last, before) => {
    if (!ready.value || last === undefined || before === undefined || last <= before) return
    refreshPhases()
    const stick = nearBottom()
    await nextTick()
    if (stick) toBottom(true)
    if (messages.value.at(-1)?.sender !== 'me' && document.visibilityState === 'visible') markRead()
  },
)

// --- People -------------------------------------------------------------
// The server sends display names only (aliases where set) and leaves out hidden
// members, so nothing here can reveal who is behind an alias.
const myAlias = computed(() => room.value?.myAlias ?? null)
const subtitle = computed(() => {
  if (!room.value) return ''
  if (inThread.value) return `Thread in ${room.value.roomName}`
  const others = (detail.data.value?.members ?? []).filter((m) => !m.mine).map((m) => m.name)
  return others.length ? `${room.value.gameTitle} · ${others.join(', ')}` : room.value.gameTitle
})
const nameOf = (m: ChatMessage) => (m.sender === 'me' ? 'You' : (m.authorName ?? 'Unknown player'))

// Someone typing in this room (the stream sends it for the room on screen only).
const typists = computed(() => (inThread.value ? [] : (chat.typing[roomId.value] ?? [])))
const typingText = computed(() => {
  const names = typists.value.map((t) => t.name)
  if (names.length === 0) return ''
  if (names.length === 1) return `${names[0]} is typing…`
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`
  return 'Several people are typing…'
})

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
// Cassandra's notices and hidden messages break a run of bubbles. Game orders
// arrive as ordinary posts in bold. In a thread, the first message stands alone.
const isStatus = (m: ChatMessage) => m.sender === 'cassandra' || m.message === null || m.id === rootId.value
const sameRun = (a: ChatMessage | undefined, b: ChatMessage | undefined): boolean =>
  !!a && !!b && !isStatus(a) && !isStatus(b) &&
  a.sender === b.sender && a.authorName === b.authorName && dayKey(a.postTime) === dayKey(b.postTime) &&
  Math.abs(Date.parse(b.postTime) - Date.parse(a.postTime)) < GROUP_GAP_MS

/** The phase a moment falls in: the last one begun by then, or null before the first. */
function phaseAt(iso: string): ChatPhase | null {
  const t = Date.parse(iso)
  let found: ChatPhase | null = null
  for (const p of phases.value) {
    if (Date.parse(p.startedAt) <= t) found = p
    else break
  }
  return found
}

// Flatten messages into display items: day separators, Day/Night labels, the
// "New messages" line, Cassandra's notices, and messages grouped into runs.
// A phase gets a label before its first message; phases nobody wrote in are skipped.
const items = computed<StreamItem[]>(() => {
  const list = messages.value
  const out: StreamItem[] = []
  let dividerPlaced = false
  list.forEach((m, i) => {
    const prev = list[i - 1]
    const next = list[i + 1]
    if (!prev || dayKey(prev.postTime) !== dayKey(m.postTime)) {
      out.push({ type: 'day', key: `day-${m.id}`, label: dayLabel(m.postTime) })
    }
    const phase = phaseAt(m.postTime)
    if (phase && (!prev || phaseAt(prev.postTime) !== phase)) {
      const label = `${phase.phase === 'day' ? 'Day' : 'Night'} ${phase.day}`
      out.push({ type: 'phase', key: `phase-${m.id}`, phase: phase.phase, label })
    }
    const mine = m.sender === 'me'
    const readTo = readUpTo.value
    const fresh = readTo !== null && !mine && m.id > readTo
    if (!dividerPlaced && fresh) {
      out.push({ type: 'new', key: 'new' })
      dividerPlaced = true
    }
    const time = formatClock(m.postTime)
    if (m.message === null) {
      out.push({ type: 'gone', key: m.id, iso: m.postTime, time })
      return
    }
    if (m.sender === 'cassandra') {
      out.push({ type: 'cassy', key: m.id, text: m.message, iso: m.postTime, time, fresh })
      return
    }
    const name = nameOf(m)
    out.push({
      type: 'msg',
      key: m.id,
      message: m,
      text: m.message,
      iso: m.postTime,
      time,
      mine,
      first: !sameRun(prev, m),
      last: !sameRun(m, next),
      name,
      initial: name.charAt(0).toUpperCase(),
      color: m.authorColor,
      avatar: m.avatar,
      fresh,
      hidden: m.hidden,
      root: m.id === rootId.value,
    })
  })
  return out
})

/** "3 replies · 2h ago" under a message that started a thread. */
function repliesText(m: ChatMessage): string {
  const n = m.replyCount ?? 0
  const when = m.lastReplyAt ? ` · ${formatAgo(m.lastReplyAt)}` : ''
  return `${n === 1 ? '1 reply' : `${n} replies`}${when}`
}
const openThread = (m: ChatMessage) => router.push(`/chat/${roomId.value}/thread/${m.id}`)
/** The quoted line above a reply: who and what, on one line. */
const quoteText = (q: NonNullable<ChatMessage['replyTo']>) => (q.available && q.message !== null ? plainText(q.message) : 'A message you can’t see')

// --- Older messages and the new-message glow ------------------------------
// Scrolling to the top loads the page before (v-infinite-scroll keeps your place).
// The last page is reported as 'ok' too, because Vuetify only keeps your place
// for 'ok'; the next call then says 'empty' ("Start of chat").
async function loadOlder({ done }: { done: (status: 'ok' | 'empty' | 'error') => void }) {
  // A thread loads whole (its replies are few); the room pages back.
  if (inThread.value || !chat.hasOlder[roomId.value]) return done('empty')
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
// The server decides who may post (chat_post_refusal); the app only explains.
const locked = computed(() => !!room.value && (room.value.cannotPostReason !== null || room.value.hidden))
const LOCK_REASONS: Record<CannotPostReason, string> = {
  room_locked: 'This room is locked. You can read it, but not post.',
  you_locked: "You've been locked out of posting here. You can still read it.",
  window_closed: "You've left this room. You can read what was posted while you were in it.",
  game_finished: 'This game is over. The room is read-only.',
  game_not_started: 'Only moderators can post before the game starts.',
  not_member: "You're not in this room.",
}
const lockText = computed(() => {
  if (room.value?.hidden) return "You're reading this room unseen, so you can't post here."
  const reason = room.value?.cannotPostReason
  return reason ? LOCK_REASONS[reason] : 'You can read this room, but not post.'
})
// Post limits are rare. Each post counts one down; at 0 the server locks the room
// (or your place in it), and the room then shows as read-only.
const postLimit = computed(() => room.value?.postLimit ?? null)
const limitText = computed(() => {
  const l = postLimit.value
  if (!l) return ''
  if (l.remaining === 0) {
    return l.scope === 'room' ? `This room has used all ${l.max} of its posts` : `You've used all ${l.max} of your posts`
  }
  return `${l.remaining === 1 ? '1 post' : `${l.remaining} posts`} left of ${l.max}${l.scope === 'room' ? ' for this room' : ''}`
})
const canSend = computed(() => !!draft.value.trim() && !sending.value && !locked.value)

// Replying to one message (it's quoted above yours), or editing your own: the bar
// above the text box says which, with an ✕ to stop.
const replyingTo = ref<ChatMessage | null>(null)
const editing = ref<ChatMessage | null>(null)

async function send() {
  if (!canSend.value) return
  sending.value = true
  error.value = ''
  try {
    if (editing.value) {
      await chat.edit(roomId.value, editing.value, draft.value.trim())
      editing.value = null
    } else {
      await chat.send(roomId.value, draft.value.trim(), {
        ...(replyingTo.value ? { replyTo: replyingTo.value.id } : {}),
        ...(rootId.value !== null ? { threadRoot: rootId.value } : {}),
      })
      replyingTo.value = null
      await nextTick()
      toBottom(true)
    }
    draft.value = ''
    // Emptying the box doesn't always fire a selection change on iPhone, so the
    // format pill would stay up: clear the remembered selection here.
    sel.value = { start: 0, end: 0 }
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    sending.value = false
  }
}

function stopReplyOrEdit() {
  if (editing.value) draft.value = ''
  replyingTo.value = null
  editing.value = null
}

/** Each keystroke tells the room you're typing (the stream sends it at most every 2 s). */
function onInput() {
  readSelection()
  syncScroll()
  if (!editing.value && draft.value) live.typing()
}

// --- A message's menu (long press) ----------------------------------------
// A long press (or a right click) opens a sheet: quick reactions on top, then
// Reply, Reply in thread, Edit (your own, for 5 minutes), Earlier versions, Copy.
const LONG_PRESS_MS = 450
const menuFor = ref<ChatMessage | null>(null)
const menuOpen = ref(false)
let pressTimer: ReturnType<typeof setTimeout> | undefined
let pressAt = { x: 0, y: 0 }

function pressStart(m: ChatMessage, e: PointerEvent) {
  clearTimeout(pressTimer)
  pressAt = { x: e.clientX, y: e.clientY }
  pressTimer = setTimeout(() => openMenu(m), LONG_PRESS_MS)
}
function pressMove(e: PointerEvent) {
  // A scroll or a sideways swipe for the times, not a press.
  if (Math.abs(e.clientX - pressAt.x) > 8 || Math.abs(e.clientY - pressAt.y) > 8) clearTimeout(pressTimer)
}
const pressEnd = () => clearTimeout(pressTimer)
onUnmounted(() => clearTimeout(pressTimer))

function openMenu(m: ChatMessage) {
  clearTimeout(pressTimer)
  menuFor.value = m
  versions.value = null
  menuOpen.value = true
  navigator.vibrate?.(10)
}

const canEdit = (m: ChatMessage) => m.sender === 'me' && Date.now() - Date.parse(m.postTime) < EDIT_MS && !locked.value

function reply(m: ChatMessage) {
  menuOpen.value = false
  editing.value = null
  replyingTo.value = m
  textarea.value?.focus()
}
function replyInThread(m: ChatMessage) {
  menuOpen.value = false
  void openThread(m)
}
function startEdit(m: ChatMessage) {
  menuOpen.value = false
  replyingTo.value = null
  editing.value = m
  draft.value = typedText(m.message ?? '')
  void nextTick(() => textarea.value?.focus())
}
async function copy(m: ChatMessage) {
  menuOpen.value = false
  await navigator.clipboard?.writeText(plainText(m.message ?? '')).catch(() => {})
}

/** Adds your reaction, or takes it back if it's already yours. */
async function toggleReaction(m: ChatMessage, emoji: string) {
  menuOpen.value = false
  const on = !m.reactions.some((r) => r.emoji === emoji && r.mine)
  try {
    await chat.react(m, emoji, on)
  } catch (e) {
    error.value = errorMessage(e)
  }
}
const reactionLabel = (r: Reactions[number]) => `${r.emoji} from ${r.names.join(', ')}${r.mine ? '. Tap to take yours back' : '. Tap to add yours'}`

// Earlier versions of an edited message, shown in its menu.
const versions = ref<{ message: string; replacedAt: string }[] | null>(null)
async function showVersions(m: ChatMessage) {
  try {
    versions.value = await chatMessageVersions(m.id)
  } catch (e) {
    error.value = errorMessage(e)
    menuOpen.value = false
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
      <v-btn
        :icon="mdiArrowLeft"
        variant="text"
        :aria-label="inThread ? `Back to ${room.roomName}` : 'Back to chat rooms'"
        @click="router.push(inThread ? `/chat/${roomId}` : '/chat')"
      />
      <div v-if="inThread" class="thread-icon"><v-icon :icon="mdiForumOutline" size="20" /></div>
      <RoomIcon v-else :room="room" :size="36" />
      <div class="who">
        <div class="name display">{{ inThread ? 'Thread' : room.roomName }}</div>
        <div class="sub">{{ subtitle }}</div>
      </div>
      <!-- The live stream is down: what's on screen may be behind until it's back. -->
      <span v-if="!live.up" class="reconnecting" role="status">
        <v-progress-circular indeterminate size="12" width="2" />
        Reconnecting
      </span>
      <!-- Mute the game, anchored to its bell. -->
      <v-menu v-if="!inThread" v-model="muteMenu" location="bottom end" offset="4">
        <template #activator="{ props: menuProps }">
          <v-btn
            v-bind="menuProps"
            :icon="gameMuted ? mdiBellOffOutline : mdiBellOutline"
            variant="text"
            class="bell"
            :class="{ off: gameMuted }"
            :aria-label="gameMuted ? 'Game muted: notification choices' : 'Notification choices'"
          />
        </template>
        <v-list density="comfortable" rounded="xl" class="mute-list">
          <v-list-item
            :prepend-icon="gameMuted ? mdiBellOutline : mdiBellOffOutline"
            :title="gameMuted ? 'Unmute this game' : 'Mute this game'"
            :subtitle="gameMuted ? 'Notifications from it come back' : 'No notifications from it on any device'"
            @click="toggleMute"
          />
          <v-list-item :prepend-icon="mdiTuneVariant" title="Notification settings" @click="router.push({ name: 'notifications' })" />
        </v-list>
      </v-menu>
    </header>
    <v-snackbar v-model="muteNoteOpen" location="top" rounded="xl" color="surface-variant" :timeout="3000">{{ muteNote }}</v-snackbar>

    <div v-if="!ready" class="scroller loading">
      <v-progress-circular indeterminate size="28" color="primary" />
    </div>
    <v-infinite-scroll v-else ref="infinite" class="scroller" side="start" margin="200" @load="loadOlder">
    <template #empty><div class="day start"><span>{{ inThread ? 'Start of thread' : 'Start of chat' }}</span></div></template>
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
            <span><ChatText :html="it.text" /></span>
          </div>
          <time class="stamp" :datetime="it.iso">{{ it.time }}</time>
        </div>

        <!-- Hidden by the moderator: no author, no text, only that something was here. -->
        <div v-else-if="it.type === 'gone'" class="cassy-row">
          <div class="gone">
            <v-icon :icon="mdiEyeOffOutline" size="15" />
            <span>A message was hidden by the moderator</span>
          </div>
          <time class="stamp" :datetime="it.iso">{{ it.time }}</time>
        </div>

        <div
          v-else
          v-intersect="it.fresh ? { handler: (on: boolean) => markSeen(it.key, on), options: SEEN_OPTIONS } : undefined"
          class="msg"
          :class="{ mine: it.mine, first: it.first, last: it.last, fresh: it.fresh, seen: seen.has(it.key), root: it.root }"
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
            <div v-if="(it.first || it.message.replyTo) && !it.mine" class="author">{{ it.name }}</div>
            <!-- The line it replies to, quoted above it. -->
            <div v-if="it.message.replyTo" class="quote">
              <v-icon :icon="mdiReply" size="13" />
              <b v-if="it.message.replyTo.available">{{ it.message.replyTo.authorName ?? 'Someone' }}</b>
              <span>{{ quoteText(it.message.replyTo) }}</span>
            </div>
            <div
              class="bubble"
              :class="{ mention: it.message.mentionsMe, 'hidden-msg': it.hidden }"
              @pointerdown="pressStart(it.message, $event)"
              @pointermove="pressMove"
              @pointerup="pressEnd"
              @pointercancel="pressEnd"
              @pointerleave="pressEnd"
              @contextmenu.prevent="openMenu(it.message)"
            >
              <div v-if="it.hidden" class="hidden-tag"><v-icon :icon="mdiEyeOffOutline" size="13" /> Hidden from players</div>
              <ChatText :html="it.text" />
              <span v-if="it.message.editedAt" class="edited">(edited)</span>
            </div>
            <!-- Reactions: tap one to add yours or take it back. -->
            <div v-if="it.message.reactions.length" class="reactions">
              <button
                v-for="r in it.message.reactions"
                :key="r.emoji"
                type="button"
                class="reaction"
                :class="{ on: r.mine }"
                :aria-label="reactionLabel(r)"
                :aria-pressed="r.mine"
                @click="toggleReaction(it.message, r.emoji)"
              >
                <span class="emoji">{{ r.emoji }}</span><span class="nums">{{ r.count }}</span>
              </button>
            </div>
            <button
              v-if="!inThread && it.message.replyCount"
              type="button"
              class="replies"
              @click="openThread(it.message)"
            >
              <v-icon :icon="mdiForumOutline" size="15" />
              {{ repliesText(it.message) }}
            </button>
          </div>
          <time class="stamp" :datetime="it.iso">{{ it.time }}</time>
        </div>

        <div v-if="inThread && it.type === 'msg' && it.root" class="thread-rule"><span>Replies</span></div>
      </template>

      <Transition name="typing">
        <div v-if="typingText" class="typing" aria-live="polite">
          <span class="dots" aria-hidden="true"><i /><i /><i /></span>{{ typingText }}
        </div>
      </Transition>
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
          v-if="myGame"
          size="small"
          variant="tonal"
          :prepend-icon="mdiLightningBolt"
          class="ml-1"
          @click="actionSheet = true"
        >
          Orders
        </v-btn>
      </div>
      <template v-else>
        <div v-if="postLimit" class="limit" :class="{ warn: postLimit.remaining <= 3 }">
          {{ limitText }}
        </div>
        <div v-if="error" class="err">{{ error }}</div>
        <!-- Replying to a line, or editing your own: said above the box, with ✕ to stop. -->
        <div v-if="replyingTo || editing" class="context">
          <v-icon :icon="editing ? mdiPencilOutline : mdiReply" size="16" />
          <div class="context-text">
            <template v-if="editing"><b>Editing your message</b></template>
            <template v-else-if="replyingTo">
              Replying to <b>{{ nameOf(replyingTo) }}</b>
              <span class="muted"> {{ plainText(replyingTo.message ?? '') }}</span>
            </template>
          </div>
          <v-btn :icon="mdiClose" size="x-small" variant="text" aria-label="Stop" @click="stopReplyOrEdit" />
        </div>
        <div class="field">
          <v-btn
            v-if="myGame"
            :icon="mdiLightningBolt"
            density="compact"
            :variant="actionNeeded ? 'tonal' : 'text'"
            :color="actionNeeded ? 'warning' : undefined"
            :aria-label="actionNeeded ? 'Game orders (action needed)' : 'Game orders'"
            @click="actionSheet = true"
          />
          <div ref="entry" class="entry">
            <v-textarea
              v-model="draft"
              :placeholder="inThread ? 'Reply in thread' : myAlias ? `Message as ${myAlias}` : 'Message'"
              aria-label="Message"
              class="composer-input"
              @input="onInput"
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
                  :aria-label="editing ? 'Save' : 'Send'"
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

    <GameActionSheet v-model="actionSheet" :game-id="room.gameId" :room-id="room.roomId" />

    <!-- A message's menu: a long press (or a right click). -->
    <AppSheet v-model="menuOpen">
      <template v-if="menuFor">
        <div class="menu-quote">
          <b>{{ nameOf(menuFor) }}</b>
          <span class="muted">{{ plainText(menuFor.message ?? '') }}</span>
        </div>
        <div v-if="!locked" class="quick" role="group" aria-label="React">
          <button
            v-for="e in QUICK_REACTIONS"
            :key="e"
            type="button"
            class="quick-emoji"
            :class="{ on: menuFor.reactions.some((r) => r.emoji === e && r.mine) }"
            :aria-label="`React with ${e}`"
            @click="toggleReaction(menuFor, e)"
          >
            {{ e }}
          </button>
        </div>
        <v-list v-if="!versions" class="menu" density="comfortable">
          <v-list-item v-if="!locked" :prepend-icon="mdiReply" title="Reply" @click="reply(menuFor)" />
          <v-list-item
            v-if="!inThread && menuFor.replyCount !== null"
            :prepend-icon="mdiForumOutline"
            :title="menuFor.replyCount ? 'Open thread' : 'Reply in thread'"
            @click="replyInThread(menuFor)"
          />
          <v-list-item v-if="canEdit(menuFor)" :prepend-icon="mdiPencilOutline" title="Edit" subtitle="For 5 minutes after posting" @click="startEdit(menuFor)" />
          <v-list-item v-if="menuFor.versionsAvailable" :prepend-icon="mdiHistory" title="Earlier versions" @click="showVersions(menuFor)" />
          <v-list-item :prepend-icon="mdiContentCopy" title="Copy text" @click="copy(menuFor)" />
        </v-list>
        <div v-else class="versions">
          <div class="eyebrow">Earlier versions</div>
          <div v-for="(v, i) in versions" :key="i" class="version">
            <ChatText :html="v.message" />
            <div class="muted small">Replaced {{ formatAgo(v.replacedAt) }}</div>
          </div>
        </div>
      </template>
    </AppSheet>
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
   than "New messages" (no color, no capitals), louder than the date pills. */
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
/* Thread screen header icon, and the "Reconnecting" mark (the live stream is down). */
.thread-icon {
  width: 36px;
  height: 36px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}
.top .who {
  flex: 1;
}
.bell {
  flex: none;
  margin-right: -8px;
}
.bell.off {
  color: rgba(var(--v-theme-on-surface), 0.5);
}
.mute-list :deep(.v-list-item-subtitle) {
  font-size: 0.78rem;
}
.reconnecting {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 99px;
  font-size: 0.72rem;
  font-weight: 600;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.7);
}

/* A message hidden from you by the moderator: a quiet placeholder. */
.gone {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0;
  padding: 4px 12px;
  border-radius: 99px;
  font-size: 0.78rem;
  font-style: italic;
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.25);
  color: rgba(var(--v-theme-on-surface), 0.55);
}
/* The game's editors see a hidden message, dimmed and marked. */
.bubble.hidden-msg {
  opacity: 0.6;
  border-style: dashed;
}
.hidden-tag {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 2px;
  font-size: 0.7rem;
  font-weight: 650;
  font-style: normal;
}
/* A message that mentions you: a moonlit edge, and the name itself highlighted. */
.bubble.mention {
  border-color: rgba(var(--v-theme-primary), 0.75) !important;
  box-shadow: 0 0 14px rgba(var(--v-theme-primary), 0.25);
}
.bubble :deep(.mention) {
  padding: 0 3px;
  border-radius: 5px;
  font-weight: 650;
  background: rgba(var(--v-theme-primary), 0.22);
}
.mine .bubble :deep(.mention) {
  background: rgba(var(--v-theme-on-primary), 0.2);
}
.bubble {
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}
.edited {
  margin-left: 6px;
  font-size: 0.7rem;
  opacity: 0.65;
}
/* The line a reply quotes, above its bubble. */
.quote {
  display: flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  margin: 0 8px 3px;
  padding: 3px 10px;
  border-left: 2px solid color-mix(in srgb, var(--c) 60%, transparent);
  border-radius: 4px;
  font-size: 0.76rem;
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgba(var(--v-theme-on-surface), 0.7);
}
.quote span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.mine .quote {
  border-left-color: rgb(var(--v-theme-primary));
}
/* Reactions: pills just under the bubble, yours lit. */
.reactions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: -6px 8px 0;
  position: relative;
}
.reaction {
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px;
  border-radius: 99px;
  font-size: 0.75rem;
  font-weight: 600;
  background: rgb(var(--v-theme-card));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  color: rgba(var(--v-theme-on-surface), 0.8);
}
.reaction.on {
  background: rgba(var(--v-theme-primary), 0.2);
  border-color: rgba(var(--v-theme-primary), 0.6);
  color: rgb(var(--v-theme-on-surface));
}
.reaction .emoji {
  font-size: 0.9rem;
}
/* "3 replies": opens the thread. */
.replies {
  background: none;
  border: 0;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin: 4px 8px 0;
  padding: 2px 4px;
  font-size: 0.78rem;
  font-weight: 650;
  color: rgb(var(--v-theme-primary));
}
/* Thread screen: its first message, then a rule, then the replies. */
.msg.root {
  margin-top: 12px;
}
.thread-rule {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 14px 4px 2px;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.55);
}
.thread-rule::before,
.thread-rule::after {
  content: '';
  flex: 1;
  height: 1px;
  background: rgba(var(--v-theme-on-surface), 0.14);
}
/* "Howl is typing…" at the foot of the stream. */
.typing {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 4px 0 38px;
  font-size: 0.78rem;
  font-style: italic;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.dots {
  display: inline-flex;
  gap: 3px;
  padding: 6px 8px;
  border-radius: 99px;
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.dots i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  animation: blink 1.2s infinite ease-in-out;
}
.dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.dots i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes blink {
  0%,
  80%,
  100% {
    opacity: 0.25;
  }
  40% {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dots i {
    animation: none;
    opacity: 0.6;
  }
}
.typing-enter-active,
.typing-leave-active {
  transition: opacity 0.2s ease;
}
.typing-enter-from,
.typing-leave-to {
  opacity: 0;
}
/* Replying or editing: a bar above the text box. */
.context {
  max-width: 640px;
  margin: 0 auto 6px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 4px 4px 12px;
  border-left: 3px solid rgb(var(--v-theme-primary));
  border-radius: 8px;
  font-size: 0.8rem;
  background: rgba(var(--v-theme-primary), 0.08);
}
.context-text {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* A message's menu. */
.menu-quote {
  display: flex;
  gap: 6px;
  padding: 18px 20px 6px;
  font-size: 0.85rem;
  white-space: nowrap;
  overflow: hidden;
}
.menu-quote .muted {
  overflow: hidden;
  text-overflow: ellipsis;
}
.quick {
  display: flex;
  justify-content: space-around;
  padding: 8px 12px;
}
.quick-emoji {
  border: 0;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  font-size: 1.5rem;
  background: rgba(var(--v-theme-on-surface), 0.06);
  transition: transform 0.12s ease;
}
.quick-emoji:active {
  transform: scale(0.9);
}
.quick-emoji.on {
  background: rgba(var(--v-theme-primary), 0.25);
  box-shadow: inset 0 0 0 1px rgb(var(--v-theme-primary));
}
.menu {
  padding-bottom: env(safe-area-inset-bottom);
}
.versions {
  display: grid;
  gap: 10px;
  padding: 12px 20px calc(20px + env(safe-area-inset-bottom));
}
.version {
  padding: 8px 12px;
  border-radius: 14px;
  background: rgba(var(--v-theme-on-surface), 0.05);
}
.small {
  font-size: 0.75rem;
}
</style>
