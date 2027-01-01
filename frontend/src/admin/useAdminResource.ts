import { ref, type Ref } from 'vue'
import { apiClient } from '@/api/client'
import { loadFailure, type LoadFailure } from '@/utils/apiError'
import { useReloadOnReopen } from './useReloadOnReopen'

/**
 * Ce qu'une page lit une fois, à son ouverture : une fiche, ou les statistiques.
 *
 * Une lecture coupée par la fermeture de la session repart seule à la
 * réouverture. Une fois `data` rempli, rien ne le relit tout seul : un formulaire
 * en dépend peut-être. L'écran peut le demander par `reload`, et garde l'ancien
 * en attendant.
 */
export function useAdminResource<T>(endpoint: string) {
  const data = ref(null) as Ref<T | null>
  /** Pourquoi il n'y a rien à montrer. L'écran peut y mettre `missing` lui-même. */
  const failure = ref<LoadFailure | null>(null)
  const loading = ref(false)

  let latest = 0

  async function reload() {
    // Seule la dernière lecture compte : une plus ancienne a pu partir avant un
    // enregistrement.
    const mine = ++latest
    loading.value = true
    failure.value = null
    try {
      const loaded = (await apiClient.get<T>(endpoint)).data
      if (mine === latest) data.value = loaded
    } catch (error) {
      if (mine === latest) failure.value = loadFailure(error)
    } finally {
      if (mine === latest) loading.value = false
    }
  }

  useReloadOnReopen(() => {
    if (failure.value === 'unavailable') return reload()
  })
  void reload()

  return { data, failure, loading, reload }
}
