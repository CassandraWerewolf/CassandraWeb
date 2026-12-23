import { createRouter, createWebHistory } from 'vue-router'
import FrontPage from '@/views/FrontPage.vue'

// Real paths (/game/123, /player/name), like the old site: nginx sends every page path
// to index.html. Only the front page exists so far.
const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: '/', component: FrontPage }],
})

export default router
