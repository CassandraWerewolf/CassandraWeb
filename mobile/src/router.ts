import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import { useSessionStore } from './stores/session'

declare module 'vue-router' {
  interface RouteMeta {
    /** Hide the bottom tab bar (the chat room's composer takes its place). */
    hideNav?: boolean
    /** The screen sets its own scroll position. */
    ownScroll?: boolean
    /** Shown without logging in. */
    public?: boolean
  }
}

// Remember each tab's scroll position, like a feed app.
const scrollByPath = new Map<string, number>()

const router = createRouter({
  // Hash URLs (/m/#/chat) need no Apache rewrite rules when deployed.
  history: createWebHashHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('./views/LoginView.vue'),
      meta: { hideNav: true, public: true },
    },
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

router.beforeEach(async (to, from) => {
  if (!from.meta.ownScroll) scrollByPath.set(from.path, window.scrollY)

  // Logged out: go to the login screen, remembering where you were headed.
  const session = useSessionStore()
  await session.ensure()
  if (session.status !== 'in' && !to.meta.public) {
    return { name: 'login', query: to.fullPath === '/' ? {} : { next: to.fullPath } }
  }
  if (session.status === 'in' && to.name === 'login') return { path: '/' }
})

export default router
