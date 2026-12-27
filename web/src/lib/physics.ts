// Words and lookups for the physics setup page (step 7.6; the 5.7 API shapes).
import type { ItemOutcome, MoveOutcome, PhysicsSetup } from 'cassy-shared/api'

/** The whole setup, as GET /api/games/:id/physics answers it. */
export type Setup = PhysicsSetup
/** One location of the setup. */
export type Location = Setup['locations'][number]
/** One exit of the setup. */
export type Exit = Setup['exits'][number]
/** One item template of the setup. */
export type Template = Setup['templates'][number]
/** One item of the setup. */
export type Item = Setup['items'][number]
/** One seat of the setup. */
export type Seat = Setup['seats'][number]
/** How often a kind of order is processed. */
export type Frequency = Setup['schedule'][number]['frequency']

/** How often orders are processed, in words (server/src/physics/schedule.ts). */
export const FREQUENCY_TEXT: Record<Frequency, string> = {
  immediate: 'As soon as they are given',
  '15mins': 'Every 15 minutes',
  '30mins': 'Every 30 minutes',
  hourly: 'Every hour',
  '2hourly': 'Every 2 hours (even hours)',
  '7daily': 'Once a day',
  '5daily': 'Once a day, Monday to Friday',
}
/** The frequencies that run once a day, at an hour. */
export const DAILY: ReadonlySet<Frequency> = new Set(['7daily', '5daily'])

/** An item's visibility, in words (docs/guides/physics.md). */
export const VISIBILITY_TEXT: Record<Item['visibility'], string> = {
  obvious: 'Obvious',
  conceal: 'Concealed',
  hide: 'Hidden',
  invis: 'Invisible',
}
/** An item's mobility, in words. */
export const MOBILITY_TEXT: Record<Item['mobility'], string> = {
  mobile: 'Can be carried',
  heavy: 'Heavy (the holder can’t move)',
  fixed: 'Fixed in place',
  nonphys: 'Not a physical thing',
}
/** When moves reset, in words. */
export const RESET_TEXT: Record<Setup['settings']['resetMoves'], string> = { none: 'Never', dawn: 'At dawn', dusk: 'At dusk' }

/** v-select items from a word table. */
export const choices = <K extends string>(table: Record<K, string>) =>
  (Object.entries(table) as [K, string][]).map(([value, title]) => ({ value, title }))

/**
 * A seat as the page names it: "Alias (holder)", the holder, or "Empty seat".
 * @param s - the seat
 * @returns its name
 */
export function seatName(s: Seat): string {
  if (s.alias) return s.name ? `${s.alias} (${s.name})` : s.alias
  return s.name ?? 'Empty seat'
}

/**
 * Who holds an item, in words.
 * @param i - the item
 * @param setup - the setup, for names
 * @returns a seat's, a moderator's or a location's name, or "Nobody"
 */
export function holderText(i: Item, setup: Setup): string {
  if (i.seatId) {
    const s = setup.seats.find((x) => x.id === i.seatId)
    return s ? seatName(s) : 'A seat'
  }
  if (i.userId) return `${setup.people.find((p) => p.id === i.userId)?.name ?? 'A moderator'} (moderator)`
  if (i.locId) return `In ${setup.locations.find((l) => l.id === i.locId)?.name ?? 'a location'}`
  return 'Nobody'
}

/**
 * An item's holder as one select value: "seat:12", "user:40", "location:3" or "".
 * @param i - the item
 * @returns the value
 */
export const holderValue = (i: Pick<Item, 'seatId' | 'userId' | 'locId'>): string =>
  i.seatId ? `seat:${i.seatId}` : i.userId ? `user:${i.userId}` : i.locId ? `location:${i.locId}` : ''

/**
 * A holder select value back as the API's owner.
 * @param v - "seat:12", "user:40", "location:3" or ""
 * @returns the owner, or null for nobody
 */
export function ownerOf(v: string): { seat: number } | { user: number } | { location: number } | null {
  const [kind, n] = v.split(':')
  const id = Number(n)
  if (kind === 'seat') return { seat: id }
  if (kind === 'user') return { user: id }
  if (kind === 'location') return { location: id }
  return null
}

/**
 * The choices for an item's holder: nobody, each seat, each moderator, each location.
 * @param setup - the setup
 * @returns v-select items
 */
export function holderChoices(setup: Setup) {
  return [
    { value: '', title: 'Nobody' },
    ...setup.seats.map((s) => ({ value: `seat:${s.id}`, title: `${seatName(s)}${s.dead ? ' (dead)' : ''}` })),
    ...setup.people.map((p) => ({ value: `user:${p.id}`, title: `${p.name} (moderator)` })),
    ...setup.locations.map((l) => ({ value: `location:${l.id}`, title: `In ${l.name}` })),
  ]
}

/**
 * A chat room's name.
 * @param setup - the setup
 * @param id - the room's id, or null
 * @returns its name, or "none"
 */
export const roomName = (setup: Setup, id: number | null): string =>
  id === null ? 'none' : (setup.rooms.find((r) => r.id === id)?.name ?? 'Unnamed room')

/**
 * A location's name.
 * @param setup - the setup
 * @param id - the location's id, or null
 * @returns its name, or "nowhere"
 */
export const locationName = (setup: Setup, id: number | null): string =>
  id === null ? 'nowhere' : (setup.locations.find((l) => l.id === id)?.name ?? 'a deleted place')

/** "1 item", "3 items". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * Whether a game uses physics: as on the old site there is no switch, only a setup.
 * @param s - the game's setup
 * @returns true once it has a location, exit, template or item
 */
export const physicsInUse = (s: Setup) => s.locations.length + s.exits.length + s.templates.length + s.items.length > 0

/** How a move order ended, in words (the editors' Orders tab and the player's result). */
export const MOVE_OUTCOME_TEXT: Record<MoveOutcome, string> = {
  done: 'Done',
  no_seat: 'No seat',
  dead: 'Dead',
  nowhere: 'Standing nowhere',
  no_exit: "The exit doesn't lead from there",
  no_key: 'No key for that exit',
  too_heavy: 'Holding something heavy',
  exhausted: 'No moves left',
}
/** How an item order ended, in words. */
export const ITEM_OUTCOME_TEXT: Record<ItemOutcome, string> = {
  done: 'Done',
  no_seat: 'No seat',
  dead: 'Dead',
  nowhere: 'Standing nowhere',
  not_here: "The item isn't there",
  hidden: 'The item is hidden',
  fixed: "The item can't be moved",
  not_held: "The item isn't held",
  target_gone: 'The player is gone',
  apart: 'Not in the same place',
  too_many: 'Holds too many items',
}
/** An order's state, in words. */
export const ORDER_STATUS_TEXT = { active: 'Waiting', canceled: 'Canceled', processed: 'Carried out' } as const

/**
 * An item order in words: "Pick up Lantern", "Pass Letter to Ann", "Drop Brass key".
 * @param kind - What the order does.
 * @param item - The item's name.
 * @param target - Whom it is passed to (pass only).
 */
export function itemOrderText(kind: 'pickup' | 'pass' | 'drop', item: string, target: string | null): string {
  if (kind === 'pickup') return `Pick up ${item}`
  if (kind === 'drop') return `Drop ${item}`
  return `Pass ${item} to ${target ?? 'someone gone'}`
}
