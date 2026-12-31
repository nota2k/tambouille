import { apiClient } from '@/api/client'
import { usePlayerStore } from '@/stores/player'
import type { Mix, MixListResponse } from '@/types'

/** « Au hasard » : lance un mix parmi ceux que la page connaît, ou parmi les derniers parus. */
export function useRandomMix() {
  const playerStore = usePlayerStore()

  async function playRandom(known: Mix[] = []) {
    const pool = known.length
      ? known
      : (await apiClient.get<MixListResponse>('/mixes', { params: { limit: 20 } })).data.items
    const pick = pool[Math.floor(Math.random() * pool.length)]
    if (pick) playerStore.play(pick)
  }

  return { playRandom }
}
