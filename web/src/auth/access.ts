// What a page needs, declared in its route (router.ts) and nowhere else:
//   meta: { login: true }    logged in (any level)
//   meta: { maxLevel: 2 }    levels 1..2: staff and admins (as checkLevel() in
//                            werewolf/php/accesscontrol.php); implies login
// Rules about a game (its moderators, its players) stay with the server, which
// answers 403; the page shows that message.

/** What a route needs before its page shows, from its `meta`. */
export interface PageNeeds {
  /** The visitor must be logged in. */
  login?: boolean
  /** The visitor's level must be this or lower (1 admins, 2 staff); implies login. */
  maxLevel?: 1 | 2 | 3
}

declare module 'vue-router' {
  interface RouteMeta extends PageNeeds {}
}

/** ok: show the page; login: "Login Required"; denied: "Access Denied". */
export type PageAccess = 'ok' | 'login' | 'denied'

/** May someone at `level` (0: logged out) see a page with these needs? */
export function pageAccess(needs: PageNeeds, level: number): PageAccess {
  if (!needs.login && needs.maxLevel === undefined) return 'ok'
  if (level < 1) return 'login'
  if (needs.maxLevel !== undefined && level > needs.maxLevel) return 'denied'
  return 'ok'
}
