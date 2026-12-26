<!-- The game chat (step 7.5; the old game_chat.php, "Communications for …"): the room
     in the address (/game/<thread>/chat/<room id>), its messages packed one line each with Day/Night
     separators and a "New messages" line, scrolling back through all you may read; a
     thread opens in the column beside the room. Beside it otherwise: the old tabs (Game
     Orders, Threads, Search, Moderator Controls); the room is picked in the drop-down. Everything goes through
     the shared chat store (cassy-shared/queries chatStore.ts), which the live stream keeps
     current; the server decides who may read, post, edit, hide and search. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { ChatMessage, ChatMessageVersion, ChatSearchResult } from 'cassy-shared/api'
import { ApiError, broadcastMessage, chatHide, chatMarkAllRead, chatMessages, chatMessageVersions, chatSearch, chatThreads } from 'cassy-shared/client'
import { chatPhasesQuery, chatRoomQuery, gameChatRoomsQuery, useChatStore } from 'cassy-shared/queries'
import { computed, nextTick, onUnmounted, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PushMuteLink from '@/components/PushMuteLink.vue'
import ChatLines from '@/components/chat/ChatLines.vue'
import OrdersTab from '@/components/chat/OrdersTab.vue'
import LoadState from '@/components/LoadState.vue'
import OrderLogDialog from '@/components/moderate/OrderLogDialog.vue'
import { useThreadGame } from '@/composables/useThreadGame'
import { CANNOT_POST_TEXT, chatRows, chatTime } from '@/lib/chat'
import { useLiveStore } from '@/stores/live'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const router = useRouter()
const user = useUserStore()
const chat = useChatStore()
const live = useLiveStore()
const { thread, gameId, game, error: gameError } = useThreadGame()

const editor = computed(() => !!game.value?.you.canEdit)
const running = computed(() => ['Sign-up', 'In Progress'].includes(game.value?.effectiveStatus ?? ''))
const finished = computed(() => game.value?.effectiveStatus === 'Finished')
const now = ref(Date.now())
const clock = setInterval(() => (now.value = Date.now()), 15_000)

/** Why an action failed, in the server's words. */
const says = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong; try again.')

// --- Rooms ---------------------------------------------------------------
const roomsQ = useQuery(() => ({ ...gameChatRoomsQuery(gameId.value ?? 0), enabled: gameId.value !== null }))
const rooms = computed(() => roomsQ.data.value ?? [])
const unread = (id: number) => chat.roomById(id)?.unreadCount ?? 0
/** The room in the address, if it's one of yours (else 0). */
const roomId = computed(() => {
  const asked = Number(route.params.room)
  return rooms.value.some((r) => r.id === asked) ? asked : 0
})
function pickRoom(id: number) {
  void router.replace(`/game/${thread.value}/chat/${id}`)
}
// No room in the address: pick one once, after the unread counts are in (your first
// room with something new, else the first), and put it in the address. The room then
// comes only from the address, so reading it never moves you to another.
watchEffect(() => {
  if (roomId.value || !roomsQ.data.value || !(chat.loaded || chat.error)) return
  const first = (rooms.value.find((r) => unread(r.id) > 0) ?? rooms.value[0])?.id
  if (first) pickRoom(first)
})
const detailQ = useQuery(() => ({ ...chatRoomQuery(roomId.value), enabled: roomId.value > 0 }))
const room = computed(() => detailQ.data.value?.room)
const members = computed(() => detailQ.data.value?.members ?? [])
const phasesQ = useQuery(() => ({ ...chatPhasesQuery(roomId.value), enabled: roomId.value > 0 }))
const canPost = computed(() => !!room.value && room.value.cannotPostReason === null)

// --- Opening a room ------------------------------------------------------
/** Your read pointer when the room opened: the "New messages" line goes after it. */
const readUpTo = ref<number | null>(null)
const loading = ref(false)
const loadError = ref('')
const panel = ref<HTMLElement | null>(null)
const messages = computed(() => chat.messagesByRoom[roomId.value] ?? [])
const rows = computed(() => chatRows(messages.value, phasesQ.data.value ?? [], readUpTo.value))
/** The thread open beside the room (its first message's id), if any. */
const threadRootId = ref<number | null>(null)
/** A thread to open once the room it's in has opened (from Threads or Search, or `?thread=` from a notification). */
let pendingThread: number | null = Number(route.query.thread) > 0 ? Number(route.query.thread) : null

function markRead() {
  if (!room.value?.member || document.visibilityState !== 'visible') return
  void chat.markRead(roomId.value).catch(() => {})
}
function toBottom() {
  if (panel.value) panel.value.scrollTop = panel.value.scrollHeight
}

async function openRoom(id: number) {
  if (!id) return
  threadRootId.value = null
  loadError.value = ''
  loading.value = true
  chat.viewing = id
  live.setRoom(id) // typing in this room comes on the stream
  try {
    const state = await detailQ.refresh()
    readUpTo.value = state.data?.room.lastReadId ?? null
    // A room opened before is in the store already, kept current by the live stream.
    if (!chat.messagesByRoom[id]) await chat.loadMessages(id, readUpTo.value)
    else await chat.catchUp(id)
  } catch (e) {
    loadError.value = says(e)
  }
  loading.value = false
  await nextTick()
  const divider = panel.value?.querySelector('.separator.new')
  if (divider instanceof HTMLElement && panel.value) panel.value.scrollTop = divider.offsetTop - 4
  else toBottom()
  markRead()
  if (pendingThread !== null) {
    const root = pendingThread
    pendingThread = null
    await openThread(root)
  }
}
watch(roomId, (id) => void openRoom(id), { immediate: true })

// New lines: follow them if you were at the bottom, and count them read while you look.
watch(
  () => messages.value.length,
  async () => {
    const p = panel.value
    const atBottom = !!p && p.scrollHeight - p.scrollTop - p.clientHeight < 60
    await nextTick()
    if (atBottom) toBottom()
    markRead()
  },
)
const onVisible = () => markRead()
document.addEventListener('visibilitychange', onVisible)
onUnmounted(() => {
  clearInterval(clock)
  document.removeEventListener('visibilitychange', onVisible)
  chat.viewing = null
  live.setRoom(null)
})

// Scrolling to the top loads the page before, keeping your place.
const loadingOlder = ref(false)
async function onScroll() {
  const p = panel.value
  if (!p || p.scrollTop > 40 || loadingOlder.value || chat.hasOlder[roomId.value] === false) return
  loadingOlder.value = true
  const height = p.scrollHeight
  try {
    await chat.loadOlder(roomId.value)
    await nextTick()
    p.scrollTop += p.scrollHeight - height
  } catch {
    // Scrolling up again tries again.
  }
  loadingOlder.value = false
}

// --- Writing -------------------------------------------------------------
const text = ref('')
const threadText = ref('')
const replyTo = ref<ChatMessage | null>(null)
/** Your own message being edited, and in which box. */
const editing = ref<{ m: ChatMessage; inThread: boolean } | null>(null)
const sending = ref(false)
const sendError = ref('')
/** A message as text for the editor; a Giphy or Tenor picture goes back to its address. */
const plain = (html: string | null) =>
  (html ?? '')
    .replace(/<a [^>]*href="(https:[^"]*)"[^>]*><img [^>]*src="\/ext\/[^"]*"[^>]*><\/a>/g, '$1')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '')

async function send(inThread: boolean) {
  const box = inThread ? threadText : text
  const typed = box.value.trim()
  if (!typed || sending.value) return
  sending.value = true
  sendError.value = ''
  try {
    if (editing.value?.inThread === inThread) {
      await chat.edit(roomId.value, editing.value.m, typed)
      if (inThread && threadRootId.value !== null) await chat.loadThread(threadRootId.value)
      editing.value = null
    } else if (inThread) {
      await chat.send(roomId.value, typed, { threadRoot: threadRootId.value! })
    } else {
      await chat.send(roomId.value, typed, replyTo.value ? { replyTo: replyTo.value.id } : {})
      replyTo.value = null
      readUpTo.value = null // your own post: no "New messages" line above it
      await nextTick()
      toBottom()
    }
    box.value = ''
    void detailQ.refetch() // posts left
  } catch (e) {
    sendError.value = says(e)
  }
  sending.value = false
}
/** Enter sends; Shift+Enter makes a new line. Typing tells the room's readers. */
function onKey(e: KeyboardEvent, inThread: boolean) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    void send(inThread)
  } else if (e.key.length === 1) live.typing()
}
function startEdit(m: ChatMessage, inThread: boolean) {
  editing.value = { m, inThread }
  replyTo.value = null
  ;(inThread ? threadText : text).value = plain(m.message)
}
function cancelEdit() {
  if (editing.value) (editing.value.inThread ? threadText : text).value = ''
  editing.value = null
}

async function react(m: ChatMessage, emoji: string) {
  try {
    await chat.react(m, emoji, !m.reactions.some((r) => r.emoji === emoji && r.mine))
  } catch (e) {
    sendError.value = says(e)
  }
}
async function hide(m: ChatMessage, hidden: boolean) {
  try {
    await chatHide(m.id, hidden)
    // The stream brings the change; fetched here too in case it is down.
    if (threadRootId.value !== null && chat.threads[threadRootId.value]?.some((x) => x.id === m.id)) await chat.loadThread(threadRootId.value)
    const [fresh] = await chatMessages(roomId.value, { after: m.id - 1, before: m.id + 1 })
    if (fresh?.id === m.id) chat.receive({ kind: 'hide', gameId: gameId.value, roomId: roomId.value, rootId: null, message: fresh })
  } catch (e) {
    sendError.value = says(e)
  }
}

const typists = computed(() => (chat.typing[roomId.value] ?? []).map((t) => t.name))

// --- Threads beside the room ---------------------------------------------
const threadMsgs = computed(() => (threadRootId.value === null ? [] : (chat.threads[threadRootId.value] ?? [])))
const threadRoot = computed(() => threadMsgs.value[0] ?? null)
const threadRows = computed(() => chatRows(threadMsgs.value.slice(1), [], null))
const threadError = ref('')
async function openThread(root: number) {
  threadRootId.value = root
  threadText.value = ''
  threadError.value = ''
  try {
    await chat.loadThread(root)
    if (room.value?.member) void chat.markThreadRead(root).catch(() => {})
  } catch (e) {
    threadError.value = says(e)
  }
}
watch(
  () => threadMsgs.value.length,
  () => {
    if (threadRootId.value !== null && room.value?.member) void chat.markThreadRead(threadRootId.value).catch(() => {})
  },
)
/** Opens a thread in another room (Threads, Search): the room first. */
function goTo(roomOf: number, root: number | null) {
  if (roomOf === roomId.value) {
    if (root !== null) void openThread(root)
    return
  }
  pendingThread = root
  pickRoom(roomOf)
}

// --- The tabs --------------------------------------------------------------
type Tab = 'orders' | 'threads' | 'search' | 'moderator'
const showOrders = computed(() => !!game.value?.you.isCurrentPlayer && game.value.effectiveStatus === 'In Progress')
/** The tab chosen, else Game Orders for a current player, else Threads. */
const chosenTab = ref<Tab | null>(null)
const tab = computed<Tab>({
  get: () => chosenTab.value ?? (showOrders.value ? 'orders' : 'threads'),
  set: (t) => (chosenTab.value = t),
})

const threadsQ = useQuery({ key: ['chatThreads'], query: () => chatThreads(), enabled: () => tab.value === 'threads' })
const myThreads = computed(() => (threadsQ.data.value ?? []).filter((t) => t.gameId === gameId.value))

async function markAllRead() {
  try {
    await chatMarkAllRead(gameId.value!)
    await chat.load()
  } catch (e) {
    sendError.value = says(e)
  }
}

const canSearch = computed(() => editor.value || finished.value)
const query = ref('')
const found = ref<ChatSearchResult[] | null>(null)
const searchMore = ref(false)
const searchError = ref('')
async function search(more = false) {
  searchError.value = ''
  try {
    const before = more ? found.value?.at(-1)?.id : undefined
    const page = await chatSearch(gameId.value!, { q: query.value, before, limit: 50 })
    found.value = more ? [...(found.value ?? []), ...page] : page
    searchMore.value = page.length === 50
  } catch (e) {
    searchError.value = says(e)
  }
}

const broadcastText = ref('')
const broadcastNote = ref('')
async function sendBroadcast() {
  broadcastNote.value = ''
  try {
    const clientId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    const { rooms: n } = await broadcastMessage(gameId.value!, { text: broadcastText.value, clientId, rooms: 'all' })
    broadcastText.value = ''
    broadcastNote.value = `Sent to ${n} room${n === 1 ? '' : 's'}.`
  } catch (e) {
    broadcastNote.value = says(e)
  }
}
const orderLogOpen = ref(false)

// --- Earlier versions of an edited message --------------------------------
const versionsOf = ref<ChatMessage | null>(null)
const versions = ref<ChatMessageVersion[] | null>(null)
const versionsError = ref('')
async function showVersions(m: ChatMessage) {
  versionsOf.value = m
  versions.value = null
  versionsError.value = ''
  try {
    versions.value = await chatMessageVersions(m.id)
  } catch (e) {
    versionsError.value = says(e)
  }
}
</script>

<template>
  <LoadState v-if="!game" :ready="false" :error="gameError" />
  <template v-else>
    <h1 class="mb-1">Communications for {{ user.name }} in {{ game.title }}</h1>
    <p class="mb-3">
      <router-link :to="`/game/${thread}`">Go to Game Page</router-link>
      <template v-if="editor && running"> · <router-link :to="`/game/${thread}/chat/setup`">Configure Game Communications</router-link></template>
      <PushMuteLink v-if="gameId" :game-id="gameId" prefix=" · " />
    </p>

    <LoadState v-if="!roomsQ.data.value" :ready="false" :error="roomsQ.error.value" />
    <p v-else-if="!rooms.length">You have no chat rooms in this game.</p>

    <!-- A grid of two columns and three rows (header, panel, message box): a thread beside the
         room uses the same rows, so its panel starts level with the room's and is as tall. -->
    <div v-else class="chat">
      <div class="room-top">
        <div class="room-head">
          <b>Chat Room:</b>
          <!-- Looks like the old drop-down; opens a small list where "N new" stands out
               in bold red (a native drop-down can't style its list). -->
          <v-menu location="bottom start" max-height="420">
            <template #activator="{ props: menu }">
              <button v-bind="menu" type="button" class="picker" aria-label="Chat room">
                {{ rooms.find((r) => r.id === roomId)?.name ?? 'Choose a room' }}<b v-if="unread(roomId)" class="count">{{ unread(roomId) }} new</b>
                <span class="arrow">▾</span>
              </button>
            </template>
            <v-list density="compact" class="room-list">
              <v-list-item v-for="r in rooms" :key="r.id" :active="r.id === roomId" @click="pickRoom(r.id)">
                {{ r.name }}<b v-if="unread(r.id)" class="count">{{ unread(r.id) }} new</b>
              </v-list-item>
            </v-list>
          </v-menu>
          <a v-if="rooms.some((r) => unread(r.id))" href="#" class="ml-2" @click.prevent="markAllRead">Mark all read</a>
        </div>
        <div v-if="room" class="room-info">
          <b class="room-name">{{ room.roomName }}</b>
          <template v-if="room.myAlias"> · you post as <b>{{ room.myAlias }}</b></template>
          <template v-if="room.postLimit"> · {{ room.postLimit.remaining }} of {{ room.postLimit.max }} posts left</template>
          <div class="members">
            Members:
            <span v-for="(m, i) in members" :key="m.name"
              ><span :style="{ color: m.color }" :class="{ me: m.mine }">{{ m.name }}</span
              ><template v-if="m.replacing"> (replacing {{ m.replacing }})</template>{{ i < members.length - 1 ? ', ' : '' }}</span
            >
          </div>
        </div>
      </div>

      <div ref="panel" class="panel" @scroll.passive="onScroll">
        <p v-if="loadingOlder" class="empty">Loading earlier messages…</p>
        <p v-else-if="chat.hasOlder[roomId] === false && messages.length" class="empty">The start of what you can read in this room.</p>
        <ChatLines
          :rows="rows"
          :editor="editor"
          :can-post="canPost"
          :now="now"
          @reply="(m) => ((replyTo = m), cancelEdit())"
          @thread="(m) => openThread(m.id)"
          @react="react"
          @edit="(m) => startEdit(m, false)"
          @hide="hide"
          @versions="showVersions"
        />
        <p v-if="loading && !messages.length" class="empty">Loading…</p>
        <p v-else-if="loadError" class="empty err">{{ loadError }}</p>
        <p v-else-if="!rows.length" class="empty">No messages yet.</p>
      </div>

      <div class="bottom">
        <div class="typing">{{ typists.length ? `${typists.join(', ')} ${typists.length === 1 ? 'is' : 'are'} typing…` : '' }}&nbsp;</div>
        <p v-if="room && !canPost" class="read-only">{{ CANNOT_POST_TEXT[room.cannotPostReason!] }} You can read, but not post.</p>
        <form v-else-if="room" class="composer" @submit.prevent="send(false)">
          <div v-if="replyTo" class="chip">
            Replying to <b>{{ replyTo.authorName }}</b>: {{ plain(replyTo.message) }}
            <a href="#" @click.prevent="replyTo = null">cancel</a>
          </div>
          <div v-if="editing && !editing.inThread" class="chip">Editing your message <a href="#" @click.prevent="cancelEdit">cancel</a></div>
          <textarea v-model="text" rows="3" :placeholder="`Message ${room.roomName}`" aria-label="Message" @keydown="onKey($event, false)" />
          <div class="send-row">
            <span class="hint">Enter sends, Shift+Enter for a new line · **bold** *italic* __underline__ ~~strike~~ · @name mentions</span>
            <v-btn type="submit" variant="flat" color="primary" size="small" :loading="sending" :disabled="!text.trim()">{{ editing && !editing.inThread ? 'Save' : 'Send' }}</v-btn>
          </div>
        </form>
        <p v-if="sendError" class="err">{{ sendError }}</p>
      </div>

      <!-- Beside the room: a thread, or the old tabs. -->
      <template v-if="threadRootId !== null">
        <div class="side-head">
          <b>Thread</b> in {{ room?.roomName }}
          <a href="#" class="close" @click.prevent="threadRootId = null">close ✕</a>
        </div>
        <div class="panel">
          <div v-if="threadRoot" class="root">
            <span class="who" :style="{ color: threadRoot.authorColor }">{{ threadRoot.authorName ?? 'Hidden' }} {{ chatTime(threadRoot.postTime) }}:</span>
            {{ ' ' }}<span v-if="threadRoot.message !== null" v-html="threadRoot.message" /><i v-else>This message was hidden by the moderator.</i>
          </div>
          <ChatLines
            :rows="threadRows"
            :editor="editor"
            :can-post="canPost"
            :now="now"
            in-thread
            @reply="() => {}"
            @react="react"
            @edit="(m) => startEdit(m, true)"
            @hide="hide"
            @versions="showVersions"
          />
          <p v-if="threadError" class="empty err">{{ threadError }}</p>
          <p v-else-if="!threadRows.length" class="empty">No replies yet.{{ canPost ? ' Start the thread below.' : '' }}</p>
        </div>
        <div class="bottom">
          <div class="typing">&nbsp;</div>
          <form v-if="canPost" class="composer" @submit.prevent="send(true)">
            <div v-if="editing?.inThread" class="chip">Editing your message <a href="#" @click.prevent="cancelEdit">cancel</a></div>
            <textarea v-model="threadText" rows="3" placeholder="Reply in thread" aria-label="Reply in thread" @keydown="onKey($event, true)" />
            <div class="send-row">
              <v-spacer /><v-btn type="submit" variant="flat" color="primary" size="small" :loading="sending" :disabled="!threadText.trim()">{{ editing?.inThread ? 'Save' : 'Send' }}</v-btn>
            </div>
          </form>
        </div>
      </template>

      <aside v-else class="side">
        <div class="tabs" role="tablist">
          <span v-if="showOrders" role="tab" :class="{ on: tab === 'orders' }" @click="tab = 'orders'">Game Orders</span>
          <span role="tab" :class="{ on: tab === 'threads' }" @click="tab = 'threads'">Threads</span>
          <span role="tab" :class="{ on: tab === 'search' }" @click="tab = 'search'">Search</span>
          <span v-if="editor" role="tab" :class="{ on: tab === 'moderator' }" @click="tab = 'moderator'">Moderator Controls</span>
        </div>

        <div class="tab-body">
          <OrdersTab v-if="tab === 'orders'" :game-id="game.id" />

          <template v-else-if="tab === 'threads'">
            <LoadState v-if="!threadsQ.data.value" :ready="false" :error="threadsQ.error.value" />
            <p v-else-if="!myThreads.length" class="note">You aren't in any threads in this game yet.</p>
            <div v-for="t in myThreads" :key="t.rootId" class="thread-row">
              <a href="#" @click.prevent="goTo(t.roomId, t.rootId)"
                ><b>{{ t.rootAuthor ?? 'Hidden' }}:</b> {{ t.rootHidden ? 'This message was hidden by the moderator.' : plain(t.rootMessage) }}</a
              >
              <div class="note">
                {{ t.roomName }} · {{ t.replyCount }} {{ t.replyCount === 1 ? 'reply' : 'replies' }}<template v-if="t.unreadCount">
                  · <span class="count">{{ t.unreadCount }} new</span></template
                >
              </div>
            </div>
          </template>

          <template v-else-if="tab === 'search'">
            <template v-if="canSearch">
              <form @submit.prevent="search()">
                <input v-model="query" class="search" placeholder="Search this game's chat" aria-label="Search this game's chat" maxlength="100" />
              </form>
              <p v-if="searchError" class="err">{{ searchError }}</p>
              <div v-for="f in found ?? []" :key="f.id" class="result">
                <a href="#" class="note" @click.prevent="goTo(f.roomId, f.threadRootId)">{{ f.roomName }}{{ f.threadRootId ? ' (thread)' : '' }}</a><br />
                <span class="who" :style="{ color: f.authorColor }">{{ f.authorName }} {{ chatTime(f.postTime) }}:</span> <span v-html="f.message" />
              </div>
              <p v-if="found && !found.length" class="note">Nothing found.</p>
              <p v-if="searchMore"><a href="#" @click.prevent="search(true)">More results</a></p>
            </template>
            <p v-else class="note">Search opens to everyone once the game is Finished. Until then, only the moderators can search.</p>
          </template>

          <template v-else-if="tab === 'moderator'">
            <template v-if="running">
              <p class="mb-1"><b>Post to every room</b></p>
              <textarea v-model="broadcastText" rows="3" class="wide" placeholder="Message for all rooms (reaches locked rooms too)" aria-label="Message for all rooms" />
              <div class="send-row">
                <span class="note">{{ broadcastNote }}</span><v-spacer />
                <v-btn variant="flat" color="primary" size="x-small" :disabled="!broadcastText.trim()" @click="sendBroadcast">Send to all</v-btn>
              </div>
            </template>
            <p class="mt-3 mb-1">
              <a href="#" @click.prevent="orderLogOpen = true">Game Order Log</a>
              <template v-if="running"> · <router-link :to="`/game/${thread}/chat/setup`">Configure Game Communications</router-link></template>
            </p>
            <p class="note">You see every room of your game. Hover a line to hide it from the players.</p>
          </template>
        </div>
      </aside>
    </div>

    <v-dialog :model-value="!!versionsOf" max-width="460" @update:model-value="versionsOf = null">
      <v-card title="Earlier versions">
        <v-card-text>
          <p v-if="versionsError" class="err">{{ versionsError }}</p>
          <p v-else-if="!versions" class="note">Loading…</p>
          <p v-for="(v, i) in versions ?? []" :key="i"><span class="note">Until {{ chatTime(v.replacedAt) }}:</span> <span v-html="v.message" /></p>
        </v-card-text>
        <v-card-actions><v-spacer /><v-btn @click="versionsOf = null">Close</v-btn></v-card-actions>
      </v-card>
    </v-dialog>

    <OrderLogDialog v-model="orderLogOpen" :game-id="game.id" :today="game.day" />
  </template>
</template>

<style scoped>
.chat {
  display: grid;
  grid-template-columns: minmax(480px, 1fr) 360px;
  grid-template-rows: auto auto auto;
  grid-auto-flow: column;
  column-gap: 12px;
  max-width: 1100px;
}
/* The tabs box fills the right column from the top. */
.side {
  grid-column: 2;
  grid-row: 1 / 4;
  align-self: start;
  border: 1px solid #8888ff;
  background: #f5f5ff;
  padding: 6px;
}
.room-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}
.picker {
  border: 1px solid #888;
  border-radius: 2px;
  background: #fff;
  padding: 1px 4px;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.picker .arrow {
  margin-left: 6px;
  color: #555;
}
/* The open list: tight rows in the page's own small type. */
.room-list {
  font-size: 13px;
}
.room-list :deep(.v-list-item) {
  min-height: 22px !important;
  padding-top: 1px;
  padding-bottom: 1px;
}
.room-info {
  margin-bottom: 4px;
}
.room-name {
  font-size: 14px;
}
.members .me {
  font-weight: bold;
}
.panel {
  height: 440px;
  overflow-y: auto;
  background: #dddddd;
  border: 1px solid #555555;
  padding: 2px 0;
}
.empty {
  padding: 6px;
  color: #555;
}
.typing {
  font-size: 0.92em;
  color: #555;
  font-style: italic;
  height: 16px;
}
.composer textarea,
.wide {
  width: 100%;
  border: 1px solid #888;
  background: #fff;
  padding: 3px;
  font: inherit;
  resize: vertical;
}
.send-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.hint {
  flex: 1;
  font-size: 0.88em;
  color: #666;
}
.chip {
  background: #e3e9ff;
  border: 1px solid #8888ff;
  padding: 1px 6px;
  margin-bottom: 2px;
  font-size: 0.92em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.read-only {
  color: #555;
  font-style: italic;
}
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-bottom: 6px;
}
.tabs span {
  background: #d1d1e1;
  border: 1px solid #8888ff;
  padding: 2px 5px;
  cursor: pointer;
}
.tabs span.on {
  background: #fff;
  font-weight: bold;
}
.tab-body {
  min-height: 200px;
}
.thread-row,
.result {
  margin-bottom: 5px;
}
.count {
  color: #c00;
  font-weight: bold;
  font-size: 0.92em;
  margin-left: 4px;
}
.note {
  color: #666;
  font-size: 0.92em;
}
.err {
  color: #b00020;
}
.side-head {
  align-self: end;
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: 4px;
}
.side-head .close {
  margin-left: auto;
}
.root {
  position: sticky;
  top: -2px;
  z-index: 1;
  background: #fff;
  border-bottom: 1px solid #999;
  padding: 3px 5px;
  margin-bottom: 2px;
}
.who {
  font-weight: bold;
}
.search {
  width: 100%;
  border: 1px solid #888;
  background: #fff;
  padding: 2px 4px;
  font: inherit;
  margin-bottom: 6px;
}
</style>
