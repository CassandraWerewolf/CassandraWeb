// The automod pages' helpers (step 10): their addresses, how a role reads in a table
// row, and the sample deadlines the rule set's preview fills in.
import type { AmRole } from 'cassy-shared/api'
import { catalogRole, LABELS, type RulesetValues } from 'cassy-shared/automod'

/** The automod pages' addresses. */
export const amLinks = {
  list: '/automod',
  start: '/automod/new',
  admin: '/admin/automod',
  /**
   * One template's page.
   * @param id - the template's id
   * @returns its address
   */
  template: (id: number): string => `/automod/template/${id}`,
} as const

/** What the rule set's preview fills in: a Standard game with dusk at 4 PM and dawn at 8 AM, BGG time. */
export const PREVIEW_VALUES: RulesetValues = { dusk: '4:00 PM BGG time', dawn: '8:00 AM BGG time', tiebreaker: 'longest held last vote' }

/** The placeholders a rule set may use, and what each becomes. */
export const PLACEHOLDERS = [
  { tag: '{{dusk}}', means: 'when the day ends: "4:00 PM BGG time", or "1 hour 30 minutes after dawn" in a Fast game' },
  { tag: '{{dawn}}', means: 'when the night ends: "8:00 AM BGG time", or "45 minutes after dusk" in a Fast game' },
  { tag: '{{tiebreaker}}', means: '"longest held vote" or "longest held last vote"' },
] as const

/**
 * Role names, joined.
 *
 * @param keys - catalog keys
 * @returns "Seer, Sorcerer", or "" for none
 */
export const roleNames = (keys: readonly AmRole['role'][]): string => keys.map((k) => catalogRole(k).name).join(', ')

/**
 * A role's night action in a few words, for its table row.
 *
 * @param r - the role
 * @returns "Kill (living players)", or "" for no action
 */
export function actionText(r: AmRole): string {
  return r.action ? `${r.action} (${LABELS.targets[r.targets].toLowerCase()})` : ''
}

/**
 * A role's view in a few words.
 *
 * @param r - the role
 * @returns "role of any role", "'wolf' or not, of Werewolf", or "" for none
 */
export function viewText(r: AmRole): string {
  if (!r.view) return ''
  const hits = r.view.hits === 'all' ? 'anyone' : roleNames(r.view.hits)
  const s = r.view.show
  const what = s.kind === 'role' ? 'role' : s.kind === 'side' ? 'side' : s.kind === 'named' ? `${catalogRole(s.role).name} or not` : `"${s.text}" or not`
  return `${what}; hits ${hits}`
}

/**
 * What a role learns before Day 1, in a few words.
 *
 * @param r - the role
 * @returns "knows Werewolf; random view", or ""
 */
export function n0Text(r: AmRole): string {
  const parts = []
  if (r.n0Knows.length > 0) parts.push(`knows ${roleNames(r.n0Knows)}`)
  if (r.n0View.kind === 'user_choice') parts.push('chooses a view')
  if (r.n0View.kind === 'random') parts.push(r.n0View.exclude.length ? `random view, not of ${roleNames(r.n0View.exclude)}` : 'random view')
  return parts.join('; ')
}

/**
 * What a death of the role tells the thread.
 *
 * @param r - the role
 * @returns "Role", "Side", "Role and side", "Not revealed" or the owner's words in quotes
 */
export const revealText = (r: AmRole): string => (r.revealAs.kind === 'text' ? `"${r.revealAs.text}"` : LABELS.reveal[r.revealAs.kind])

/**
 * The role's attribute, with "(hidden)" when the player isn't told.
 *
 * @param r - the role
 * @returns "Tough (hidden)", or ""
 */
export const attributeText = (r: AmRole): string => (r.attribute ? `${r.attribute}${r.attributeHidden ? ' (hidden)' : ''}` : '')

/**
 * Who the role takes over from at a death.
 *
 * @param r - the role
 * @returns "Seer (keeps own parity)", or ""
 */
export const promotionText = (r: AmRole): string =>
  r.promoteOnDeathOf.length ? `${roleNames(r.promoteOnDeathOf)}${r.keepParityOnPromotion ? ' (keeps own parity)' : ''}` : ''
