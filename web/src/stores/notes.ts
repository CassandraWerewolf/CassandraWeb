import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

/** Longest note, as Player_notes enforces (rebuild migration 38). */
export const NOTE_MAX = 1000

const STORAGE_KEY = 'cassandra.notes'

/** This browser's saved notes (mockup), by game then seat, or none. */
function savedNotes(): Record<string, Record<string, string>> {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Record<string, Record<string, string>> | null) ?? {}
  } catch {
    return {}
  }
}

/**
 * Your own notes on the players of a game, by game (thread) and seat (the seat's first
 * player, so a note stays when someone replaces in). Mockup only (the phase 2 game
 * page on sample data): kept in this browser. The real notes are kept with your
 * account (composables/useGameNotes.ts, Player_notes) and replace this in step 7.2.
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
