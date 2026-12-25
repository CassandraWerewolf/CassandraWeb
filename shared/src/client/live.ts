// The live stream for the web site (and, from phase 8, the mobile app): one
// per tab. It opens GET /api/live, checks each event against its shape
// (cassy-shared/api, live.ts) and hands it on. The browser reconnects a
// dropped stream by itself, resuming from the last event id; when the server
// refuses one outright (too many streams, the stream switched off, a restart
// in progress) the browser gives up, so this tries again, more slowly each time.

import { LIVE_EVENTS, type LiveEventData, type LiveEventName, type TypingRequest } from '../api/live.ts';
import { API_BASE, apiCall } from './http.ts';

/** What to do with each kind of live event: a handler per event name, each optional. */
export type LiveHandlers = { [K in LiveEventName]?: (data: LiveEventData<K>) => void };

/** Options for {@link openLive}. */
export interface LiveOptions {
  /** The chat room open on the page: only it gets typing. */
  room?: number | null;
  /** For tests: an EventSource stand-in. */
  EventSource?: typeof EventSource;
  /** Waits before trying again after a refused stream, in ms (the last one repeats). */
  retryMs?: readonly number[];
  /**
   * Told when the stream is up (its `hello`) and when it drops (an error, whether the
   * browser is reconnecting or has given up), so a screen can say it may be behind.
   */
  onStatus?: (up: boolean) => void;
}

/** An open live stream, as {@link openLive} returns it. */
export interface LiveStream {
  /** Opens another room: reconnects with it, resuming from the last event (Todd, 2026-12-24). */
  setRoom(room: number | null): void;
  /** Says you're typing in the open room: call it on every keystroke; it sends at most once every 2 s. Throws ApiError (403: you can't post there). */
  typing(): Promise<void>;
  /** This stream's id from `hello`, or null before it. */
  readonly streamId: string | null;
  /** The last event id seen, or null. */
  readonly lastId: string | null;
  /** Closes the stream for good; no more retries. */
  close(): void;
}

/** Waits before retrying a refused stream, in ms; the last one repeats. */
const RETRY_MS = [3000, 10_000, 30_000, 60_000];
/** The server passes on one typing note every 2 s per person; sending more is wasted. */
const TYPING_EVERY_MS = 2000;

/**
 * Opens the live stream (GET /api/live) and hands each checked event to its handler.
 *
 * @param handlers - What to do with each event; events without a handler are ignored.
 * @param options - The open chat room, and stand-ins for tests.
 * @returns The stream: change the room, send typing notices, or close it.
 * @remarks The browser reconnects a dropped stream itself; when the server refuses one outright, this tries again after the waits in `retryMs`.
 */
export function openLive(handlers: LiveHandlers, options: LiveOptions = {}): LiveStream {
  const Source = options.EventSource ?? globalThis.EventSource;
  const retryMs = options.retryMs ?? RETRY_MS;
  let room = options.room ?? null;
  let source: EventSource | null = null;
  let streamId: string | null = null;
  let lastId: string | null = null;
  let failures = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  let typedAt = -Infinity;

  function url(): string {
    const query = new URLSearchParams();
    if (room !== null) query.set('room', String(room));
    // Our own reopen (another room, a retry): resume after the last event. The
    // browser's own reconnects send Last-Event-ID instead.
    if (lastId !== null) query.set('after', lastId);
    const q = query.toString();
    return `${API_BASE}live${q ? `?${q}` : ''}`;
  }

  function connect(): void {
    if (closed) return;
    const es = new Source(url(), { withCredentials: true });
    source = es;
    for (const name of Object.keys(LIVE_EVENTS) as LiveEventName[]) {
      es.addEventListener(name, (ev) => {
        if (source !== es) return;
        const { data, lastEventId } = ev as MessageEvent<string>;
        if (lastEventId) lastId = lastEventId;
        let parsed: unknown;
        try {
          parsed = JSON.parse(data);
        } catch {
          return;
        }
        const checked = LIVE_EVENTS[name].safeParse(parsed);
        if (!checked.success) {
          console.warn(`live: a "${name}" event of an unexpected shape was ignored`, checked.error);
          return;
        }
        if (name === 'hello') {
          streamId = (checked.data as LiveEventData<'hello'>).stream;
          failures = 0;
          options.onStatus?.(true);
        }
        (handlers[name] as ((d: unknown) => void) | undefined)?.(checked.data);
      });
    }
    es.onerror = () => {
      if (source !== es) return;
      options.onStatus?.(false);
      // CONNECTING: the browser is reconnecting by itself. CLOSED: it gave up.
      if (es.readyState !== Source.CLOSED) return;
      source = null;
      streamId = null;
      const wait = retryMs[Math.min(failures, retryMs.length - 1)] ?? 60_000;
      failures++;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        connect();
      }, wait);
    };
  }

  function reopen(): void {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    source?.close();
    source = null;
    streamId = null;
    connect();
  }

  connect();

  return {
    setRoom(next) {
      if (next === room) return;
      room = next;
      reopen();
    },
    async typing() {
      if (room === null || streamId === null || Date.now() - typedAt < TYPING_EVERY_MS) return;
      typedAt = Date.now();
      const body: TypingRequest = { room, stream: streamId };
      await apiCall('POST', 'live/typing', body, null);
    },
    get streamId() {
      return streamId;
    },
    get lastId() {
      return lastId;
    },
    close() {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
      source = null;
    },
  };
}
