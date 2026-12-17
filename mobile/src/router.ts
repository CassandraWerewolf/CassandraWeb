import { createRouter, createWebHashHistory } from 'vue-router'
import { defineComponent } from 'vue'
import { useSessionStore } from './stores/session'

declare module 'vue-router' {
  interface RouteMeta {
    /** Hide the bottom tab bar (the chat room's composer takes its place). */
    hideNav?: boolean
    /** The screen sets its own scroll position. */
    ownScroll?: boolean
    /** Shown without logging in. */
    public?: boolean
    /** One of the tabs: App.vue shows its view (kept mounted), not the router view. */
    tab?: boolean
  }
}

/** Each tab's scroll position, like a feed app. The tab swipe reads it too. */
export const scrollByPath = new Map<string, number>()

// The tabs' views stay mounted in App.vue, so a swipe can show the next tab beside
// this one. Their routes are here for the URL, the guards and the scroll memory.
const InApp = defineComponent({ name: 'InApp', render: () => null })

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
    { path: '/', name: 'games', component: InApp, meta: { tab: true } },
    { path: '/chat', name: 'chat', component: InApp, meta: { tab: true } },
    {
      path: '/chat/:roomId(\\d+)',
      name: 'room',
      component: () => import('./views/ChatRoomView.vue'),
      // The composer replaces the tab bar; the room sets its own scroll position.
      meta: { hideNav: true, ownScroll: true },
    },
    { path: '/signups', name: 'signups', component: InApp, meta: { tab: true } },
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
