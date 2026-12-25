/**
 * Step 7.3 mockups only: sample data in the API's exact shapes (made-up names), for the
 * played-with, profile and password pages until they move to real data. Deleted then.
 */
import type { PlayedGame, PlayedWith, Profile } from 'cassy-shared/api'

/** The player whose pages the mockups show. */
export const MOCK_NAME = 'Juniper'

/** GET /api/players/:id/played-with for Juniper: most games together first. */
export const MOCK_PLAYED_WITH: PlayedWith[] = [
  ['Thornfield', 41],
  ['Marisol', 37],
  ['Quillback', 33],
  ['Oakhaven', 29],
  ['Brindle', 26],
  ['Saffron Lee', 22],
  ['Wexley', 19],
  ['Corvid', 17],
  ['Halcyon', 15],
  ['Pemberton', 12],
  ['Rowanberry', 11],
  ['Fenwick', 9],
  ['Tamsin', 8],
  ['Ironbark', 6],
  ['Lark', 5],
  ['Mossgrove', 3],
  ['Nettle', 2],
  ['Ospry', 1],
].map(([name, games], i) => ({ id: 2000 + i, name: name as string, games: games as number }))

/** GET /api/players/:id/played-with?with= : the Finished games two players shared. */
export function mockPlayedTogether(other: string): PlayedGame[] {
  const count = MOCK_PLAYED_WITH.find((p) => p.name === other)?.games ?? 0
  const titles = [
    'Village of the Hollow Moon',
    'Wolves at the Lighthouse',
    'The Orchard Murders',
    'Snowbound Inn',
    'Midnight at the Museum of Clocks',
    'Harvest Festival',
    'The Ferry Crossing',
    'Fog over Brackwater',
  ]
  return Array.from({ length: count }, (_, i) => ({
    id: 3000 + i,
    number: 812 + i * 37,
    title: titles[i % titles.length]! + (i >= titles.length ? ` ${Math.floor(i / titles.length) + 1}` : ''),
    threadId: 2100000 + i * 4111,
  }))
}

/** The time zones, as GET /api/timezones lists them (a few of the 25). */
export const MOCK_ZONES = [
  { zone: 'W', gmt: -8, description: 'Pacific Time (US & Canada)' },
  { zone: 'V', gmt: -7, description: 'Mountain Time (US & Canada)' },
  { zone: 'U', gmt: -6, description: 'Central Time (US & Canada)' },
  { zone: 'T', gmt: -5, description: 'Eastern Time (US & Canada)' },
  { zone: 'Z', gmt: 0, description: 'London, Lisbon, Dublin' },
  { zone: 'A', gmt: 1, description: 'Berlin, Paris, Rome' },
  { zone: 'K', gmt: 10, description: 'Sydney, Melbourne' },
]

/** GET /api/players/:id/profile: a filled-in profile. `mine` is set by the mockup's view switch. */
export const MOCK_PROFILE: Profile = {
  id: 1999,
  name: MOCK_NAME,
  hasProfile: true,
  avatar: null,
  realName: 'June Abernathy',
  email: null,
  twitter: null,
  nameOrigin: 'The tree outside my first apartment. It smelled like gin every August.',
  age: 34,
  birthday: '1992-03-14',
  gender: 'F',
  location: 'Portland, Oregon',
  timeZone: MOCK_ZONES[0]!,
  mbti: 'INTP',
  freeHours: 'Evenings after 8 pm Pacific, and most of Sunday.',
  job: 'Librarian',
  family: 'A partner, two cats and far too many board games.',
  religion: null,
  maxMessages: 50,
  comments: 'I vote early and change my mind often. <b>Never</b> trust my day 1 reads.',
  chatColor: '#2e6b4f',
  wotw: [{ num: 412, startDate: '2024-05-06', threadId: 3283311 }],
  mine: false,
}

/** The same player before they ever filled in a profile. */
export const MOCK_EMPTY_PROFILE: Profile = {
  ...MOCK_PROFILE,
  hasProfile: false,
  realName: null,
  nameOrigin: null,
  age: null,
  birthday: null,
  gender: null,
  location: null,
  timeZone: null,
  mbti: null,
  freeHours: null,
  job: null,
  family: null,
  maxMessages: null,
  comments: null,
  chatColor: null,
  wotw: [],
}
