// Mockup only: whether you are looking at your own player pages. The old pages show
// the owner a few extras: comment editing, chat icons on their running games, and the
// Google Calendar set-up link. The address can pick the view (?as=self|other); without
// it, it's your own page when the name is yours (the mock user, Beowulf). On the real
// site the API knows who is asking.
import { computed, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'

/**
 * Mockup only: whether you are looking at your own player pages (?as=self|other, else by name).
 * @param name - The player whose pages are shown.
 */
export function usePlayerViewer(name: Ref<string>) {
  const route = useRoute()
  const user = useUserStore()
  const own = computed(() => {
    if (route.query.as === 'self') return true
    if (route.query.as === 'other') return false
    return user.name.toLowerCase() === name.value.toLowerCase()
  })
  return { own }
}

/** The mockup view to keep when going between a player's pages. */
export function keepView(query: Record<string, unknown>): Record<string, string> {
  return typeof query.as === 'string' ? { as: query.as } : {}
}
