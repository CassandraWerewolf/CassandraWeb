// First: zod's settings, before any shape is used (plugins/zod.ts).
import './plugins/zod'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { PiniaColada } from '@pinia/colada'
import App from './App.vue'
import { createSiteRouter } from './router'
import vuetify from './plugins/vuetify'
import { watchAppFrameLinks } from './lib/appFrame'
import { listenForPushClicks } from './lib/push'

// Inside the mobile app's frame, links to other sites and into the app leave the frame.
watchAppFrameLinks()

// Pinia first: the router's page check uses the user store, which uses Pinia Colada.
const router = createSiteRouter()
createApp(App).use(createPinia()).use(PiniaColada).use(router).use(vuetify).mount('#app')

// A clicked notification opens its room or game in an open tab (lib/push.ts).
listenForPushClicks((path) => router.push(path))
