import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { useAdminSession } from './useAdminSession'

/** La question de la page montée, si elle garde une saisie. */
let currentAsk: (() => Promise<boolean>) | null = null

/** Vrai si l'on peut quitter la page. Pour un départ sans navigation : « Quitter ». */
export function confirmLeaving(): Promise<boolean> {
  return currentAsk?.() ?? Promise.resolve(true)
}

/**
 * Demande confirmation avant de perdre une saisie. La page montre sa fenêtre tant
 * que `asking` est vrai, et y répond par `leave` ou `stay`.
 *
 * `pending` retient la page sans rien demander : une suppression est partie, et son
 * échec ne se dirait nulle part ailleurs. `gone` dit que l'objet n'existe plus.
 */
export function useUnsavedGuard(
  dirty: Ref<boolean>,
  { pending, gone }: { pending: Ref<boolean>; gone: Ref<boolean> },
) {
  const { open } = useAdminSession()
  const asking = ref(false)
  let answer: ((leaving: boolean) => void) | null = null

  function settle(leaving: boolean) {
    asking.value = false
    answer?.(leaving)
    answer = null
  }

  async function ask(): Promise<boolean> {
    if (pending.value) return false
    if (!dirty.value) return true
    // Un second départ remplace le premier.
    settle(false)
    asking.value = true
    return new Promise((resolve) => {
      answer = resolve
    })
  }

  // L'enregistrement a pu répondre pendant la question. Réussi, plus rien à
  // perdre : on part. Mais si l'objet n'existe plus, on reste pour le lire.
  watch(dirty, (isDirty) => {
    if (!isDirty) settle(!gone.value)
  })

  // Cette garde passe avant celle du routeur : sous l'écran de connexion, la
  // fenêtre s'ouvrirait sans qu'on la voie.
  const guard = () => (open.value ? ask() : false)
  onBeforeRouteLeave(guard)
  onBeforeRouteUpdate((to, from) => to.path === from.path || guard())

  function onBeforeUnload(event: BeforeUnloadEvent) {
    if (dirty.value) event.preventDefault()
  }

  onMounted(() => {
    currentAsk = ask
    window.addEventListener('beforeunload', onBeforeUnload)
  })
  onBeforeUnmount(() => {
    // La page suivante a pu prendre la place.
    if (currentAsk === ask) currentAsk = null
    window.removeEventListener('beforeunload', onBeforeUnload)
    settle(false)
  })

  return { asking, leave: () => settle(true), stay: () => settle(false) }
}
