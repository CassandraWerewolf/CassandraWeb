// The live layer of one API copy: the outbox reader, the open streams (hub)
// and the doorbell, put together. server.ts makes one; the routes use it; a
// route that changes something calls ring() after its procedure commits
// (phase 5), so the other copies read the outbox at once.

import type { FastifyBaseLogger } from 'fastify';
import { toMessage } from '../chat/rules.ts';
import { callProc as realCallProc, ProcRefusal } from '../db/callProc.ts';
import type { Doorbell } from './doorbell.ts';
import { LiveEvent, type TypingNote } from './events.ts';
import { LiveHub, type LiveFetch } from './hub.ts';
import { OutOfRange, Outbox, type ReadEvents } from './outbox.ts';

/** What the live layer needs: the doorbell, a log, and stand-ins for tests. */
export interface LiveServiceOptions {
  doorbell: Doorbell;
  log: FastifyBaseLogger;
  callProc?: typeof realCallProc;
  pollMs?: number;
}

/** A database flag (0 or 1) as a boolean. */
const flag = (v: unknown) => Number(v) === 1;

/** The live layer of one API copy: the outbox reader, the open streams and the doorbell. */
export class LiveService {
  readonly hub: LiveHub;
  readonly outbox: Outbox;
  /** Reads the outbox after an id (for catching a stream up). */
  readonly read: ReadEvents;
  private readonly doorbell: Doorbell;

  constructor(opts: LiveServiceOptions) {
    const callProc = opts.callProc ?? realCallProc;
    this.doorbell = opts.doorbell;
    // Only cassy_live may read the outbox: it lists every room's activity.
    this.read = async (after, limit) => {
      try {
        return (await callProc('live', 'live_events_after', [after, limit])).map((r) => LiveEvent.parse(r));
      } catch (err) {
        if (err instanceof ProcRefusal && err.code === 'out_of_range') throw new OutOfRange();
        throw err;
      }
    };
    // Everything a viewer gets is fetched as that viewer, with their account.
    const fetch: LiveFetch = {
      message: async (viewer, messageId) => {
        if (!viewer.user) return null;
        const rows = await callProc(viewer.account, 'live_message', [viewer.user.id, messageId]);
        return rows[0] ? toMessage(rows[0]) : null;
      },
      orderConcerns: async (viewer, gameId, seatId) => {
        if (!viewer.user) return false;
        const rows = await callProc(viewer.account, 'live_order_for', [viewer.user.id, gameId, seatId]);
        return flag(rows[0]?.concerns);
      },
      mayRead: async (viewer, roomId) => {
        if (!viewer.user) return false;
        const rows = await callProc(viewer.account, 'perm_chat_room', [viewer.user.id, roomId]);
        return flag(rows[0]?.can_read);
      },
    };
    this.hub = new LiveHub(fetch, opts.log);
    this.outbox = new Outbox({
      read: this.read,
      onEvents: (events) => this.hub.deliver(events),
      onReset: (position) => this.hub.resetAll(position),
      log: opts.log,
      ...(opts.pollMs === undefined ? {} : { pollMs: opts.pollMs }),
    });
    this.doorbell.onRing(() => void this.outbox.check());
    this.doorbell.onTyping((note) => void this.hub.typing(note));
  }

  /** Starts reading the outbox. */
  start(): Promise<void> {
    return this.outbox.start();
  }

  /** New events are in the outbox: tell every API copy (this one too). */
  ring(): void {
    this.doorbell.ring();
  }

  /** Passes a typing note to every copy's streams. */
  typing(note: TypingNote): void {
    this.doorbell.typing(note);
  }

  /** Stops reading, closes every stream and the doorbell. */
  async close(): Promise<void> {
    this.outbox.stop();
    this.hub.closeAll();
    await this.doorbell.close();
  }
}
