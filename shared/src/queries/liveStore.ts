// The live stream as a Pinia store, one per tab, for both apps (phase 8.2; it
// was each app's own until then). It turns each event into fresh data, so
// nothing on screen needs a timer:
//   - every event refreshes what the shared table says (live.ts, refreshesFor):
//     a game's change that game's queries and the lists; reset everything but
//     `me`; login `me`. A rooms event also refreshes that room's own data.
//     Refreshes wait LIVE_REFRESH_MS and go out once each: a stream catching up
//     after a phone wakes can bring dozens of events at once, and refreshing
//     the front page for each one tripped Cloudflare's flood limit;
//   - chat lines, read pointers and typing go to whoever listens (`on`): the
//     chat screens of each app.
// It opens once we know who is logged in (the shared meQuery), and follows
// logins and logouts, so it always carries what the person now on screen may see.
import { useQuery, useQueryCache } from '@pinia/colada';
import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import type { LiveEventData, LiveEventName } from '../api/live.ts';
import { openLive, type LiveHandlers, type LiveStream } from '../client/live.ts';
import { keys } from './keys.ts';
import { refreshesFor, type Refresh } from './live.ts';
import { meQuery } from './queries.ts';

/** How long refreshes from live events gather before they go out, each once (ms). */
export const LIVE_REFRESH_MS = 1000;

/** How an app starts the stream (each app calls `start` once). */
export interface LiveStartOptions {
  /** Open it while logged out too, for the public pages' events (the desktop site). Default true. */
  loggedOut?: boolean;
  /**
   * When someone else is logged in now (in another tab or on another device):
   * 'reopen' a stream for them (default), or 'reload' the page so nothing of the
   * last person stays on screen (the mobile app).
   */
  onUserChange?: 'reopen' | 'reload';
}

/** The live stream (GET /api/live) for this tab: connection state, the room on screen, and event listeners. */
export const useLiveStore = defineStore('live', () => {
  const queryCache = useQueryCache();
  const me = useQuery(meQuery);

  /** The chat room on screen (only it gets typing). */
  const room = ref<number | null>(null);
  /** The stream has said hello at least once. */
  const connected = ref(false);
  /** The stream is connected now (its hello arrived, no error since): the "Reconnecting" marks. */
  const up = ref(true);

  let stream: LiveStream | null = null;
  let started = false;
  const listeners = new Map<LiveEventName, Set<(data: never) => void>>();

  /**
   * Listens to one kind of event (the chat screens: chat, read, typing, reset).
   * @param name - The event.
   * @param handler - Called with each event's data.
   * @returns The way to stop listening.
   */
  function on<K extends LiveEventName>(name: K, handler: (data: LiveEventData<K>) => void): () => void {
    let set = listeners.get(name);
    if (!set) listeners.set(name, (set = new Set()));
    set.add(handler as (data: never) => void);
    return () => void set.delete(handler as (data: never) => void);
  }

  function emit<K extends LiveEventName>(name: K, data: LiveEventData<K>) {
    for (const handler of listeners.get(name) ?? []) (handler as (d: LiveEventData<K>) => void)(data);
  }

  /** The refreshes waiting to go out, each once (by its JSON). */
  const waiting = new Map<string, Refresh>();
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  function flush() {
    flushTimer = null;
    const list = [...waiting.values()];
    waiting.clear();
    for (const r of list) {
      if ('key' in r) void queryCache.invalidateQueries({ key: r.key });
      else void queryCache.invalidateQueries({ predicate: (entry) => !r.allBut.includes(entry.key[0] as never) });
    }
  }

  function refresh(list: Refresh[]) {
    for (const r of list) waiting.set(JSON.stringify(r), r);
    if (waiting.size > 0 && flushTimer === null) flushTimer = setTimeout(flush, LIVE_REFRESH_MS);
  }

  function handle<K extends LiveEventName>(name: K) {
    return (data: LiveEventData<K>) => {
      if (name === 'hello') connected.value = true;
      refresh(refreshesFor(name, data));
      if (name === 'rooms') {
        const roomId = (data as LiveEventData<'rooms'>).roomId;
        if (roomId !== null) refresh([{ key: keys.chat(roomId) }]);
      }
      emit(name, data);
    };
  }

  const handlers: LiveHandlers = {
    hello: handle('hello'),
    game: handle('game'),
    orders: handle('orders'),
    rooms: handle('rooms'),
    reset: handle('reset'),
    login: handle('login'),
    chat: handle('chat'),
    read: handle('read'),
    typing: handle('typing'),
  };

  function open() {
    stream?.close();
    stream = openLive(handlers, { room: room.value, onStatus: (ok) => (up.value = ok) });
  }

  /** Closes the stream (tests; logging out where streams need a login). */
  function stop(): void {
    stream?.close();
    stream = null;
    if (flushTimer !== null) clearTimeout(flushTimer);
    flushTimer = null;
    waiting.clear();
    up.value = true;
  }

  /**
   * Starts the stream once we know who you are, and follows logins and logouts
   * after that. Each app's App.vue calls it once; later calls do nothing.
   * @param options - Whether to open while logged out, and what a change of user does.
   */
  async function start(options: LiveStartOptions = {}): Promise<void> {
    if (started || typeof EventSource === 'undefined') return;
    started = true;
    const { loggedOut = true, onUserChange = 'reopen' } = options;
    if (me.data.value === undefined) await me.refresh().catch(() => {});

    // Who the stream is for: a change of id or level needs a new one.
    const who = () => (me.data.value ? `${me.data.value.id}:${me.data.value.level}` : null);
    const follow = (now: string | null) => {
      if (now === null && !loggedOut) stop();
      else open();
    };
    follow(who());
    watch(who, (now, before) => {
      const otherPerson = before !== null && now !== null && now.split(':')[0] !== before.split(':')[0];
      if (otherPerson && onUserChange === 'reload') window.location.reload();
      else follow(now);
    });
  }

  /**
   * The chat room on screen, or none: the stream reconnects with it, resuming where it was.
   * @param next - The room's id, or null.
   */
  function setRoom(next: number | null): void {
    room.value = next;
    stream?.setRoom(next);
  }

  /**
   * The app is back on screen (a phone suspends a Home Screen app, and its stream
   * with it): a stream that isn't connected reconnects now, not at its next retry.
   * It resumes from its last event, so nothing in between is lost.
   */
  function wake(): void {
    if (stream && !up.value) open();
  }

  /** You're typing in the room on screen: call on each keystroke; sent at most every 2 s. */
  function typing(): void {
    void stream?.typing().catch(() => {});
  }

  return { room, connected, up, start, stop, wake, setRoom, typing, on };
});
