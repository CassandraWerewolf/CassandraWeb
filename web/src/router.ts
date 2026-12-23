import { createRouter, createWebHistory } from 'vue-router'
import FrontPage from '@/views/FrontPage.vue'
import GamePage from '@/views/GamePage.vue'
import PlayerGamesModded from '@/views/PlayerGamesModded.vue'
import PlayerGamesPlayed from '@/views/PlayerGamesPlayed.vue'
import PlayerPage from '@/views/PlayerPage.vue'
import TallyPage from '@/views/TallyPage.vue'
import VotesPage from '@/views/VotesPage.vue'

// Real paths (/game/123, /player/name), like the old site: nginx sends every page path
// to index.html. So far: the front page, a game's page, tally and vote log, and a
// player's stats, games played and games modded.
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: FrontPage },
    { path: '/game/:thread(\\d+)', component: GamePage },
    { path: '/game/:thread(\\d+)/tally', component: TallyPage },
    // The old inverted tally's address is now the tally, by voter.
    { path: '/game/:thread(\\d+)/tally_inverted', redirect: (to) => ({ path: `/game/${to.params.thread}/tally`, query: { ...to.query, by: 'voter' } }) },
    { path: '/game/:thread(\\d+)/votes', component: VotesPage },
    { path: '/player/:name', component: PlayerPage },
    { path: '/player/:name/games-played', component: PlayerGamesPlayed },
    { path: '/player/:name/games-modded', component: PlayerGamesModded },
    // The old addresses used underscores.
    { path: '/player/:name/games_played', redirect: (to) => ({ path: `/player/${encodeURIComponent(String(to.params.name))}/games-played`, query: to.query }) },
    { path: '/player/:name/games_modded', redirect: (to) => ({ path: `/player/${encodeURIComponent(String(to.params.name))}/games-modded`, query: to.query }) },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

export default router
