/** What Vuetify's <v-pull-to-refresh> passes to its @load handler. */
export interface PullToRefreshLoad {
  done: (status: 'ok' | 'error' | 'empty' | 'loading') => void
}

/**
 * Ends a pull the browser canceled. Vuetify's <v-pull-to-refresh> (4.4.2) hides the
 * overflow of everything scrollable under the finger once a touch moves down, and
 * gives it back on touchend; it never hears touchcancel (iOS sends that when it takes
 * a gesture over, e.g. a swipe at a sideways strip's end), so the page or strip stayed
 * locked until the next pull. Bind it as `@touchcancel="endCanceledPull"`.
 *
 * @param e - the touchcancel on the <v-pull-to-refresh> element
 */
export function endCanceledPull(e: TouchEvent): void {
  e.currentTarget?.dispatchEvent(new Event('touchend'))
}
