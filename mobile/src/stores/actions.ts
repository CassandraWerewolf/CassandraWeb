import { defineStore } from 'pinia'
import { ref } from 'vue'
import * as api from '@/api'
import type { ActionResult, GameActions, OrderRequest } from '@/api/types'
import { useGamesStore } from './games'
import { useChatStore } from './chat'

/** Game actions (orders) per game. Changes ripple to game cards and chat rooms. */
export const useActionsStore = defineStore('actions', () => {
  const byGame = ref<Record<number, GameActions>>({})
  const games = useGamesStore()
  const chat = useChatStore()

  async function load(gameId: number): Promise<GameActions> {
    const actions = await api.getGameActions(gameId)
    byGame.value[gameId] = actions
    return actions
  }

  function apply(gameId: number, res: ActionResult) {
    byGame.value[gameId] = res.actions
    games.setActionStatus(gameId, res.status)
    for (const m of res.posted ?? []) chat.receive(m)
  }

  async function submit(gameId: number, order: OrderRequest) {
    apply(gameId, await api.submitGameAction(gameId, order))
  }

  async function cancel(gameId: number, desc: string, room_ids: number[]) {
    apply(gameId, await api.submitGameAction(gameId, { desc, room_ids, cancel: true }))
  }

  async function setLock(gameId: number, locked: boolean) {
    apply(gameId, await api.setGameActionLock(gameId, locked))
  }

  return { byGame, load, submit, cancel, setLock }
})
