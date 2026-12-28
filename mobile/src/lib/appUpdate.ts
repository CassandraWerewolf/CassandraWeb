// A new version of the app, after a deploy: its service worker takes over at
// once (vite.config.ts: skipWaiting, clientsClaim), and the app reloads itself to
// run the new code, but never in the middle of something:
//   - not while you're typing (a text box has the focus) or a sheet, dialog or
//     the Settings drawer is open: then it waits until you next come back to the
//     app, and tries again;
//   - never on the first install (no worker was in charge before: nothing is old).
// Before it reloads it says so ("Updating Cassandra…") for 2 seconds, so the reload
// doesn't look like a fault (Todd, 2026-12-26).
// Chat drafts are kept per room in sessionStorage, so a reload loses nothing.
// Old copies from before the rebuild are reloaded by the worker itself
// (public/sw-takeover.js): their code doesn't know this rule.

/** What the rule needs from the page (the real page, or a test's stand-in). */
export interface UpdatePage {
  /** Reloads the page. */
  reload(): void
  /** Something is being typed, or an overlay is open. */
  busy(): boolean
}

/**
 * Whether the app is in the middle of something a reload would interrupt: a
 * focused text box (or any editable element), or an open overlay (Vuetify marks
 * sheets, dialogs, menus and the drawer's scrim with `v-overlay--active`).
 *
 * @param doc - The page's document.
 * @returns True when a reload should wait.
 */
export function pageBusy(doc: Document = document): boolean {
  const el = doc.activeElement as HTMLElement | null
  const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
  return typing || doc.querySelector('.v-overlay--active') !== null
}

/**
 * The update rule (see above) as a small state machine.
 *
 * @param page - How to reload, and whether the page is busy.
 * @param hadController - A worker was in charge when the page loaded (false on the first install).
 * @returns `taken` for the worker's controllerchange, `back` for each return to the app, and `pending`.
 */
export function updateReloader(page: UpdatePage, hadController: boolean) {
  let pending = false

  /** Reloads now if nothing would be interrupted; else keeps waiting. */
  function tryNow() {
    if (pending && !page.busy()) {
      pending = false
      page.reload()
    }
  }

  return {
    /** A new worker took charge of the page (navigator.serviceWorker's controllerchange). */
    taken(): void {
      if (!hadController) return // the first install: this page's code is the newest
      pending = true
      tryNow()
    },
    /** The app came back to the screen: a waiting update goes ahead if nothing is in the way. */
    back(): void {
      tryNow()
    },
    /** An update is waiting for a quiet moment. */
    get pending(): boolean {
      return pending
    },
  }
}

/** How long "Updating Cassandra…" shows before the reload (milliseconds). */
export const UPDATE_NOTICE_MS = 2000

/**
 * Shows the update notice, then reloads once it has been seen.
 *
 * @param show - Shows "Updating Cassandra…".
 * @param reload - Reloads the page.
 * @param ms - How long the notice shows first.
 */
export function announceThenReload(show: () => void, reload: () => void, ms: number = UPDATE_NOTICE_MS): void {
  show()
  setTimeout(reload, ms)
}
