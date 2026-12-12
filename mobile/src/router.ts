import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** Hide the bottom tab bar (the chat room's composer takes its place). */
    hideNav?: boolean
    /** The screen sets its own scroll position. */
    ownScroll?: boolean
  }
}

// Remember each tab's scroll position, like a feed app.
const scrollByPath = new Map<string, number>()

const router = createRouter({
  // Hash URLs (/m/#/chat) need no Apache rewrite rules when deployed.
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'games', component: HomeView },
    { path: '/chat', name: 'chat', component: () => import('./views/ChatListView.vue') },
    {
      path: '/chat/:roomId(\\d+)',
      name: 'room',
      component: () => import('./views/ChatRoomView.vue'),
      // The composer replaces the tab bar; the room sets its own scroll position.
      meta: { hideNav: true, ownScroll: true },
    },
    { path: '/signups', name: 'signups', component: () => import('./views/SignupsView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(to, _from, saved) {
    if (to.meta.ownScroll) return false
    return saved ?? { top: scrollByPath.get(to.path) ?? 0 }
  },
})

router.beforeEach((_to, from) => {
  if (!from.meta.ownScroll) scrollByPath.set(from.path, window.scrollY)
})

export default router
