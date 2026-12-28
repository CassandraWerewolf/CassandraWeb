// The open live streams of one API copy, and who gets which event. Every
// chat event is fetched again as each viewer (live_message), every order
// event asked about as each viewer (live_order_for), and every typing note
// checked as each viewer (perm_chat_room): the stream can never show more
// than a page load would. Several tabs of one user share one fetch.

import type { FastifyBaseLogger } from 'fastify';
import type { AuthUser } from '../auth/login.ts';
import type { ChatMessageRow } from '../chat/rules.ts';
import type { DbAccount } from '../db/callProc.ts';
import type { LiveEvent, TypingNote } from './events.ts';
import { OutOfRange, PAGE_SIZE, type ReadEvents } from './outbox.ts';

/** Who a stream belongs to: a user (or nobody) and their database account. */
export interface Viewer {
  user: AuthUser | null;
  account: DbAccount;
}

/** What the hub asks the database, as one viewer; tests replace it. */
export interface LiveFetch {
  /** The message as this viewer sees it, or null when they may not read it. */
  message(viewer: Viewer, messageId: number): Promise<ChatMessageRow | null>;
  /** Whether a seat's orders concern this viewer (null seat: the game's setup). */
  orderConcerns(viewer: Viewer, gameId: number, seatId: number | null): Promise<boolean>;
  /** Whether this viewer may read the room now. */
  mayRead(viewer: Viewer, roomId: number): Promise<boolean>;
}

/** One open stream. `send` writes one Server-Sent Event. */
export interface LiveConnection {
  readonly id: string;
  readonly viewer: Viewer;
  /** The room open on the page, which alone gets typing. */
  readonly room: number | null;
  readonly ip: string | null;
  /** The last event this stream has been brought up to (sent or not for it). */
  lastId: number;
  send(event: string, data: unknown, id?: number): void;
  close(): void;
}

interface Entry {
  conn: LiveConnection;
  /** Still catching up: live events wait in `pending`. */
  replaying: boolean;
  pending: LiveEvent[];
}

const CHAT_KINDS = new Set(['message', 'edit', 'reaction', 'hide']);

/** The open live streams of one API copy, and who gets which event. Every event is checked again as each viewer. */
export class LiveHub {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly fetch: LiveFetch,
    private readonly log: FastifyBaseLogger,
  ) {}

  /** How many streams are open. */
  get size(): number {
    return this.entries.size;
  }

  /** Every open stream. */
  connections(): LiveConnection[] {
    return [...this.entries.values()].map((e) => e.conn);
  }

  /**
   * Adds a stream. Give `after` to catch it up first (a reconnect), with `read` to fetch what it missed.
   *
   * `now` is the outbox's position: after a reset the stream continues from
   * there, so the id the browser reconnects with isn't the old one (which
   * would reset it again on every reconnect).
   */
  async add(conn: LiveConnection, after: number | null, read: ReadEvents, now: () => number = () => 0): Promise<void> {
    const entry: Entry = { conn, replaying: after !== null, pending: [] };
    this.entries.set(conn.id, entry);
    if (after === null) return;
    let position = after;
    try {
      for (;;) {
        const rows = await read(position, PAGE_SIZE);
        if (rows.length > 0) {
          await this.deliverTo(rows, [conn]);
          position = rows[rows.length - 1]!.id;
        }
        if (rows.length < PAGE_SIZE) break;
      }
    } catch (err) {
      if (!(err instanceof OutOfRange)) this.log.warn({ err }, 'live: catching a stream up failed');
      // Away too long (or the outbox moved): the page reloads everything.
      position = Math.max(position, now());
      conn.lastId = position;
      conn.send('reset', {}, position);
    }
    entry.replaying = false;
    const pending = entry.pending.filter((e) => e.id > position);
    entry.pending = [];
    if (this.entries.has(conn.id)) await this.deliverTo(pending, [conn]);
  }

  /** Forgets a closed stream. */
  remove(conn: LiveConnection): void {
    this.entries.delete(conn.id);
  }

  /** New events from the outbox, for every stream (one catching up gets them afterwards). */
  async deliver(events: LiveEvent[]): Promise<void> {
    const ready: LiveConnection[] = [];
    for (const entry of this.entries.values()) {
      if (entry.replaying) entry.pending.push(...events);
      else ready.push(entry.conn);
    }
    await this.deliverTo(events, ready);
  }

  /** The outbox jumped: every stream reloads. */
  /** The outbox jumped: every stream reloads, and continues from the outbox's newest event. */
  resetAll(position: number): void {
    for (const { conn } of this.entries.values()) {
      conn.lastId = position;
      conn.send('reset', {}, position);
    }
  }

  private async deliverTo(events: LiveEvent[], conns: LiveConnection[]): Promise<void> {
    for (const event of events) {
      try {
        await this.deliverOne(event, conns);
      } catch (err) {
        this.log.warn({ err, event: event.id }, 'live: delivering an event failed');
      }
      for (const c of conns) c.lastId = Math.max(c.lastId, event.id);
    }
  }

  private async deliverOne(e: LiveEvent, conns: LiveConnection[]): Promise<void> {
    if (CHAT_KINDS.has(e.kind) && e.message_id !== null) {
      const messageId = e.message_id;
      await this.perUser(conns, async (viewer) => {
        const message = await this.fetch.message(viewer, messageId);
        if (!message) return null;
        // A thread reply also changes its first message's reply count.
        const root = e.kind === 'message' && e.root_id !== null ? await this.fetch.message(viewer, e.root_id) : null;
        return { kind: e.kind, gameId: e.game_id, roomId: e.room_id, rootId: e.root_id, message, ...(root ? { root } : {}) };
      }, 'chat', e.id);
      return;
    }
    switch (e.kind) {
      case 'read':
      case 'thread_read':
        // Your read pointer: only your own tabs, and nothing to fetch.
        for (const c of conns) {
          if (c.viewer.user !== null && c.viewer.user.id === e.user_id) {
            c.send('read', { gameId: e.game_id, roomId: e.room_id, rootId: e.root_id }, e.id);
          }
        }
        return;
      case 'order':
      case 'order_lock': {
        const gameId = e.game_id;
        if (gameId === null) return;
        await this.perUser(conns, async (viewer) => ((await this.fetch.orderConcerns(viewer, gameId, e.seat_id)) ? { gameId } : null), 'orders', e.id);
        return;
      }
      case 'game':
        // A public game page changed: a short note for everyone, logged out too.
        for (const c of conns) c.send('game', { gameId: e.game_id }, e.id);
        return;
      case 'room':
        // A room's setup changed (step 5.5c): only the tabs of the person it
        // was written for, never a public note (who is rearranging which
        // secret room is nobody else's business). Nothing to fetch.
        for (const c of conns) {
          if (c.viewer.user !== null && c.viewer.user.id === e.user_id) {
            c.send('rooms', { gameId: e.game_id, roomId: e.room_id }, e.id);
          }
        }
        return;
      default:
        return;
    }
  }

  /** Asks once per logged-in user and sends each answer (null: nothing) to that user's streams. */
  private async perUser(
    conns: LiveConnection[],
    ask: (viewer: Viewer) => Promise<unknown>,
    event: string,
    /** The outbox event's id (none for typing, which can't be resumed). */
    id: number | undefined,
  ): Promise<void> {
    const byUser = new Map<number, LiveConnection[]>();
    for (const c of conns) {
      if (!c.viewer.user) continue;
      const list = byUser.get(c.viewer.user.id);
      if (list) list.push(c);
      else byUser.set(c.viewer.user.id, [c]);
    }
    await Promise.all(
      [...byUser.values()].map(async (list) => {
        let data: unknown;
        try {
          data = await ask(list[0]!.viewer);
        } catch (err) {
          this.log.warn({ err, event: id }, 'live: fetching for a viewer failed');
          return;
        }
        if (data !== null) for (const c of list) c.send(event, data, id);
      }),
    );
  }

  /**
   * Someone is typing: only to streams that have that room open, that aren't
   * the typist's own, and whose viewer may read the room at this moment.
   * Nothing is stored.
   */
  async typing(note: TypingNote): Promise<void> {
    const conns: LiveConnection[] = [];
    for (const { conn, replaying } of this.entries.values()) {
      if (!replaying && conn.room === note.room && conn.id !== note.stream && conn.viewer.user) conns.push(conn);
    }
    await this.perUser(
      conns,
      async (viewer) => ((await this.fetch.mayRead(viewer, note.room)) ? { roomId: note.room, name: note.name, color: note.color } : null),
      'typing',
      undefined,
    );
  }

  /** Closes every stream (at shutdown). */
  closeAll(): void {
    for (const { conn } of this.entries.values()) conn.close();
    this.entries.clear();
  }
}
