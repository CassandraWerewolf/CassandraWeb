// A tap on a notification while the app is open: the push worker (web/public/push/sw.js)
// brings the app forward and posts { type: 'cassy-push-open', path } to it, and the app
// opens that place. The sender's paths for the app are /m/chat/<room>, with
// ?thread=<first message> for a thread reply (the router opens the thread), or /m/.
import type { Router } from 'vue-router'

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
 * Opens the place a tapped notification names, from the push worker's message.
 *
 * @param router - the app's router
 */
export function listenForPushOpen(router: Router): void {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { type?: unknown; path?: unknown } | null
    if (data?.type !== 'cassy-push-open') return
    const to = appRoute(data.path)
    if (to && to !== router.currentRoute.value.fullPath) void router.push(to)
  })
  // Messages wait until the page says it's listening (an onmessage handler would say so itself).
  navigator.serviceWorker.startMessages()
}
