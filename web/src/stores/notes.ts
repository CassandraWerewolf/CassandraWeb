import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

/** Longest note, as the real site's Player_notes table will enforce. */
export const NOTE_MAX = 1000

const STORAGE_KEY = 'cassandra.notes'

function savedNotes(): Record<string, Record<string, string>> {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Record<string, Record<string, string>> | null) ?? {}
  } catch {
    return {}
  }
}

/**
 * Your own notes on the players of a game, by game (thread) and seat (the seat's first
 * player, so a note stays when someone replaces in). Private to the writer: the real
 * site keeps them in Player_notes and sends them to nobody else, not even moderators or
 * admins. Mockup: kept in this browser.
 */
export const useNotesStore = defineStore('notes', () => {
  const notes = ref(savedNotes())

  watch(notes, () => localStorage.setItem(STORAGE_KEY, JSON.stringify(notes.value)), { deep: true })

  function get(thread: string, seat: string): string {
    return notes.value[thread]?.[seat] ?? ''
  }

  /** Save a note; an empty one is removed. */
  function set(thread: string, seat: string, text: string) {
    const note = text.slice(0, NOTE_MAX)
    const game = { ...notes.value[thread] }
    if (note.trim()) game[seat] = note
    else delete game[seat]
    if (Object.keys(game).length) notes.value[thread] = game
    else delete notes.value[thread]
  }

  return { notes, get, set }
})
