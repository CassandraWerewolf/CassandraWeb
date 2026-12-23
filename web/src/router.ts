import { createRouter, createWebHistory } from 'vue-router'
import FrontPage from '@/views/FrontPage.vue'
import GamePage from '@/views/GamePage.vue'
import TallyPage from '@/views/TallyPage.vue'
import VotesPage from '@/views/VotesPage.vue'

// Real paths (/game/123, /player/name), like the old site: nginx sends every page path
// to index.html. So far: the front page and a game's page, tally and vote log.
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: FrontPage },
    { path: '/game/:thread(\\d+)', component: GamePage },
    { path: '/game/:thread(\\d+)/tally', component: TallyPage },
    // The old inverted tally's address is now the tally, by voter.
    { path: '/game/:thread(\\d+)/tally_inverted', redirect: (to) => ({ path: `/game/${to.params.thread}/tally`, query: { ...to.query, by: 'voter' } }) },
    { path: '/game/:thread(\\d+)/votes', component: VotesPage },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

export default router
