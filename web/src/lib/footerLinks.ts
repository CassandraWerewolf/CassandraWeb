// The footer's links, in sections. The first section is always shown; players can
// hide the others under "Customize" on the front page.
// Dropped from the old footer: the RSA and Shamir apps (unused) and Bookmarklets (broken).

export type FooterSectionId = 'cassandra' | 'stats' | 'more'

export interface FooterLink {
  title: string
  href: string
  /** Text after the link. */
  after?: string
  /** Only for level 1-2 admins. */
  adminOnly?: boolean
  /** Only for logged-in players. */
  loggedInOnly?: boolean
  /** A second link after it, in brackets: "(By Player)". */
  also?: { title: string; href: string }
  /** Shown as this image (alt = title), not as text. */
  image?: string
}

export interface FooterSection {
  id: FooterSectionId
  title: string
  /** Players may hide it; false for the essentials. */
  optional: boolean
  links: FooterLink[]
}

export const FOOTER_SECTIONS: FooterSection[] = [
  {
    id: 'cassandra',
    title: 'Cassandra',
    optional: false,
    links: [
      { title: 'Get a Password', href: '/signup.php' },
      { title: 'Change Password', href: '/password.php' },
      { title: 'Our Pledge', href: '/secrecy_pledge.html', after: ' - Please Read' },
      { title: 'Admin Pages', href: '/admin/', adminOnly: true },
      {
        title: 'Discord chat',
        href: 'https://discord.gg/ftUvN3k',
        image: 'https://img.shields.io/discord/143256979564003328.svg?colorA=8888FF&colorB=d1d1d1',
        loggedInOnly: true,
      },
    ],
  },
  {
    id: 'stats',
    title: 'Stats',
    optional: true,
    links: [
      { title: 'Fun Statistics', href: '/stats/' },
      { title: 'Player and moderator Ranks', href: '/ranks.php' },
      { title: 'Active players and moderators', href: '/show_active.php' },
      { title: 'Wolf of the Week List', href: '/wotw.php' },
      { title: 'Wolfy Awards', href: '/wolfy_awards.php' },
      { title: 'Games with missing data', href: '/show_games.php?type=missing_info' },
    ],
  },
  {
    id: 'more',
    title: 'More',
    optional: true,
    links: [
      { title: 'Create your own Automod Template', href: '/automod/' },
      { title: 'Player Picture Thread', href: 'https://boardgamegeek.com/thread/225928', also: { title: 'By Player', href: '/game/225928' } },
      { title: 'Player Timezone Chart', href: '/timezones.php' },
      { title: 'Find WW players Elsewhere', href: '/social/' },
      { title: 'Change Log', href: '/change_log.html' },
    ],
  },
]
