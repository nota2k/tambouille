import { apiClient } from '@/api/client'
import { usePlayerStore } from '@/stores/player'
import type { Mix } from '@/types'

/** « Au hasard » : lance un mix de tout le catalogue, tiré à parts égales entre contributeurs. */
export function useRandomMix() {
  const playerStore = usePlayerStore()

  async function playRandom() {
    const { data } = await apiClient.get<{ mix: Mix | null }>('/mixes/random')
    if (data.mix) playerStore.play(data.mix)
  }

  return { playRandom }
}
