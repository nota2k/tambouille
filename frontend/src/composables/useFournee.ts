import { onUnmounted, ref, type Ref } from 'vue'
import { apiClient } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import type { Fournee } from '@/types'
import { MIXES_BY_LAYOUT } from '@/utils/fournee'

/** Au-delà, l'accueil se passe de bandeau plutôt que de faire attendre. */
export const FOURNEE_TIMEOUT_MS = 1500

/**
 * Le temps où l'on revient sur l'accueil sans redemander. Attendre à nouveau y
 * perdrait le défilement : la page, encore vide, serait trop courte pour le
 * retrouver.
 */
export const FOURNEE_MEMORY_MS = 300_000

/** La dernière issue connue, « aucune fournée » comprise. */
interface Outcome {
  fournee: Fournee | null
  at: number
  /** La session qui l'a demandée : les favoris des mix sont ceux d'un compte. */
  session: string | null
}

let memory: Outcome | null = null
/** Change à chaque oubli, pour écarter les réponses demandées avant lui. */
let generation = 0

/** Une demande partie avant la page, tant que personne ne l'a reprise. */
let early: { answer: Promise<Fournee | null>; session: string | null } | null = null

/** À appeler quand une fournée vient de changer : l'accueil la redemandera. */
export function forgetFournee(): void {
  memory = null
  early = null
  generation++
}

function recall(session: string | null): Outcome | null {
  const fresh = memory && memory.session === session && Date.now() - memory.at < FOURNEE_MEMORY_MS
  return fresh ? memory : null
}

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

/** La fournée du jour. Une panne vaut une absence : l'accueil se passe de bandeau. */
function ask(): Promise<Fournee | null> {
  return apiClient.get<unknown>('/fournees/current').then(
    ({ data }) => readFournee(data),
    () => null,
  )
}

/**
 * Demande la fournée pendant que le code de l'accueil se charge encore : son
 * bandeau n'attend alors que le reste de la réponse. `useFournee` la reprend.
 */
export function askFourneeEarly(): void {
  const request = { answer: ask(), session: useAuthStore().accessToken }
  early = request
  void request.answer.then((fournee) => {
    // Reprise par la page, qui en décide, ou oubliée depuis.
    if (early !== request) return
    early = null
    memory = { fournee, at: Date.now(), session: request.session }
  })
}

/** La demande partie en avance, si elle est de cette session. Elle ne sert qu'une fois. */
function takeEarly(session: string | null): Promise<Fournee | null> | null {
  const request = early
  early = null
  return request?.session === session ? request.answer : null
}

/**
 * La fournée du jour, et le moment où l'on sait s'il y en a une.
 *
 * Le bandeau tient tout le haut de l'accueil : arrivé après le reste, il le
 * pousserait vers le bas. La page attend donc `ready` pour s'afficher d'un coup.
 *
 * La première issue l'emporte : réponse, panne ou délai. Une réponse tardive ne
 * change plus rien, sans quoi elle ferait sauter une page déjà lue. L'issue est
 * retenue quelques minutes, en mémoire seulement.
 *
 * Le délai court depuis l'attente de la page, même si la demande est partie
 * avant : sur une connexion lente, le code peut mettre plus longtemps que lui.
 */
export function useFournee(): { fournee: Ref<Fournee | null>; ready: Ref<boolean> } {
  const session = useAuthStore().accessToken
  const known = recall(session)
  const fournee = ref<Fournee | null>(known?.fournee ?? null)
  const ready = ref(known !== null)
  if (known) return { fournee, ready }

  const startedAt = Date.now()
  const askedIn = generation

  function settle(answer: Fournee | null) {
    if (ready.value) return
    clearTimeout(timer)
    fournee.value = answer
    ready.value = true
    if (askedIn === generation) memory = { fournee: answer, at: Date.now(), session }
  }

  /** Page quittée, le délai ne court plus : l'heure seule écarte le retard. */
  function receive(answer: Fournee | null) {
    if (Date.now() - startedAt < FOURNEE_TIMEOUT_MS) settle(answer)
  }

  const timer = setTimeout(() => settle(null), FOURNEE_TIMEOUT_MS)
  onUnmounted(() => clearTimeout(timer))

  // Dès le `setup`, sans attendre le montage : chaque milliseconde compte ici.
  void (takeEarly(session) ?? ask()).then(receive)

  return { fournee, ready }
}
