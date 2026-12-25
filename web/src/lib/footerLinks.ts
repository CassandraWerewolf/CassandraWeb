// The footer's links, in sections. The first section is always shown; players can
// hide the others under "Customize" on the front page.
// Dropped from the old footer: the RSA and Shamir apps (unused) and Bookmarklets (broken).

/** The footer's sections, by id (saved in a player's footer choices). */
export type FooterSectionId = 'cassandra' | 'stats' | 'more'

/** One link in the footer. */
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
  /** Shown as a badge drawn by the site, not as text (the Discord count). */
  badge?: 'discord'
}

/** One section of the footer: a heading and its links. */
export interface FooterSection {
  id: FooterSectionId
  title: string
  /** Players may hide it; false for the essentials. */
  optional: boolean
  links: FooterLink[]
}

/** Every footer section, in the order shown. */
export const FOOTER_SECTIONS: FooterSection[] = [
  {
    id: 'cassandra',
    title: 'Cassandra',
    optional: false,
    links: [
      { title: 'Get a Password', href: '/signup.php' },
      { title: 'Change Password', href: '/password' },
      { title: 'Our Pledge', href: '/pledge', after: ' - Please Read' },
      { title: 'Admin Pages', href: '/admin/', adminOnly: true },
      {
        title: 'Discord chat',
        href: 'https://discord.gg/ftUvN3k',
        badge: 'discord',
        loggedInOnly: true,
      },
    ],
  },
  {
    id: 'stats',
    title: 'Stats',
    optional: true,
    links: [
      { title: 'Fun Statistics', href: '/stats' },
      { title: 'Player and moderator Ranks', href: '/ranks' },
      { title: 'Active players and moderators', href: '/active' },
      { title: 'Wolf of the Week List', href: '/wotw' },
      { title: 'Wolfy Awards', href: '/wolfys' },
      { title: 'Games with missing data', href: '/games?type=missing_info' },
    ],
  },
  {
    id: 'more',
    title: 'More',
    optional: true,
    links: [
      { title: 'Create your own Automod Template', href: '/automod/' },
      { title: 'Player Picture Thread', href: 'https://boardgamegeek.com/thread/225928', also: { title: 'By Player', href: '/game/225928' } },
      { title: 'Player Timezone Chart', href: '/timezones' },
      { title: 'Find WW players Elsewhere', href: '/social/' },
      // The site's history and its issue list live on GitHub (Todd, 2026-12-25; the old change log page is gone).
      { title: 'Site History on GitHub', href: 'https://github.com/CassandraWerewolf/CassandraWeb/commits/main' },
      { title: 'Report an Issue on GitHub', href: 'https://github.com/CassandraWerewolf/CassandraWeb/issues' },
    ],
  },
]
