import { computed, onBeforeUnmount, ref, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { apiClient } from '@/api/client'
import { apiErrorStatus, type LoadFailure } from '@/utils/apiError'
import { writeErrorMessage } from './adminError'
import { showToast } from './useToast'

interface Options {
  /** Celui de la fiche : il passe à `missing` si l'objet était déjà parti. */
  failure: Ref<LoadFailure | null>
  /** Où aller une fois l'objet supprimé. */
  listAddress: Ref<string>
  /** Ce qu'on annonce alors. */
  done: string
}

/**
 * La suppression depuis une fiche, avec sa fenêtre de confirmation : elle reste
 * ouverte tant que l'API n'a pas répondu, et dit l'échec.
 */
export function useDeletion(endpoint: string, { failure, listAddress, done }: Options) {
  const router = useRouter()
  const confirming = ref(false)
  const busy = ref(false)
  const error = ref('')
  const deleted = ref(false)
  let mounted = true
  onBeforeUnmount(() => {
    mounted = false
  })

  /** L'objet n'est plus là : il n'y a plus de saisie à garder. */
  const gone = computed(() => deleted.value || failure.value === 'missing')
  /** Une suppression attend sa réponse : la fiche ne doit pas se quitter. */
  const pending = computed(() => busy.value && !gone.value)

  function ask() {
    error.value = ''
    confirming.value = true
  }

  async function remove() {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
      await apiClient.delete(endpoint)
      deleted.value = true
      showToast(done)
      // À la place de la fiche : « Précédent » ne doit pas y ramener. Sauf si on l'a
      // déjà quittée, ce que permet un enregistrement refusé par un 404 entre-temps.
      if (mounted) await router.replace(listAddress.value)
    } catch (cause) {
      if (apiErrorStatus(cause) === 404) {
        confirming.value = false
        failure.value = 'missing'
      } else error.value = writeErrorMessage(cause, 'La suppression a échoué. Réessaie.')
    } finally {
      busy.value = false
    }
  }

  return { confirming, busy, error, gone, pending, ask, remove }
}
