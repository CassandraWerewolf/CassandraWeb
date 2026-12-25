// First: zod's settings, before any shape is used (plugins/zod.ts).
import './plugins/zod'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { PiniaColada } from '@pinia/colada'
import App from './App.vue'
import { createSiteRouter } from './router'
import vuetify from './plugins/vuetify'

// Pinia first: the router's page check uses the user store, which uses Pinia Colada.
createApp(App).use(createPinia()).use(PiniaColada).use(createSiteRouter()).use(vuetify).mount('#app')
