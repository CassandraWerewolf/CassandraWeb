// The doorbell between the API copies (and the jobs service, which only rings):
// "there are new events" and typing notes, over Valkey pub/sub. It carries no
// data a viewer could see: every event's content is read from the database
// as each viewer. Without Valkey (development, or Valkey down) the outbox
// poll still finds every event within 2 seconds; typing then reaches only
// this copy's streams.

import type { FastifyBaseLogger } from 'fastify';
import { Redis, type RedisOptions } from 'ioredis';
import type { ValkeyConfig } from '../api/config.ts';
import { TypingNote } from './events.ts';

/** The Valkey channel for "new events are in the outbox". */
export const EVENTS_CHANNEL = 'live:events';
/** The Valkey channel for typing notes. */
export const TYPING_CHANNEL = 'live:typing';

/** The doorbell between API copies: rings for new events, and passes typing notes on. */
export interface Doorbell {
  /** Tell every copy (this one too) that new events are in the outbox. */
  ring(): void;
  /** Calls `handler` whenever any copy rings. */
  onRing(handler: () => void): void;
  /** Passes a typing note to every copy. */
  typing(note: TypingNote): void;
  /** Calls `handler` for each typing note from any copy. */
  onTyping(handler: (note: TypingNote) => void): void;
  /** Disconnects from Valkey. */
  close(): Promise<void>;
}

/** One API copy alone: rings and typing stay in this process. */
export class LocalDoorbell implements Doorbell {
  private ringHandlers: (() => void)[] = [];
  private typingHandlers: ((note: TypingNote) => void)[] = [];
  ring(): void {
    queueMicrotask(() => this.ringHandlers.forEach((h) => h()));
  }
  onRing(handler: () => void): void {
    this.ringHandlers.push(handler);
  }
  typing(note: TypingNote): void {
    queueMicrotask(() => this.typingHandlers.forEach((h) => h(note)));
  }
  onTyping(handler: (note: TypingNote) => void): void {
    this.typingHandlers.push(handler);
  }
  async close(): Promise<void> {}
}

/** Connection options for the doorbell's ACL users (no ready check: INFO isn't allowed). */
function valkeyOptions(config: ValkeyConfig) {
  const url = new URL(config.url);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
    username: config.user,
    password: config.password,
    enableReadyCheck: false,
    maxRetriesPerRequest: 1,
    retryStrategy: (times: number) => Math.min(times * 500, 5000),
  } satisfies RedisOptions;
}

/**
 * The jobs service's side of the doorbell (phase 6): it only rings, after it
 * commits votes, tallies or physics, so the API copies read the new events
 * at once instead of at their next 2-second poll. One connection; the
 * `jobs` ACL user may only PUBLISH on live:* and PING. Errors are logged at
 * most once a minute, never thrown.
 */
export class ValkeyRinger {
  private readonly pub: Redis;
  private lastWarning = 0;

  constructor(config: ValkeyConfig, private readonly log: (line: string) => void) {
    this.pub = new Redis(valkeyOptions(config));
    this.pub.on('error', (err: Error) => this.warn(err));
  }

  private warn(err: Error): void {
    if (Date.now() - this.lastWarning < 60_000) return;
    this.lastWarning = Date.now();
    this.log(`[live] Valkey is not answering (${err.message}); the API's 2-second poll covers`);
  }

  /** Resolves once published (or failed); never throws. */
  async ring(): Promise<void> {
    try {
      await this.pub.publish(EVENTS_CHANNEL, '1');
    } catch (err) {
      this.warn(err instanceof Error ? err : new Error(String(err)));
    }
  }

  close(): void {
    this.pub.disconnect();
  }
}

/**
 * Valkey: two connections (one only listens, as pub/sub requires). The ACL
 * user may only PUBLISH and SUBSCRIBE on live:* and PING (deploy/valkey), so
 * the ready check (INFO) is off. Errors are logged, never thrown: the poll
 * covers for a missing doorbell.
 */
export class ValkeyDoorbell implements Doorbell {
  private readonly pub: Redis;
  private readonly sub: Redis;
  private ringHandlers: (() => void)[] = [];
  private typingHandlers: ((note: TypingNote) => void)[] = [];
  private lastWarning = 0;

  constructor(config: ValkeyConfig, private readonly log: FastifyBaseLogger) {
    const options = valkeyOptions(config);
    this.pub = new Redis(options);
    this.sub = new Redis(options);
    for (const conn of [this.pub, this.sub]) conn.on('error', (err: Error) => this.warn(err));
    this.sub.on('message', (channel: string, message: string) => this.received(channel, message));
    this.sub.subscribe(EVENTS_CHANNEL, TYPING_CHANNEL).catch((err: Error) => this.warn(err));
  }

  private warn(err: Error): void {
    // At most one line a minute while Valkey is away.
    if (Date.now() - this.lastWarning < 60_000) return;
    this.lastWarning = Date.now();
    this.log.warn({ err: { message: err.message } }, 'live: Valkey is not answering; the 2-second poll covers');
  }

  private received(channel: string, message: string): void {
    if (channel === EVENTS_CHANNEL) {
      this.ringHandlers.forEach((h) => h());
    } else if (channel === TYPING_CHANNEL) {
      let note: TypingNote;
      try {
        note = TypingNote.parse(JSON.parse(message));
      } catch {
        return;
      }
      this.typingHandlers.forEach((h) => h(note));
    }
  }

  ring(): void {
    this.pub.publish(EVENTS_CHANNEL, '1').catch((err: Error) => this.warn(err));
  }
  onRing(handler: () => void): void {
    this.ringHandlers.push(handler);
  }
  typing(note: TypingNote): void {
    this.pub.publish(TYPING_CHANNEL, JSON.stringify(note)).catch((err: Error) => this.warn(err));
  }
  onTyping(handler: (note: TypingNote) => void): void {
    this.typingHandlers.push(handler);
  }
  async close(): Promise<void> {
    this.sub.disconnect();
    this.pub.disconnect();
  }
}
