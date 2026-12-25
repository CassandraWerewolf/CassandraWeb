import { useMutation, useQueryCache, type EntryKey } from '@pinia/colada'
import { ApiError } from 'cassy-shared/client'
import { ref } from 'vue'

/** The message an action leaves: what was done, or the server's refusal. */
export interface ActionNotice {
  text: string
  error: boolean
}

/**
 * One way to run a save from a page (step 7.3): the call, then a short message in the
 * page's snackbar, either what was done or the server's refusal in its own words; and
 * afterwards the given queries reload, so the page shows what was saved.
 *
 * @param refresh - The query keys to reload after each save, success or not.
 * @returns `run(call, done)` and the `notice` to show (null when there's none)
 */
export function useSaveAction(refresh: () => readonly EntryKey[]) {
  const cache = useQueryCache()
  const notice = ref<ActionNotice | null>(null)
  const action = useMutation({
    mutation: async (a: { call: () => Promise<unknown>; done: string }) => {
      await a.call()
      return a.done
    },
    onSuccess: (done) => {
      notice.value = { text: done, error: false }
    },
    onError: (e) => {
      notice.value = { text: e instanceof ApiError ? e.message : 'Something went wrong; try again.', error: true }
    },
    onSettled: () => {
      for (const key of refresh()) void cache.invalidateQueries({ key })
    },
  })
  return {
    notice,
    /** Whether a save is on its way. */
    saving: action.isLoading,
    /** Runs a save and reports it: `done` is the message on success. */
    run: (call: () => Promise<unknown>, done: string) => action.mutateAsync({ call, done }).catch(() => undefined),
  }
}
