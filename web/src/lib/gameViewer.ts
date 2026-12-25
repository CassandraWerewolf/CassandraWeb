// Mockup only: who is looking at the game page, and the rules for what they see,
// copied from show_game_stats.php and createPlayer_table(). The address picks the
// viewer (?as=player|mod|admin) and can show the game as if it were still running
// (?status=progress) or in sign-up (?status=signup), so the hidden-role rules and the
// sign-up tools can be seen on a finished game. On the
// real site the API applies these rules and sends only what the viewer may see.
// (Logged-out visitors get the login form, as today, so there is no "logged out" view.)
import { computed, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import type { GameData, GameInfo, GamePlayer } from './game'

/** Who the mockup pretends is looking: a player, the moderator or an admin. */
export type Viewer = 'player' | 'other' | 'mod' | 'admin'

/** The viewers the mockup's switch offers. */
export const VIEWERS: { value: Viewer; title: string }[] = [
  { value: 'player', title: 'A player' },
  { value: 'other', title: 'Another player' },
  { value: 'mod', title: 'The moderator' },
  { value: 'admin', title: 'An admin (level 1)' },
]

/**
 * Mockup only: who is looking at the game page (from ?as= and ?status=) and what they may see and do.
 * @param data - The loaded game page data.
 */
export function useGameViewer(data: Ref<GameData | null>) {
  const route = useRoute()

  const viewer = computed<Viewer>(() => VIEWERS.find((v) => v.value === route.query.as)?.value ?? 'player')
  const status = computed<GameInfo['status'] | undefined>(() =>
    route.query.status === 'progress' ? 'In Progress' : route.query.status === 'signup' ? 'Sign-up' : data.value?.game.status,
  )
  const finished = computed(() => status.value === 'Finished')
  const moderator = computed(() => viewer.value === 'mod')
  // Moderators edit their game; level 1-2 admins edit it once it's Finished.
  const edit = computed(() => status.value !== 'Canceled' && (moderator.value || (viewer.value === 'admin' && finished.value)))
  /** The seat you hold when pretending to be a player: the first player listed. */
  const seat = computed(() => (viewer.value === 'player' ? data.value?.players[0]?.name ?? null : null))
  // Roles, teams and the moderator's comments: everyone's once Finished or for editors;
  // otherwise only your own role.
  const seesAllRoles = computed(() => moderator.value || finished.value || edit.value)
  function isOwnSeat(p: GamePlayer) {
    return !!seat.value && (p.name === seat.value || p.replacements.some((r) => r.name === seat.value))
  }
  function seesRole(p: GamePlayer) {
    return seesAllRoles.value || isOwnSeat(p)
  }

  return {
    viewer,
    status,
    finished,
    moderator,
    edit,
    seat,
    seesAllRoles,
    isOwnSeat,
    seesRole,
    /** The Winner row: once Finished, or for editors. */
    showsWinner: computed(() => finished.value || edit.value),
    /** The Moderator Controls panel: the moderator, while the game is neither Finished nor Canceled. */
    showsModControls: computed(() => moderator.value && !finished.value && status.value !== 'Canceled'),
    /** "My Comments": players of the game, once it has started. */
    showsMyComments: computed(() => !!seat.value && status.value !== 'Sign-up'),
    /** The replacement column: while the game is In Progress. */
    showsReplaceColumn: computed(() => status.value === 'In Progress'),
  }
}

/** What {@link useGameViewer} gives. */
export type GameViewer = ReturnType<typeof useGameViewer>
