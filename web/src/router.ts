import { createRouter, createWebHistory, type RouteRecordRaw, type RouterHistory } from 'vue-router'
import { useUserStore } from '@/stores/user'
import FrontPage from '@/views/FrontPage.vue'
import GamePage from '@/views/GamePage.vue'
import PlayerGamesModded from '@/views/PlayerGamesModded.vue'
import PlayerGamesPlayed from '@/views/PlayerGamesPlayed.vue'
import PlayerPage from '@/views/PlayerPage.vue'
import PostsPage from '@/views/PostsPage.vue'
import TallyPage from '@/views/TallyPage.vue'
import VotesPage from '@/views/VotesPage.vue'
import ActivePage from '@/views/ActivePage.vue'
import GameListPage from '@/views/GameListPage.vue'
import MyGamesPage from '@/views/MyGamesPage.vue'
import PledgePage from '@/views/PledgePage.vue'
import RanksPage from '@/views/RanksPage.vue'
import StatsPage from '@/views/StatsPage.vue'
import TimezonesPage from '@/views/TimezonesPage.vue'
import WolfysPage from '@/views/WolfysPage.vue'
import WotwPage from '@/views/WotwPage.vue'

// Real paths (/game/123, /player/name), like the old site: nginx sends every page path
// to index.html. So far: the front page, a game's page, tally and vote log, and a
// player's stats, games played and games modded; and the lists of step 7.1.
//
// A page that needs a login says so in its meta (auth/access.ts): { login: true } or
// { maxLevel: 2 }. Nothing else: the gate in App.vue (components/PageGate.vue) shows
// "Login Required" or "Access Denied" in its place, at the same address, so after a
// login you are on exactly the page you asked for.
/** Every page of the site, with what each one needs (`meta`). */
export const routes: RouteRecordRaw[] = [
  { path: '/', component: FrontPage },
  { path: '/game/:thread(\\d+)', component: GamePage, meta: { login: true } },
  // Starting a game (step 7.4): a new game in Sign-up. Any logged-in player, as the old page.
  { path: '/games/new', component: () => import('@/views/GameCreatePage.vue'), meta: { login: true } },
  { path: '/game/:thread(\\d+)/tally', component: TallyPage, meta: { login: true } },
  // The old inverted tally's address is now the tally, by voter.
  { path: '/game/:thread(\\d+)/tally_inverted', redirect: (to) => ({ path: `/game/${to.params.thread}/tally`, query: { ...to.query, by: 'voter' } }) },
  { path: '/game/:thread(\\d+)/votes', component: VotesPage, meta: { login: true } },
  // VoteViewer (Todd's vote replay tool, once at /voteviewer/?g=): loaded only when opened.
  { path: '/game/:thread(\\d+)/voteviewer', component: () => import('@/views/VoteViewerPage.vue'), meta: { login: true } },
  // The game chat (step 7.5): the room by its id (none: your first room with something
  // new), and the moderators' chat room setup (a number never matches "setup").
  { path: '/game/:thread(\\d+)/chat/setup', component: () => import('@/views/ChatSetupPage.vue'), meta: { login: true } },
  { path: '/game/:thread(\\d+)/chat/:room(\\d+)?', component: () => import('@/views/ChatPage.vue'), meta: { login: true } },
  // The physics setup (step 7.6): the game's editors; the moderators change it.
  { path: '/game/:thread(\\d+)/physics', component: () => import('@/views/PhysicsPage.vue'), meta: { login: true } },
  // A game's posts: one player's (their name), all, or players (without the system accounts' posts). The
  // game's named pages (tally, votes, chat, physics, VoteViewer) are fixed
  // paths, which Vue Router always prefers to this one.
  { path: '/game/:thread(\\d+)/:who', component: PostsPage, meta: { login: true } },
  // The player pages (step 7.3): stats, games played and moderated, who a player has
  // played with (and the games two players shared), the profile and its editors, and
  // changing your password. All need a login, as the old pages did.
  { path: '/player/:name', component: PlayerPage, meta: { login: true } },
  { path: '/player/:name/games-played', component: PlayerGamesPlayed, meta: { login: true } },
  { path: '/player/:name/games-modded', component: PlayerGamesModded, meta: { login: true } },
  { path: '/player/:name/with', component: () => import('@/views/PlayedWithPage.vue'), meta: { login: true } },
  { path: '/player/:name/with/:other', component: () => import('@/views/PlayedWithPage.vue'), meta: { login: true } },
  { path: '/profile/:name', component: () => import('@/views/ProfilePage.vue'), meta: { login: true } },
  { path: '/password', component: () => import('@/views/PasswordPage.vue'), meta: { login: true } },
  // Web Push on this browser and your other devices (step 7.5 part C).
  { path: '/notifications', component: () => import('@/views/NotificationsPage.vue'), meta: { login: true } },
  // Asking for a password by GeekMail, new or forgotten: public, as the old signup.php.
  { path: '/password/request', component: () => import('@/views/PasswordRequestPage.vue') },
  // The old addresses used underscores.
  { path: '/player/:name/games_played', redirect: (to) => ({ path: `/player/${encodeURIComponent(String(to.params.name))}/games-played`, query: to.query }) },
  { path: '/player/:name/games_modded', redirect: (to) => ({ path: `/player/${encodeURIComponent(String(to.params.name))}/games-modded`, query: to.query }) },
  // Step 7.1, the lists (mockups on sample data until each moves to real data).
  { path: '/games', component: GameListPage, meta: { login: true } },
  { path: '/active', component: ActivePage },
  { path: '/me/games', component: MyGamesPage, meta: { login: true } },
  { path: '/ranks', component: RanksPage },
  { path: '/wolfys', component: WolfysPage, meta: { login: true } },
  { path: '/wotw', component: WotwPage, meta: { login: true } },
  { path: '/stats', component: StatsPage, meta: { login: true } },
  { path: '/timezones', component: TimezonesPage, meta: { login: true } },
  { path: '/pledge', component: PledgePage },
  // The moderators' guide (step 7.4; the old editgame_userguide.html). Public, as before.
  { path: '/help/moderators', component: () => import('@/views/ModeratorGuidePage.vue') },
  // Help (/help) and the guides in docs/guides/, made into pages when the site is built. Public.
  { path: '/help/:guide(customize|notifications|automod|physics)?', component: () => import('@/views/GuidePage.vue'), props: true },
  // The admin pages (step 7.7): the menu for levels 1-2, its own pages for level 1.
  { path: '/admin', component: () => import('@/views/admin/AdminPage.vue'), meta: { maxLevel: 2 } },
  { path: '/admin/games', component: () => import('@/views/admin/AdminGamesPage.vue'), meta: { maxLevel: 1 } },
  { path: '/admin/users', component: () => import('@/views/admin/AdminUsersPage.vue'), meta: { maxLevel: 1 } },
  { path: '/admin/nicknames', component: () => import('@/views/admin/AdminNicknamesPage.vue'), meta: { maxLevel: 1 } },
  // Automod (step 10): templates, one template, starting a game; the admins' games page.
  { path: '/automod', component: () => import('@/views/automod/AutomodListPage.vue'), meta: { login: true } },
  { path: '/automod/template/:id(\\d+)', component: () => import('@/views/automod/AutomodTemplatePage.vue'), meta: { login: true } },
  { path: '/automod/new', component: () => import('@/views/automod/AutomodStartPage.vue'), meta: { login: true } },
  { path: '/admin/automod', component: () => import('@/views/admin/AdminAutomodPage.vue'), meta: { maxLevel: 1 } },
]

/** The site's router; tests pass a memory history and their own routes. */
export function createSiteRouter(history: RouterHistory = createWebHistory(), siteRoutes: RouteRecordRaw[] = routes) {
  const router = createRouter({ history, routes: siteRoutes, scrollBehavior: () => ({ top: 0 }) })
  // The page check: before any page, know who you are (only the first page waits).
  router.beforeEach(async () => {
    await useUserStore().ready()
  })
  return router
}
