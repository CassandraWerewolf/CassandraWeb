<!-- A room's messages, packed one line each as the old chat did: the name and time in
     bold in the poster's room color, then the message. Day and Night separators and the
     "new messages" line come from chatRows. Under a line: what it quotes, its reactions
     and "N replies" (opens the thread beside the room). Hovering a line shows its
     actions: Reply, Thread, React, Edit (your own, within 5 minutes, while you may post)
     and Hide or Unhide (the game's editors). Message text is the server's cleaned HTML. -->
<script setup lang="ts">
import type { ChatMessage } from 'cassy-shared/api'
import { computed } from 'vue'
import { chatTime, type ChatRow } from '@/lib/chat'

const props = defineProps<{
  rows: ChatRow[]
  /** You edit the game: hidden text shows, and Hide or Unhide. */
  editor: boolean
  /** You may post in this room now (Reply, Thread, React and Edit need it). */
  canPost: boolean
  /** Lines inside a thread: no Thread action and no reply counts. */
  inThread?: boolean
  /** The time now, for the 5-minute edit window. */
  now: number
}>()

const emit = defineEmits<{
  reply: [m: ChatMessage]
  thread: [m: ChatMessage]
  react: [m: ChatMessage, emoji: string]
  edit: [m: ChatMessage]
  hide: [m: ChatMessage, hidden: boolean]
  versions: [m: ChatMessage]
}>()

/** The emoji the React menu offers. */
const EMOJI = ['👍', '👎', '😂', '😮', '🐺', '🌙', '❤️', '🤔']
const EDIT_MINUTES = 5

const canEdit = (m: ChatMessage) => props.canPost && m.sender === 'me' && !m.hidden && props.now - Date.parse(m.postTime) < EDIT_MINUTES * 60_000
/** A quoted message's text on one line, without its tags. */
const plain = (html: string | null) => (html ?? '').replace(/<img[^>]*>/g, '[picture]').replace(/<[^>]+>/g, '')
const messages = computed(() => props.rows)
</script>

<template>
  <div class="lines">
    <template v-for="row in messages" :key="row.kind === 'message' ? row.message.id : row.key">
      <div v-if="row.kind === 'phase'" class="separator"><span>{{ row.label }}</span></div>
      <div v-else-if="row.kind === 'new'" class="separator new"><span>New messages</span></div>
      <div
        v-else
        class="line"
        :class="{ mention: row.message.mentionsMe, cassandra: row.message.sender === 'cassandra', hidden: row.message.hidden }"
      >
        <div v-if="row.message.replyTo" class="quote">
          ↳
          <template v-if="row.message.replyTo.available"
            ><b>{{ row.message.replyTo.authorName }}:</b> {{ plain(row.message.replyTo.message) }}</template
          >
          <i v-else>a message you can't see</i>
        </div>
        <template v-if="row.message.hidden && !editor">
          <i class="gone">This message was hidden by the moderator.</i>
        </template>
        <template v-else>
          <span class="who" :style="{ color: row.message.authorColor }">{{ row.message.authorName }} {{ chatTime(row.message.postTime) }}:</span>
          {{ ' ' }}<span class="text" v-html="row.message.message" />
          <a v-if="row.message.editedAt" href="#" class="note" :class="{ inert: !row.message.versionsAvailable }" @click.prevent="row.message.versionsAvailable && emit('versions', row.message)"
            >(edited)</a
          >
          <span v-if="row.message.hidden" class="note">(hidden from players)</span>
        </template>
        <div v-if="row.message.reactions.length || (!inThread && row.message.replyCount)" class="under">
          <button
            v-for="r in row.message.reactions"
            :key="r.emoji"
            type="button"
            class="reaction"
            :class="{ mine: r.mine }"
            :title="r.names.join(', ')"
            :disabled="!canPost"
            @click="emit('react', row.message, r.emoji)"
          >
            {{ r.emoji }} {{ r.count }}
          </button>
          <a v-if="!inThread && row.message.replyCount" href="#" class="replies" @click.prevent="emit('thread', row.message)"
            >{{ row.message.replyCount }} {{ row.message.replyCount === 1 ? 'reply' : 'replies' }}</a
          >
        </div>
        <span v-if="!row.message.hidden || editor" class="actions">
          <template v-if="canPost && !row.message.hidden && row.message.sender !== 'cassandra'">
            <a href="#" @click.prevent="emit('reply', row.message)">Reply</a>
            <a v-if="!inThread" href="#" @click.prevent="emit('thread', row.message)">Thread</a>
            <v-menu location="bottom end">
              <template #activator="{ props: menu }"><a href="#" v-bind="menu" @click.prevent>React</a></template>
              <div class="picker">
                <button v-for="e in EMOJI" :key="e" type="button" @click="emit('react', row.message, e)">{{ e }}</button>
              </div>
            </v-menu>
            <a v-if="canEdit(row.message)" href="#" @click.prevent="emit('edit', row.message)">Edit</a>
          </template>
          <a v-if="editor && row.message.sender !== 'cassandra'" href="#" @click.prevent="emit('hide', row.message, !row.message.hidden)">{{
            row.message.hidden ? 'Unhide' : 'Hide'
          }}</a>
        </span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.line {
  position: relative;
  padding: 1px 4px;
  line-height: 1.35;
}
.line:hover {
  background: #cfcfcf;
}
.who {
  font-weight: bold;
}
/* A Giphy or Tenor picture (served from /ext/), under the line. */
.text :deep(img) {
  display: block;
  max-width: 100%;
  max-height: 240px;
  margin: 2px 0;
}
.text :deep(p) {
  display: inline;
}
.mention {
  background: #fff3b0;
}
.mention:hover {
  background: #f3e39a;
}
.cassandra .text {
  color: #444;
}
.hidden .who,
.hidden .text {
  opacity: 0.55;
}
.gone {
  color: #666;
}
.note {
  color: #666;
  font-size: 0.9em;
  margin-left: 3px;
}
a.note.inert {
  text-decoration: none;
  cursor: default;
}
.quote {
  color: #555;
  font-size: 0.9em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-left: 2px;
}
.under {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin: 1px 0 2px 12px;
}
.reaction {
  font: inherit;
  font-size: 0.92em;
  padding: 0 5px;
  border: 1px solid #999;
  background: #eee;
  border-radius: 8px;
  cursor: pointer;
}
.reaction.mine {
  border-color: #3355cc;
  background: #e3e9ff;
}
.reaction:disabled {
  cursor: default;
}
.replies {
  font-size: 0.92em;
  font-weight: bold;
}
.actions {
  display: none;
  position: absolute;
  right: 4px;
  top: 0;
  background: #f5f5ff;
  border: 1px solid #8888ff;
  padding: 0 4px;
  font-size: 0.92em;
}
.actions a + a,
.actions a + .v-menu,
.actions :deep(a) {
  margin-left: 6px;
}
.line:hover .actions {
  display: inline;
}
.picker {
  background: #fff;
  border: 1px solid #8888ff;
  padding: 3px;
  display: flex;
  gap: 2px;
}
.picker button {
  font-size: 18px;
  padding: 2px 4px;
  background: none;
  border: 0;
  cursor: pointer;
}
.picker button:hover {
  background: #e3e9ff;
}
.separator {
  display: flex;
  align-items: center;
  margin: 6px 0 3px;
  color: #444;
  font-weight: bold;
  font-size: 0.92em;
}
.separator::before,
.separator::after {
  content: '';
  flex: 1;
  border-top: 1px solid #999;
}
.separator span {
  padding: 0 8px;
}
.separator.new {
  color: #c00;
}
.separator.new::before,
.separator.new::after {
  border-color: #c00;
}
</style>
