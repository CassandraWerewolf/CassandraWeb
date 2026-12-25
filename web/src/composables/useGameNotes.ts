import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { NOTE_MAX_CHARS } from 'cassy-shared/api'
import { setNote } from 'cassy-shared/client'
import { keys, notesQuery } from 'cassy-shared/queries'
import { computed } from 'vue'
import { useUserStore } from '@/stores/user'

export { NOTE_MAX_CHARS }

/**
 * Your private notes on one game's seats, kept with your account (step 7.0): only
 * you ever read them, not the game's moderators or admins. Logged out, there are
 * none. The game page uses this from step 7.2 (the phase 2 mockup's NoteCell still
 * keeps its sample notes in the browser, stores/notes.ts).
 */
export function useGameNotes(gameId: () => number) {
  const user = useUserStore()
  const queryCache = useQueryCache()
  const query = useQuery(() => ({ ...notesQuery(gameId()), enabled: user.loggedIn && gameId() > 0 }))

  const bySeat = computed(() => new Map((query.data.value ?? []).map((n) => [n.seatId, n.note])))

  const save = useMutation({
    mutation: ({ seatId, text }: { seatId: number; text: string }) => setNote(gameId(), seatId, text),
    onSettled: () => queryCache.invalidateQueries({ key: keys.notes(gameId()) }),
  })

  return {
    /** Your note on a seat ('' for none). */
    note: (seatId: number) => bySeat.value.get(seatId) ?? '',
    /** Write, change or (blank) remove a note; the server's message on failure is in `error`. */
    setNote: (seatId: number, text: string) => save.mutateAsync({ seatId, text }),
    saving: save.isLoading,
    error: computed(() => save.error.value?.message ?? null),
    loading: query.isLoading,
  }
}
