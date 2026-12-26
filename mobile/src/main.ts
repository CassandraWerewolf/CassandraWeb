import { PiniaColada } from '@pinia/colada'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import vuetify from './plugins/vuetify'
import { listenForPushOpen } from './lib/pushOpen'

/** Starts the app; in mock mode (npm run dev) the fake server answers the API in the browser first. */
async function start(): Promise<void> {
  // The mode is fixed at build time, so a build never contains the mock.
  if (import.meta.env.MODE === 'mock') (await import('./mock/server')).installMockApi()
  createApp(App).use(createPinia()).use(PiniaColada).use(router).use(vuetify).mount('#app')
  listenForPushOpen(router)
}

void start()
