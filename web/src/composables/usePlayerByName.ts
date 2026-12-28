import { useQuery } from '@pinia/colada'
import { playerByNameQuery } from 'cassy-shared/queries'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'

/**
 * The player of an address /player/:name (or /profile/:name; step 7.3): the name in
 * the address finds the player's id once (decision 5.4 a, as /game/N finds its game),
 * then each page loads its own data by id. Every player page starts here.
 *
 * @param param - The route parameter holding the name ('name' by default; 'other' for the second player of played-with).
 * @returns the name in the address, the player once found, whether it's you, and the lookup's error in player-facing words
 */
export function usePlayerByName(param = 'name') {
  const route = useRoute()
  const user = useUserStore()
  /** The name as the address has it. */
  const name = computed(() => (route.params[param] === undefined ? '' : String(route.params[param])))
  const lookup = useQuery(() => ({ ...playerByNameQuery(name.value), enabled: name.value !== '' }))
  /** The player's id, once found. */
  const playerId = computed(() => lookup.data.value?.id ?? null)
  return {
    name,
    playerId,
    /** The player's name as stored (its spelling may differ from the address). */
    storedName: computed(() => lookup.data.value?.name ?? name.value),
    /** You are looking at your own pages. */
    own: computed(() => playerId.value !== null && user.loggedIn && user.id === playerId.value),
    error: lookup.error,
  }
}
