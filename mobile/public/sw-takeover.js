// Loaded by the app's service worker (vite.config.ts: workbox importScripts) before
// its own code. The copies of the app installed before the rebuild kept their
// page in the worker's cache (/m/index.html) and asked before updating ("Reload"),
// so after go-live they would keep running old code against addresses that are
// gone. The first new worker on such a phone takes over and reloads the app's
// open windows once, so the player sees the new app without doing anything.
// Later updates never reload here: the app does that itself when nothing is being
// typed (src/lib/appUpdate.ts).
/* global self, caches, clients */
;(() => {
  const FLAG = 'cassandra-takeover'

  /** Whether a cache holds an old copy's page (only old copies precached index.html). */
  async function hasOldCopy() {
    for (const name of await caches.keys()) {
      if (name === FLAG) continue
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        if (new URL(request.url).pathname.endsWith('/m/index.html')) return true
      }
    }
    return false
  }

  // Installing: note an old copy now, before the new worker's clean-up removes its files.
  self.addEventListener('install', (event) => {
    event.waitUntil(
      hasOldCopy().then(async (old) => {
        if (old) await (await caches.open(FLAG)).put('/takeover', new Response('1'))
      }),
    )
  })

  // Activating: if this phone had an old copy, take its windows, then load each
  // again. The loads are left out of waitUntil: the worker answers no page loads
  // until it's active, which is when the waitUntil work is done.
  self.addEventListener('activate', (event) => {
    const windows = (async () => {
      if (!(await caches.has(FLAG))) return []
      await caches.delete(FLAG)
      await self.clients.claim()
      return clients.matchAll({ type: 'window', includeUncontrolled: true })
    })()
    event.waitUntil(windows)
    windows.then((list) => list.forEach((w) => w.navigate(w.url).catch(() => null)))
  })
})()
