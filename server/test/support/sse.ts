// Reads a Server-Sent Events stream (GET /api/live) in tests, as a browser's
// EventSource would: event name, id and JSON data.
/** One event from the stream. */
export interface SseEvent {
  /** The event's name (frames without one are skipped). */
  event: string;
  /** The event's id, if it had one. */
  id: string | undefined;
  /** The event's data, parsed as JSON. */
  data: unknown;
}

/** An open stream in a test: the response's status and headers, and the events so far. */
export interface SseStream {
  status: number;
  headers: Headers;
  /** Every event received so far, in order. */
  events: SseEvent[];
  /** The next event (after those already taken) that matches, within `ms`. */
  next(match?: (e: SseEvent) => boolean, ms?: number): Promise<SseEvent>;
  /** Waits `ms` and returns the events that arrived and match. */
  during(ms: number, match?: (e: SseEvent) => boolean): Promise<SseEvent[]>;
  /** Stops reading and closes the connection. */
  close(): void;
}

/**
 * Opens an SSE stream and keeps reading events in the background.
 *
 * @param url - The stream's full address.
 * @param headers - Request headers, such as the login cookie.
 * @returns The open stream; call `close()` when done.
 */
export async function openStream(url: string, headers: Record<string, string> = {}): Promise<SseStream> {
  const abort = new AbortController();
  const res = await fetch(url, { headers, signal: abort.signal });
  const events: SseEvent[] = [];
  let taken = 0;
  const waiters: (() => void)[] = [];
  if (res.body && res.status === 200) {
    void (async () => {
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += value;
          let end: number;
          while ((end = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const fields = new Map<string, string>();
            for (const line of block.split('\n')) {
              const at = line.indexOf(': ');
              if (at > 0) fields.set(line.slice(0, at), line.slice(at + 2));
            }
            if (!fields.has('event')) continue; // retry: and comments
            const data = fields.get('data');
            events.push({ event: fields.get('event')!, id: fields.get('id'), data: data === undefined ? undefined : JSON.parse(data) });
            waiters.splice(0).forEach((w) => w());
          }
        }
      } catch {
        // closed
      }
      waiters.splice(0).forEach((w) => w());
    })();
  }
  return {
    status: res.status,
    headers: res.headers,
    events,
    async next(match = () => true, ms = 3000) {
      const deadline = Date.now() + ms;
      for (;;) {
        while (taken < events.length) {
          const e = events[taken++]!;
          if (match(e)) return e;
        }
        const left = deadline - Date.now();
        if (left <= 0) throw new Error(`no matching event within ${ms} ms; got ${events.map((e) => e.event).join(', ')}`);
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, left);
          waiters.push(() => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
    },
    async during(ms, match = () => true) {
      const from = events.length;
      await new Promise((r) => setTimeout(r, ms));
      return events.slice(from).filter(match);
    },
    close: () => abort.abort(),
  };
}
