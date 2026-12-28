// A tap on a notification: the push worker (web/public/push/sw.js) leaves the path in
// Cache Storage (cassandra-push-open, /pending: { path, at }), brings the app forward and
// posts { type: 'cassy-push-open', path } to it, or opens the app when it isn't running.
// The app opens that place from whichever arrives: the message, or the note, read when
// the app starts and whenever it comes to the front (and again 1 and 3 seconds later).
// On an iPhone the message to an app that is waking up is lost, and the Home Screen app may open at its start page; the
// note covers both. The sender's paths for the app are /m/chat/<room>, with
// ?thread=<first message> for a thread reply (the router opens the thread), or /m/.
import type { Router } from 'vue-router'

/** The cache the push worker leaves a tapped notification's path in. */
export const PUSH_NOTE_CACHE = 'cassandra-push-open'
/** After the app starts or comes to the front, the note is looked for again this long after (milliseconds). */
export const PUSH_NOTE_RECHECK_MS = [1000, 3000]
/** A note older than this is stale (the tap was long ago) and is only deleted. */
export const PUSH_NOTE_MAX_AGE_MS = 5 * 60 * 1000

/**
 * The app's own address for a notification's path, or null when the path isn't the
 * app's (only /m/… paths are; the worker has already made it a safe path).
 *
 * @param path - the path the notification carried, e.g. /m/chat/5?thread=40
 * @param base - where the app lives (Vite's BASE_URL, /m/)
 * @returns the router's address, e.g. /chat/5?thread=40, or null
 */
export function appRoute(path: unknown, base: string = import.meta.env.BASE_URL): string | null {
  if (typeof path !== 'string' || !path.startsWith(base)) return null
  return `/${path.slice(base.length)}`
}

/**
 * Takes the path a tapped notification left (reads and deletes the note), or null
 * when there is none, it's stale, or Cache Storage isn't there.
 *
 * @param now - the current time in milliseconds (tests)
 * @returns the notification's path, e.g. /m/chat/5, or null
 */
export async function takePushNote(now: number = Date.now()): Promise<string | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(PUSH_NOTE_CACHE)
    const answer = await cache.match('/pending')
    if (!answer) return null
    await cache.delete('/pending')
    const note = (await answer.json()) as { path?: unknown; at?: unknown }
    if (typeof note.path !== 'string' || typeof note.at !== 'number' || now - note.at > PUSH_NOTE_MAX_AGE_MS) return null
    return note.path
  } catch {
    return null
  }
}

/**
 * Opens the place a tapped notification names: from the push worker's message, and
 * from its note when the app starts or comes to the front.
 *
 * @param router - the app's router
 * @returns a function that stops listening (tests)
 */
export function listenForPushOpen(router: Router): () => void {
  if (!('serviceWorker' in navigator)) return () => {}
  const timers: ReturnType<typeof setTimeout>[] = []
  const open = (path: unknown) => {
    const to = appRoute(path)
    if (to && to !== router.currentRoute.value.fullPath) void router.push(to)
  }
  const fromNote = () => void takePushNote().then((path) => path && open(path))
  // On an iPhone a tap brings the app to the front before the worker hears of the
  // click and leaves its note, so look again a moment later.
  const fromNoteSoon = () => {
    fromNote()
    for (const ms of PUSH_NOTE_RECHECK_MS) timers.push(setTimeout(fromNote, ms))
  }
  const onMessage = (event: MessageEvent) => {
    const data = event.data as { type?: unknown; path?: unknown } | null
    if (data?.type !== 'cassy-push-open') return
    open(data.path)
    void takePushNote() // the message got here: the note has done its job
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') fromNoteSoon()
  }
  const worker = navigator.serviceWorker
  worker.addEventListener('message', onMessage)
  // Messages wait until the page says it's listening (an onmessage handler would say so itself).
  worker.startMessages()
  document.addEventListener('visibilitychange', onVisible)
  fromNoteSoon()
  return () => {
    worker.removeEventListener('message', onMessage)
    document.removeEventListener('visibilitychange', onVisible)
    timers.forEach(clearTimeout)
  }
}
