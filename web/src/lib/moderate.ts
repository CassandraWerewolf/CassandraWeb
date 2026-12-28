// The game page's moderator tools (step 7.4): what each editor starts from, and how
// its form becomes the API's request body. The rules about who may change what stay
// on the server; these only shape the forms.
import type { GameSeat, GameStatus, GameSummary, RoleType, SeatFields } from 'cassy-shared/api'

/**
 * The statuses a game can be moved to from where it is (the server's rule): Sign-up → In Progress,
 * In Progress → Finished, and Finished back to In Progress to correct a mistake. The current status
 * is first, so its phase and day can be changed without a move.
 *
 * @param current - The game's status now.
 * @returns The choices for the status editor; just the current one when it can't move by hand.
 */
export function statusMoves(current: GameStatus): GameStatus[] {
  switch (current) {
    case 'Sign-up':
      return ['Sign-up', 'In Progress']
    case 'In Progress':
      return ['In Progress', 'Finished']
    case 'Finished':
      return ['Finished', 'In Progress']
    default:
      return [current]
  }
}

/** The status editor's fields. */
export interface StatusForm {
  status: GameStatus
  phase: 'day' | 'night'
  day: number
}

/** A game's phases, as the status editor offers them. */
export const PHASES = [
  { value: 'day', title: 'Day' },
  { value: 'night', title: 'Night' },
] as const

/** Teams, as the seat editors offer them. */
export const TEAMS = ['Good', 'Evil', 'Other'] as const

/** One seat, as the seat editor and "Edit all seats" change it. */
export interface SeatForm {
  roleName: string
  /** A role type's id; null when the seat has none the list knows. */
  roleType: number | null
  team: 'Good' | 'Evil' | 'Other' | null
  /** null: follows the team's result. */
  result: 'Won' | 'Lost' | null
  alias: string
  aliasColor: string | null
  /** null: alive. */
  deathPhase: 'Day' | 'Night' | null
  deathDay: number | null
  modComment: string
}

/**
 * The seat editor's starting fields for a seat.
 *
 * @param s - The seat, as the editors see it (roles included).
 * @param types - The role types, to find the seat's type id from its name.
 * @returns The form's fields.
 */
export function seatForm(s: GameSeat, types: readonly RoleType[]): SeatForm {
  const dead = s.deathPhase === 'Day' || s.deathPhase === 'Night'
  return {
    roleName: s.roleName ?? '',
    roleType: types.find((t) => t.type === s.roleType)?.id ?? null,
    team: s.side,
    result: s.resultOverride,
    alias: s.alias ?? '',
    aliasColor: s.aliasColor,
    deathPhase: dead ? (s.deathPhase as 'Day' | 'Night') : null,
    deathDay: dead ? s.deathDay : null,
    modComment: s.modComment ?? '',
  }
}

/**
 * The fields of a seat that changed, as the API takes them (only what changed is sent).
 *
 * @param before - The form as it opened.
 * @param after - The form as saved.
 * @returns The changed fields; empty when nothing changed.
 */
export function seatChanges(before: SeatForm, after: SeatForm): SeatFields {
  const out: SeatFields = {}
  if (after.roleName.trim() !== before.roleName.trim()) out.roleName = after.roleName
  if (after.roleType !== null && after.roleType !== before.roleType) out.roleType = after.roleType
  if (after.team !== before.team) out.team = after.team
  if (after.result !== before.result) out.result = after.result
  if (after.alias.trim() !== before.alias.trim()) out.alias = after.alias
  if (after.aliasColor !== before.aliasColor && after.aliasColor) out.aliasColor = after.aliasColor
  if (after.deathPhase !== before.deathPhase || after.deathDay !== before.deathDay) {
    out.deathPhase = after.deathPhase
    out.deathDay = after.deathPhase ? after.deathDay : null
  }
  if (after.modComment.trim() !== before.modComment.trim()) out.modComment = after.modComment.trim() || null
  return out
}

/**
 * Who holds a seat now: its latest holder.
 *
 * @param s - The seat.
 * @returns The holder's name.
 */
export const holderName = (s: GameSeat) => s.holders.at(-1)?.name ?? '?'

/**
 * Whether the game has started (players are replaced from then on, not added or removed).
 *
 * @param g - The game.
 * @returns True once it's past Sign-up.
 */
export const started = (g: GameSummary) => g.status !== 'Sign-up'
