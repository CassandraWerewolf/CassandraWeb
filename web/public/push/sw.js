// Cassandra's push worker (step 7.5 part C): shows a Web Push notification and opens
// the place it names when clicked. Registered by the site at /push/sw.js with scope
// /push/, an address no page uses, so it never handles page loads. It has no install or
// activate steps of its own, so the mobile app's worker can import this same file
// (importScripts('/push/sw.js')) without changing how that app updates.
//
// A notification's contents (cassy-shared/api PushPayload): { title, body, path, tag }.
// They name only the game. A click opens only a path on this site.

/**
 * A path on this site that is safe to open, else the front page.
 * @param {unknown} path - the path the notification carried
 * @returns {string}
 */
function cassyPushPath(path) {
  if (typeof path !== 'string' || path.length > 500 || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return '/'
  return path
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const title = typeof data.title === 'string' ? data.title : 'Cassandra'
  const body = typeof data.body === 'string' ? data.body : 'Something new on Cassandra.'
  const options = {
    body,
    icon: '/m/icon-192.png',
    data: { path: cassyPushPath(data.path) },
  }
  // A newer notification with the same tag (the same room or game) replaces the older one.
  if (typeof data.tag === 'string' && data.tag) options.tag = data.tag
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = cassyPushPath(event.notification.data && event.notification.data.path)
  const url = new URL(path, self.location.origin).href
  const inApp = path.startsWith('/m/')
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // An open tab of the same app (the site, or the mobile app under /m/): bring it
      // forward and ask it to open the place (this worker controls no page, so it can't
      // move the tab itself).
      const open = windows.find((w) => {
        const p = new URL(w.url).pathname
        return new URL(w.url).origin === self.location.origin && p.startsWith('/m/') === inApp
      })
      if (open) {
        open.postMessage({ type: 'cassy-push-open', path })
        return open.focus()
      }
      return self.clients.openWindow(url)
    }),
  )
})
