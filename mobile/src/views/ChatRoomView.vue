<!-- One chat room, messenger style. Opens at the "New messages" line (or the
     bottom), then marks the room read so the badge drops. The tab bar is hidden
     here; the composer takes its place. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import RoomIcon from '@/components/RoomIcon.vue'
import CassyAvatar from '@/components/CassyAvatar.vue'
import GameActionSheet from '@/components/GameActionSheet.vue'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'
import { useGamesStore } from '@/stores/games'
import { formatClock } from '@/composables/useNow'
import { actionIcon } from '@/lib/actionIcon'
import { errorMessage } from '@/lib/errors'
import type { CannotPostReason, ChatAction, ChatMessage } from '@/api/types'

/** One row in the message stream. */
type StreamItem =
  | { type: 'day'; key: string; label: string }
  | { type: 'new'; key: string }
  | { type: 'cassy'; key: number; text: string }
  | ({ type: 'status'; key: number; who: string; color: string; time: string } & ChatAction)
  | {
      type: 'msg'
      key: number
      text: string
      time: string
      mine: boolean
      /** First / last bubble in a run from the same person. */
      first: boolean
      last: boolean
      name: string
      initial: string
      color: string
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
  return !!a && !a.locked && a.has_actions && !a.submitted
})

const roomId = computed(() => Number(route.params.roomId))
const room = computed(() => chat.roomById(roomId.value))
const messages = computed(() => chat.messagesByRoom[roomId.value] ?? [])

const readUpTo = ref<string | null>(null) // last_view at the moment the room opened: where "New messages" goes
const ready = ref(false)
const draft = ref('')
const sending = ref(false)
const error = ref('')
const textarea = ref<HTMLTextAreaElement | null>(null)

onMounted(async () => {
  if (!session.me) await session.load()
  if (!chat.loaded) await chat.load()
  if (!games.loaded) games.load()
  if (!room.value) return router.replace('/chat')
  readUpTo.value = room.value.last_view
  await chat.loadMessages(roomId.value)
  ready.value = true
  await nextTick()
  const divider = document.querySelector('.new-divider')
  if (divider) divider.scrollIntoView({ block: 'center' })
  else window.scrollTo(0, document.body.scrollHeight)
  chat.markRead(roomId.value)
})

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
const dayKey = (iso: string) => new Date(iso).toDateString()
// Status posts (Cassy notices, game actions) break a run of bubbles.
const isStatus = (m: ChatMessage) => m.from === 'cassy' || !!m.action
const sameRun = (a: ChatMessage | undefined, b: ChatMessage | undefined): boolean =>
  !!a && !!b && !isStatus(a) && !isStatus(b) &&
  a.from === b.from && a.author.name === b.author.name && dayKey(a.post_time) === dayKey(b.post_time) &&
  Math.abs(Date.parse(b.post_time) - Date.parse(a.post_time)) < GROUP_GAP_MS

function dayLabel(iso: string) {
  const d = new Date(iso)
  const diff = Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === -1) return 'Yesterday'
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
}

// Flatten messages into display items: day separators, the "New messages"
// line, Cassy notices, and player messages grouped into runs.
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
    const mine = m.from === 'me'
    const readTo = readUpTo.value
    if (!dividerPlaced && readTo && !mine && m.post_time > readTo) {
      out.push({ type: 'new', key: 'new' })
      dividerPlaced = true
    }
    if (m.from === 'cassy') {
      out.push({ type: 'cassy', key: m.id, text: m.message })
      return
    }
    const name = nameOf(m)
    const color = m.author.color ?? '#888888'
    if (m.action) {
      // A game action the server accepted and the player chose to post here.
      out.push({
        type: 'status',
        key: m.id,
        who: name,
        color,
        time: formatClock(m.post_time),
        ...m.action,
      })
      return
    }
    out.push({
      type: 'msg',
      key: m.id,
      text: m.message,
      time: formatClock(m.post_time),
      mine,
      first: !sameRun(prev, m),
      last: !sameRun(m, next),
      name,
      initial: name.charAt(0).toUpperCase(),
      color,
    })
  })
  return out
})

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
// Post limits are rare; when one is set it is shown, never enforced (same as the main site).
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

function autoGrow() {
  const t = textarea.value
  if (!t) return
  t.style.height = 'auto'
  t.style.height = `${Math.min(t.scrollHeight, 140)}px`
}

async function send() {
  if (!canSend.value) return
  sending.value = true
  error.value = ''
  try {
    await chat.send(roomId.value, draft.value.trim())
    draft.value = ''
    await nextTick()
    autoGrow()
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    sending.value = false
  }
}

// Enter sends; Shift+Enter adds a new line.
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    send()
  }
}
</script>

<template>
  <div v-if="room" class="chat">
    <header class="top">
      <v-btn icon="mdi-arrow-left" variant="text" aria-label="Back to chat rooms" @click="router.push('/chat')" />
      <RoomIcon :room="room" :size="36" />
      <div class="who">
        <div class="name display">{{ room.name }}</div>
        <div class="sub">{{ subtitle }}</div>
      </div>
    </header>

    <main class="stream">
      <div v-if="!ready" class="loading">
        <v-progress-circular indeterminate size="28" color="primary" />
      </div>

      <template v-for="it in items" :key="it.key">
        <div v-if="it.type === 'day'" class="day"><span>{{ it.label }}</span></div>

        <div v-else-if="it.type === 'new'" class="new-divider"><span>New messages</span></div>

        <div v-else-if="it.type === 'cassy'" class="cassy">
          <CassyAvatar :size="22" />
          <span>{{ it.text }}</span>
        </div>

        <div v-else-if="it.type === 'status'" class="status" :class="{ cancelled: it.cancelled }" :style="{ '--c': it.color }">
          <span class="st-icon"><v-icon :icon="actionIcon(it.desc)" size="16" /></span>
          <div class="st-body">
            <div>
              <b class="st-who">{{ it.who }}</b> {{ it.cancelled ? 'cancelled' : 'submitted' }}
              <b>{{ it.desc }}</b><template v-if="it.target"> → {{ it.target }}</template>
            </div>
            <div v-if="it.text" class="st-note">“{{ it.text }}”</div>
          </div>
          <span class="st-time">{{ it.time }}</span>
        </div>

        <div v-else class="msg" :class="{ mine: it.mine, first: it.first, last: it.last }" :style="{ '--c': it.color }">
          <div v-if="!it.mine" class="av" aria-hidden="true">
            <span v-if="it.last" class="initial">{{ it.initial }}</span>
          </div>
          <div class="col">
            <div v-if="it.first && !it.mine" class="author">{{ it.name }}</div>
            <div class="bubble">{{ it.text }}</div>
            <div v-if="it.last" class="time">{{ it.time }}</div>
          </div>
        </div>
      </template>
    </main>

    <footer class="composer">
      <div v-if="locked" class="locked">
        <v-icon icon="mdi-lock-outline" size="18" />
        {{ lockText }}
        <v-btn
          v-if="gameStatus"
          size="small"
          variant="tonal"
          prepend-icon="mdi-lightning-bolt"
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
          <button
            v-if="gameStatus"
            class="act-btn"
            :class="{ needed: actionNeeded }"
            :aria-label="actionNeeded ? 'Game actions (action needed)' : 'Game actions'"
            @click="actionSheet = true"
          >
            <v-icon icon="mdi-lightning-bolt" size="22" />
            <span v-if="actionNeeded" class="dot" />
          </button>
          <textarea
            ref="textarea"
            v-model="draft"
            rows="1"
            :placeholder="myAlias ? `Message as ${myAlias}` : 'Message'"
            aria-label="Message"
            @input="autoGrow"
            @keydown="onKeydown"
          />
          <button class="send" :disabled="!canSend" aria-label="Send" @click="send">
            <v-icon icon="mdi-send" size="20" />
          </button>
        </div>
      </template>
    </footer>

    <GameActionSheet v-model="actionSheet" :game-id="room.game_id" :room-id="room.id" />
  </div>
</template>

<style scoped>
.chat {
  min-height: 100vh;
}

/* Header */
.top {
  position: sticky;
  top: 0;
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

/* Stream */
.stream {
  max-width: 640px;
  margin: 0 auto;
  padding: 8px 12px calc(130px + env(safe-area-inset-bottom));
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
.cassy {
  align-self: center;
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
.msg.last .av {
  margin-bottom: 18px; /* sit beside the bubble, not the timestamp */
}
.initial {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 0.8rem;
  font-weight: 700;
  color: #fff;
  background: var(--c);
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
/* Game-action status posts: centred, like Cassy's notices, tinted by the player's colour */
.status {
  align-self: center;
  display: flex;
  align-items: center;
  gap: 10px;
  width: min(100%, 440px);
  margin: 12px 0;
  padding: 8px 14px 8px 8px;
  border-radius: 16px;
  font-size: 0.85rem;
  line-height: 1.35;
  background: color-mix(in srgb, var(--c) 10%, rgb(var(--v-theme-surface)));
  border: 1px solid color-mix(in srgb, var(--c) 35%, transparent);
}
.st-icon {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #fff;
  background: var(--c);
}
.st-body {
  flex: 1;
  min-width: 0;
}
.st-who {
  color: color-mix(in srgb, var(--c) 60%, rgb(var(--v-theme-on-surface)));
}
.st-note {
  margin-top: 2px;
  font-style: italic;
  color: rgba(var(--v-theme-on-surface), 0.75);
}
.st-time {
  flex: none;
  align-self: flex-start;
  font-size: 0.68rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
}
.status.cancelled .st-body > div:first-child {
  text-decoration: line-through;
  text-decoration-color: rgba(var(--v-theme-on-surface), 0.5);
}
.status.cancelled .st-icon {
  opacity: 0.5;
}
.act-btn {
  position: relative;
  flex: none;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  cursor: pointer;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.8);
}
.act-btn.needed {
  background: rgba(var(--v-theme-warning), 0.18);
  color: rgb(var(--v-theme-warning));
}
.act-btn .dot {
  position: absolute;
  top: 7px;
  right: 8px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: rgb(var(--v-theme-warning));
  box-shadow: 0 0 0 2px rgb(var(--v-theme-background));
}
.time {
  margin: 3px 8px 0;
  font-size: 0.68rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

/* Composer */
.composer {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 10;
  padding: 8px 12px calc(10px + env(safe-area-inset-bottom));
  background: rgba(var(--v-theme-background), 0.85);
  backdrop-filter: blur(18px) saturate(160%);
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.field {
  max-width: 640px;
  margin: 0 auto;
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
textarea {
  flex: 1;
  resize: none;
  max-height: 140px;
  padding: 11px 16px;
  border-radius: 22px;
  font: inherit;
  font-size: 1rem; /* 16px+ stops iPhone zooming in on focus */
  line-height: 1.35;
  color: inherit;
  background: rgba(var(--v-theme-on-surface), 0.07);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  outline: none;
}
textarea:focus {
  border-color: rgba(var(--v-theme-primary), 0.6);
}
textarea:disabled {
  opacity: 0.5;
}
.send {
  flex: none;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  cursor: pointer;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  transition: opacity 0.2s, transform 0.15s;
}
.send:active:not(:disabled) {
  transform: scale(0.92);
}
.send:disabled {
  opacity: 0.35;
  cursor: default;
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
