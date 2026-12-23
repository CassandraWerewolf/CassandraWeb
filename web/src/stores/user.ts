import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

/**
 * Who is logged in. Mockup only: always Beowulf, at level 1 unless the address says
 * otherwise (?level=3 shows the site as an ordinary player sees it). Phase 4 replaces
 * this with the central login (/api/me).
 */
export const useUserStore = defineStore('user', () => {
  const asked = Number(new URLSearchParams(location.search).get('level'))
  const name = ref('Beowulf')
  /** 1-2 admins, 3 players, 0 blocked (as in werewolf/php/permissions.php). */
  const level = ref([0, 1, 2, 3].includes(asked) && location.search.includes('level=') ? asked : 1)

  /** Logged in and not blocked (levels 1-3). */
  const loggedIn = computed(() => level.value >= 1 && level.value <= 3)
  /** Level 1-2 admins (permissions.php). */
  const isAdmin = computed(() => level.value === 1 || level.value === 2)

  return { name, level, loggedIn, isAdmin }
})
