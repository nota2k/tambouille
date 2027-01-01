import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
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
 */
export function useUnsavedGuard(dirty: Ref<boolean>) {
  const { open } = useAdminSession()
  const asking = ref(false)
  let answer: ((leaving: boolean) => void) | null = null

  function settle(leaving: boolean) {
    asking.value = false
    answer?.(leaving)
    answer = null
  }

  async function ask(): Promise<boolean> {
    if (!dirty.value) return true
    // Un second départ remplace le premier.
    settle(false)
    asking.value = true
    return new Promise((resolve) => {
      answer = resolve
    })
  }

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
