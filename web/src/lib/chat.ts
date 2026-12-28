// The desktop chat's small helpers: times as the old chat wrote them (BGG time),
// the Day and Night separators placed between messages, and why you can't post.
import type { ChatMessage, ChatPhase } from 'cassy-shared/api'
import type { CannotPostReason } from 'cassy-shared/chat'
import { BGG_TZ } from './bggTime'

/**
 * A message's time as the old chat wrote it, in BGG time.
 * @param iso - A UTC ISO time.
 * @returns "Dec 20, 8:15 PM"
 */
export function chatTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: BGG_TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))
}

/** One row of the message list: a message, a Day or Night separator, or the "new messages" line. */
export type ChatRow =
  | { kind: 'message'; message: ChatMessage }
  | { kind: 'phase'; key: string; label: string }
  | { kind: 'new'; key: string }

/**
 * The message list's rows: each message, with a "Day 2" or "Night 1" separator before the
 * first message of each phase and a "new messages" line before the first unread one.
 * @param messages - The room's messages, oldest first.
 * @param phases - When each phase began.
 * @param lastReadId - Your read pointer; null: nothing read, so no line.
 * @returns The rows in order.
 */
export function chatRows(messages: ChatMessage[], phases: ChatPhase[], lastReadId: number | null): ChatRow[] {
  const rows: ChatRow[] = []
  let phase: ChatPhase | undefined
  let marked = false
  for (const m of messages) {
    const now = phases.filter((p) => p.startedAt <= m.postTime).at(-1)
    if (now && now !== phase) {
      phase = now
      rows.push({ kind: 'phase', key: `p-${now.startedAt}`, label: `${now.phase === 'day' ? 'Day' : 'Night'} ${now.day}` })
    }
    if (!marked && lastReadId !== null && m.id > lastReadId) {
      marked = true
      rows.push({ kind: 'new', key: 'new' })
    }
    rows.push({ kind: 'message', message: m })
  }
  return rows
}

/** Why you can't post, in the server's words (server/src/api/refusals.ts). */
export const CANNOT_POST_TEXT: Record<CannotPostReason, string> = {
  not_member: "You aren't a member of this room.",
  room_locked: 'This room is locked.',
  you_locked: "You've been locked in this room.",
  window_closed: 'This room is closed to you now.',
  game_finished: 'The game is over.',
  game_not_started: "The game hasn't started yet.",
}
