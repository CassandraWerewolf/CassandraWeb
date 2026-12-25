/**
 * The main site shown inside the mobile app (Todd, 2026-12-25): the app's page for the
 * main site holds it in a same-origin frame, with the app bar above it, its swipe back
 * to Sign-ups and pull to refresh. Here the site learns that it is framed and keeps
 * links from going wrong inside the frame. The page policy allows framing by our own
 * pages only (`frame-ancestors 'self'`, server/src/web/page.ts).
 */

/**
 * Whether this page is inside the mobile app's frame: framed, by a page of ours (a
 * cross-origin parent can't be read, which counts as no) under /m/.
 *
 * @param win - the window to check (the page's own, by default)
 * @returns true inside the app's frame
 */
export function inAppFrame(win: Window = window): boolean {
  if (win.self === win.top || !win.top) return false
  try {
    return win.top.location.origin === win.location.origin && win.top.location.pathname.startsWith('/m/')
  } catch {
    return false
  }
}

/**
 * Where a click on a link should go when the site is in the app's frame:
 * - `new-tab`: another site (BGG refuses to load in a frame), unless the link already opens elsewhere;
 * - `top`: the app itself (/m/…), so the app never ends up inside its own frame;
 * - `frame`: anything else of ours stays in the frame, as usual.
 *
 * @param href - the link's resolved address
 * @param origin - our own origin
 * @param target - the link's target attribute, if any
 * @returns where the click goes
 * @example
 *   linkPlace('https://boardgamegeek.com/thread/1', 'https://cassandrawerewolf.com', '') // 'new-tab'
 *   linkPlace('https://cassandrawerewolf.com/m/signups', 'https://cassandrawerewolf.com', '') // 'top'
 */
export function linkPlace(href: string, origin: string, target: string | null): 'frame' | 'top' | 'new-tab' {
  let url: URL
  try {
    url = new URL(href, origin)
  } catch {
    return 'frame'
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'frame'
  if (url.origin !== origin) return target && target !== '_self' ? 'frame' : 'new-tab'
  return url.pathname === '/m' || url.pathname.startsWith('/m/') ? 'top' : 'frame'
}

/**
 * Inside the app's frame, sends clicks on links to another site to a new tab, and
 * clicks on links into the app to the top window (the app). Clicks with a modifier
 * key, other mouse buttons and links that already chose a target are left alone. Does
 * nothing outside the app's frame.
 *
 * @param win - the window to watch (the page's own, by default)
 * @returns whether the page is in the app's frame
 */
export function watchAppFrameLinks(win: Window = window): boolean {
  if (!inAppFrame(win)) return false
  win.document.addEventListener(
    'click',
    (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link) return
      const place = linkPlace(link.href, win.location.origin, link.getAttribute('target'))
      if (place === 'frame') return
      e.preventDefault()
      if (place === 'top') win.top!.location.assign(link.href)
      else win.open(link.href, '_blank', 'noopener')
    },
    true,
  )
  return true
}
