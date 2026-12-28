// Reads the outbox (Live_events) after the last event seen: when the doorbell
// rings, and every 2 seconds whatever happens, so an API copy that missed a
// ring (a restart, Valkey down) catches up on its own. Reads one at a time, by
// id, so an event is handed on once however it was noticed.

import type { FastifyBaseLogger } from 'fastify';
import type { LiveEvent } from './events.ts';

/** The events after `after` (null: only the newest, to start from). Throws OutOfRange. */
export type ReadEvents = (after: number | null, limit: number) => Promise<LiveEvent[]>;

/** The outbox can't continue from this id (older than what's kept, or newer than the newest). */
export class OutOfRange extends Error {
  constructor() {
    super('out_of_range');
    this.name = 'OutOfRange';
  }
}

/** How often the outbox is read whatever happens, in ms. */
export const POLL_MS = 2000;
/** The most events read at once. */
export const PAGE_SIZE = 500;

/** What the outbox reader needs: how to read, what to do with events and resets, a log, and timings. */
export interface OutboxOptions {
  read: ReadEvents;
  /** New events, in order; awaited before the next page. */
  onEvents: (events: LiveEvent[]) => Promise<void>;
  /** The outbox jumped (a restored backup): every stream starts again from `position`, its newest event. */
  onReset: (position: number) => void;
  log: FastifyBaseLogger;
  pollMs?: number;
  pageSize?: number;
}

/**
 * Reads Live_events after the last event seen, when the doorbell rings and every {@link POLL_MS} ms, and hands each event on once.
 */
export class Outbox {
  /** The last event handed on (0: none yet). */
  position = 0;
  /** A jump was found but the newest event couldn't be read yet: reset once it can. */
  private resetDue = false;
  private started = false;
  private reading: Promise<void> | null = null;
  private again = false;
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(private readonly opts: OutboxOptions) {}

  /** Starts after the newest event (a fresh API copy doesn't replay history), then polls. */
  async start(): Promise<void> {
    await this.begin().catch((err: unknown) => this.opts.log.warn({ err }, 'live: the outbox could not be read yet; retrying'));
    this.timer = setInterval(() => void this.check(), this.opts.pollMs ?? POLL_MS);
    this.timer.unref();
  }

  private async begin(): Promise<void> {
    const newest = await this.opts.read(null, 1);
    this.position = newest[0]?.id ?? 0;
    this.started = true;
  }

  /** Reads what's new (the doorbell rang, or the poll). Overlapping calls run once more after the current read. */
  check(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.reading) {
      this.again = true;
      return this.reading;
    }
    this.reading = this.drain().finally(() => {
      this.reading = null;
      if (this.again) {
        this.again = false;
        void this.check();
      }
    });
    return this.reading;
  }

  private async drain(): Promise<void> {
    if (!this.started) {
      try {
        await this.begin();
      } catch {
        return;
      }
      if (this.resetDue) {
        this.resetDue = false;
        this.opts.onReset(this.position);
      }
    }
    const pageSize = this.opts.pageSize ?? PAGE_SIZE;
    for (;;) {
      let rows: LiveEvent[];
      try {
        rows = await this.opts.read(this.position, pageSize);
      } catch (err) {
        if (err instanceof OutOfRange) {
          this.opts.log.warn({ position: this.position }, 'live: the outbox jumped; starting again from its newest event');
          try {
            await this.begin();
          } catch {
            this.started = false;
            this.resetDue = true;
            return;
          }
          this.opts.onReset(this.position);
          return;
        }
        this.opts.log.warn({ err }, 'live: reading the outbox failed');
        return;
      }
      if (rows.length === 0) return;
      await this.opts.onEvents(rows);
      this.position = rows[rows.length - 1]!.id;
      if (rows.length < pageSize) return;
    }
  }

  /** Stops polling. */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }
}
