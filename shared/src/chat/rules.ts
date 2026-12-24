// The chat rules' shared vocabulary: why someone can't post in a room. The
// database decides (sql/procedures/chat/chat_post_refusal.sql); the server,
// the web site and the mobile app all name the reasons the same way.

import { z } from 'zod';

/** Why you can't post in a room, in the order the rules check them. */
export const CANNOT_POST_REASONS = [
  'not_member',
  'room_locked',
  'you_locked',
  'window_closed',
  'game_finished',
  'game_not_started',
] as const;

export const CannotPostReason = z.enum(CANNOT_POST_REASONS);
export type CannotPostReason = z.infer<typeof CannotPostReason>;

/** Who wrote a chat message, as the reader sees it (never a user id). */
export const ChatSender = z.enum(['me', 'cassandra', 'player']);
export type ChatSender = z.infer<typeof ChatSender>;
