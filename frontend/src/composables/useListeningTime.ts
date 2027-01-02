import { watch } from 'vue'
import { apiClient } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { usePlayerStore } from '@/stores/player'

const SEND_EVERY_SEC = 60
/** Le serveur refuse plus par envoi. */
const MAX_PER_SEND_SEC = 120

/**
 * Mesure le temps vraiment joué, et le transmet : c'est lui qui rend un mix
 * « écouté ». Les trois moteurs donnent leur position au magasin du lecteur, et
 * c'est tout ce qui est lu ici.
 *
 * Entre deux positions, seul compte le plus petit de deux écarts : celui des
 * positions et celui de l'horloge. Un saut en avant ne gagne donc rien, un
 * chargement non plus.
 *
 * `enabled` est faux dans un lecteur intégré sur un autre site.
 */
export function useListeningTime(enabled: () => boolean) {
  const playerStore = usePlayerStore()
  const authStore = useAuthStore()

  let last: { position: number; at: number } | null = null
  let played = 0

  function startFrom(position: number) {
    last = playerStore.isPlaying ? { position, at: Date.now() } : null
  }

  function send(mixId: string) {
    while (played >= 1) {
      const seconds = Math.min(Math.floor(played), MAX_PER_SEND_SEC)
      played -= seconds
      // Un envoi perdu coûte une minute : rien qui mérite d'interrompre l'écoute.
      apiClient.post(`/mixes/${mixId}/listening`, { seconds }).catch(() => {})
    }
  }

  // `sync` partout : groupés, un changement de mix et sa position remise à zéro
  // arriveraient ensemble, et le reste partirait au compte du mauvais mix.
  watch(
    () => playerStore.currentMix?.id,
    (_, previous) => {
      if (previous) send(previous)
      played = 0
      startFrom(0)
    },
    { flush: 'sync' },
  )

  watch(
    () => playerStore.isPlaying,
    (isPlaying) => {
      const mixId = playerStore.currentMix?.id
      if (!isPlaying && mixId) send(mixId)
      startFrom(playerStore.currentTime)
    },
    { flush: 'sync' },
  )

  watch(
    () => playerStore.currentTime,
    (position) => {
      const mixId = playerStore.currentMix?.id
      if (!last || !mixId) return
      const elapsed = (Date.now() - last.at) / 1000
      const counted = Math.max(0, Math.min(position - last.position, elapsed))
      startFrom(position)
      if (!enabled() || !authStore.isAuthenticated) return
      played += counted
      if (played >= SEND_EVERY_SEC) send(mixId)
    },
    { flush: 'sync' },
  )
}
