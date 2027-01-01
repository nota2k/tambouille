import { onUnmounted, ref, type Ref } from 'vue'
import { apiClient } from '@/api/client'
import type { Fournee } from '@/types'
import { MIXES_BY_LAYOUT } from '@/utils/fournee'

/** Au-delà, l'accueil se passe de bandeau plutôt que de faire attendre. */
export const FOURNEE_TIMEOUT_MS = 1500

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * La fournée d'une réponse, ou `null` si elle n'en porte pas de lisible. Un
 * bandeau qui échoue à s'afficher emporterait tout l'accueil avec lui.
 */
function readFournee(body: unknown): Fournee | null {
  const fournee = isObject(body) ? body.fournee : null
  if (!isObject(fournee)) return null
  const { number, layout, title, period, color, curator, intro, mixes } = fournee
  const readable =
    typeof number === 'number' &&
    typeof layout === 'string' &&
    Object.keys(MIXES_BY_LAYOUT).includes(layout) &&
    [title, period, color, curator, intro].every((text) => typeof text === 'string') &&
    Array.isArray(mixes) &&
    mixes.every((mix) => isObject(mix) && isObject(mix.user))
  return readable ? (fournee as unknown as Fournee) : null
}

/**
 * La fournée du jour, et le moment où l'on sait s'il y en a une.
 *
 * Le bandeau tient tout le haut de l'accueil : arrivé après le reste, il le
 * pousserait vers le bas. La page attend donc `ready` pour s'afficher d'un coup.
 *
 * La première issue l'emporte : réponse, panne ou délai. Une réponse tardive ne
 * change plus rien, sans quoi elle ferait sauter une page déjà lue.
 */
export function useFournee(): { fournee: Ref<Fournee | null>; ready: Ref<boolean> } {
  const fournee = ref<Fournee | null>(null)
  const ready = ref(false)

  function settle(answer: Fournee | null) {
    if (ready.value) return
    clearTimeout(timer)
    fournee.value = answer
    ready.value = true
  }

  const timer = setTimeout(() => settle(null), FOURNEE_TIMEOUT_MS)
  onUnmounted(() => clearTimeout(timer))

  // Dès le `setup`, sans attendre le montage : chaque milliseconde compte ici.
  apiClient.get<unknown>('/fournees/current').then(
    ({ data }) => settle(readFournee(data)),
    () => settle(null),
  )

  return { fournee, ready }
}
