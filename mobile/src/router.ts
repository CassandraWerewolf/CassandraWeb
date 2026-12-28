import { createRouter, createWebHistory } from 'vue-router'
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
  // Plain addresses under /m/ (/m/chat/5): the server answers any of them with the
  // app's page. Old /m/#/… bookmarks open the Games tab.
  history: createWebHistory(import.meta.env.BASE_URL),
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
    {
      path: '/chat/:roomId(\\d+)/thread/:rootId(\\d+)',
      name: 'thread',
      // The room's own screen, showing one thread (its first message, then the replies).
      component: () => import('./views/ChatRoomView.vue'),
      meta: { hideNav: true, ownScroll: true },
    },
    { path: '/signups', name: 'signups', component: InApp, meta: { tab: true } },
    // The full site (the pill's 🌐): the main site in a frame, views/SiteView.vue.
    // Open to the logged out too, as the site is (the login screen links here).
    { path: '/site', name: 'site', component: InApp, meta: { tab: true, public: true } },
    {
      path: '/settings/notifications',
      name: 'notifications',
      component: () => import('./views/NotificationsView.vue'),
      meta: { hideNav: true },
    },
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

  // A notification about a thread reply links to /m/chat/<room>?thread=<first message>.
  // Here rather than in the room's route, so it works from that same room too.
  const thread = to.query.thread
  if (to.name === 'room' && typeof thread === 'string' && /^\d+$/.test(thread)) {
    return { name: 'thread', params: { roomId: to.params.roomId, rootId: thread } }
  }
})

/** The app's router: plain addresses under /m/, the login guard, and each tab's scroll memory. */
export default router
