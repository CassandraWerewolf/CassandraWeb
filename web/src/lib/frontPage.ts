// The front page's data, in the shape werewolf/src/Games/Games.php gives it today.
// For the mockup it comes from a snapshot of the dev VM (public/mock/front-page.json,
// made by mock/export-front-page.php); in phase 5 it comes from the API.

export type Complexity = 'Newbie' | 'Low' | 'Medium' | 'High' | 'Extreme' | 'Kima'

export interface GameRow {
  id: string
  number: string | null
  thread_id: string
  title: string
  lynch_time: string | null
  na_deadline: string | null
  day_length: string | null
  night_length: string | null
  start: string | null
  swf: string | null
  notifications: { needs_replacement: boolean; signed_up: boolean; new_chat: boolean }
  players_needed: string | null
  complex: Complexity | null
  num_players: string | null
  max_players: string | null
  mods: string[]
}

export interface FrontPageData {
  exported_at: string
  stats: Record<'all' | 'evil' | 'good' | 'other' | 'in_progress', number | string>
  in_progress_fast: GameRow[]
  in_progress_standard: GameRow[]
  recently_ended: GameRow[]
  signup_fast: GameRow[]
  signup_standard_date: GameRow[]
  signup_standard_swf: GameRow[]
}

export const COMPLEXITIES: Complexity[] = ['Newbie', 'Low', 'Medium', 'High', 'Extreme']

/** Sort rank of a complexity (Newbie first); unknown ones last. */
export function complexityRank(c: Complexity | null): number {
  const i = c ? COMPLEXITIES.indexOf(c) : -1
  return i === -1 ? 99 : i
}

export async function loadFrontPage(): Promise<FrontPageData> {
  const res = await fetch('/mock/front-page.json')
  if (!res.ok) {
    throw new Error('No snapshot yet: run web/mock/export-front-page.php (see the comment at its top).')
  }
  const data = (await res.json()) as FrontPageData
  return markMockNotifications(data)
}

// Mockup only: the snapshot is taken without a login, so no game has a marker. Mark a
// few, as if you were logged in, so the markers (signed up, new chat, needs a
// replacement) can be seen. Real markers come from the API for the logged-in player.
function markMockNotifications(data: FrontPageData): FrontPageData {
  const mark = (rows: GameRow[], i: number, key: keyof GameRow['notifications']) => {
    const row = rows[i]
    if (row) row.notifications[key] = true
  }
  mark(data.in_progress_standard, 0, 'signed_up')
  mark(data.in_progress_standard, 0, 'new_chat')
  mark(data.in_progress_standard, 1, 'needs_replacement')
  mark(data.signup_standard_swf, 1, 'signed_up')
  mark(data.signup_standard_swf, 4, 'signed_up')
  mark(data.recently_ended, 2, 'new_chat')
  return data
}
