<!-- Chat rooms grouped by game. Games with unread rooms come first, and unread
     rooms lead within each game. Pull down to refresh. -->
<script setup lang="ts">
import type { PullToRefreshLoad } from '@/lib/pullToRefresh'
import type { ChatRoom } from '@/api/types'
import { computed, onMounted } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import RoomIcon from '@/components/RoomIcon.vue'
import { useChatStore } from '@/stores/chat'
import { formatAgo, useNow } from '@/composables/useNow'
import { plainText } from '@/lib/chatFormat'

const chat = useChatStore()
const now = useNow()

onMounted(() => {
  if (!chat.loaded) chat.load()
})

async function refresh({ done }: PullToRefreshLoad) {
  await chat.load()
  done('ok')
}

// sortedRooms is already unread-first, then most recent, so the first time we
// meet a game decides the game's position.
const groups = computed(() => {
  const byGame = new Map()
  for (const room of chat.sortedRooms) {
    if (!byGame.has(room.game_id)) byGame.set(room.game_id, { id: room.game_id, title: room.game_title, rooms: [] })
    byGame.get(room.game_id).rooms.push(room)
  }
  return [...byGame.values()]
})

const headline = computed(() => {
  if (!chat.loaded) return 'Checking your rooms…'
  const n = chat.unreadRoomCount
  if (n === 0) return 'All caught up'
  return n === 1 ? '1 room has new messages' : `${n} rooms have new messages`
})

function preview(room: ChatRoom) {
  const m = room.last_message
  if (!m) return 'No messages yet'
  if (m.from === 'cassy') return m.message
  const who = m.from === 'me' ? 'You' : (m.author.name ?? 'Someone')
  if (m.action) {
    const a = m.action
    return `${who} ${a.cancelled ? 'cancelled' : 'submitted'} ${a.desc}${a.target ? ` → ${a.target}` : ''}`
  }
  return `${who}: ${plainText(m.message)}`
}

function badges(room: ChatRoom) {
  const out: { text: string; icon: string; warn?: boolean }[] = []
  if (!room.can_post) out.push({ text: 'Read-only', icon: 'mdi-lock-outline' })
  // Shown only when a post limit is actually set (rare).
  const limit = room.post_limit
  if (limit) {
    const n = limit.remaining
    const text = n === 0 ? 'Post limit reached' : n === 1 ? '1 post left' : `${n} posts left`
    out.push({ text, icon: 'mdi-message-badge-outline', warn: n <= 3 })
  }
  return out
}
</script>

<template>
  <v-pull-to-refresh @load="refresh">
    <div class="page">
      <PageHeader eyebrow="Chat" :title="headline" compact />

      <div v-if="!chat.loaded" class="stack">
        <v-skeleton-loader v-for="n in 4" :key="n" type="list-item-avatar-two-line" class="glass skel" />
      </div>

      <div v-else-if="groups.length === 0" class="empty glass">
        <v-icon icon="mdi-chat-sleep-outline" size="40" color="primary" />
        <div class="display">No chat rooms yet</div>
        <div class="muted">Rooms appear here when a moderator adds you to one.</div>
      </div>

      <template v-else>
      <section v-for="game in groups" :key="game.id" class="game">
        <div class="eyebrow game-title">{{ game.title }}</div>
        <div class="rooms glass">
          <router-link
            v-for="room in game.rooms"
            :key="room.id"
            :to="`/chat/${room.id}`"
            class="room"
            :class="{ unread: room.unread_count > 0 }"
          >
            <RoomIcon :room="room" :unread="room.unread_count > 0" />
            <div class="body">
              <div class="line1">
                <span class="name">{{ room.name }}</span>
                <span class="time nums">{{ room.last_message ? formatAgo(room.last_message.post_time, now) : '' }}</span>
              </div>
              <div class="line2">
                <span class="preview">{{ preview(room) }}</span>
                <span v-if="room.unread_count" class="count nums" :aria-label="`${room.unread_count} unread`">
                  {{ room.unread_count }}
                </span>
              </div>
              <div v-if="badges(room).length" class="badges">
                <span v-for="b in badges(room)" :key="b.text" class="badge" :class="{ warn: b.warn }">
                  <v-icon :icon="b.icon" size="13" /> {{ b.text }}
                </span>
              </div>
            </div>
          </router-link>
        </div>
      </section>
      </template>
    </div>
  </v-pull-to-refresh>
</template>

<style scoped>
.stack {
  display: grid;
  gap: 12px;
}
.skel {
  border-radius: 24px;
  background: transparent;
}
.game + .game {
  margin-top: 22px;
}
.game-title {
  margin: 0 4px 8px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rooms {
  border-radius: 24px;
  overflow: hidden;
}
.room {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 14px 16px;
  color: inherit;
  text-decoration: none;
  transition: background 0.15s;
}
.room + .room {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.room:active {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.body {
  flex: 1;
  min-width: 0;
}
.line1,
.line2 {
  display: flex;
  align-items: center;
  gap: 8px;
}
.name {
  flex: 1;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.time {
  font-size: 0.78rem;
  color: rgba(var(--v-theme-on-surface), 0.55);
}
.line2 {
  margin-top: 2px;
}
.preview {
  flex: 1;
  font-size: 0.88rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.unread .name {
  font-weight: 750;
}
.unread .preview {
  color: rgba(var(--v-theme-on-surface), 0.92);
}
.unread .time {
  color: rgb(var(--v-theme-primary));
  font-weight: 600;
}
.count {
  min-width: 22px;
  height: 22px;
  padding: 0 7px;
  border-radius: 99px;
  display: grid;
  place-items: center;
  font-size: 0.75rem;
  font-weight: 700;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}
.badges {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}
.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 99px;
  font-size: 0.72rem;
  font-weight: 600;
  background: rgba(var(--v-theme-on-surface), 0.07);
  color: rgba(var(--v-theme-on-surface), 0.7);
}
.badge.warn {
  background: rgba(var(--v-theme-warning), 0.14);
  color: rgb(var(--v-theme-warning));
}
.empty {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 32px 20px;
  border-radius: 24px;
  text-align: center;
}
.empty .display {
  font-size: 1.2rem;
}
</style>
