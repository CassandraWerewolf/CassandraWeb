/** What Vuetify's <v-pull-to-refresh> passes to its @load handler. */
export interface PullToRefreshLoad {
  done: (status: 'ok' | 'error' | 'empty' | 'loading') => void
}
