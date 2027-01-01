import { ref, type Ref } from 'vue'
import { apiClient } from '@/api/client'
import { loadFailure, type LoadFailure } from '@/utils/apiError'
import { useReloadOnReopen } from './useReloadOnReopen'

/**
 * Ce qu'une page lit une fois, à son ouverture : une fiche, ou les statistiques.
 *
 * Une lecture coupée par la fermeture de la session repart seule à la
 * réouverture. Une fois `data` rempli, rien ne le relit tout seul : un formulaire
 * en dépend peut-être.
 */
export function useAdminResource<T>(endpoint: string) {
  const data = ref(null) as Ref<T | null>
  /** Pourquoi il n'y a rien à montrer. L'écran peut y mettre `missing` lui-même. */
  const failure = ref<LoadFailure | null>(null)
  const loading = ref(false)

  async function reload() {
    if (loading.value) return
    loading.value = true
    failure.value = null
    try {
      data.value = (await apiClient.get<T>(endpoint)).data
    } catch (error) {
      failure.value = loadFailure(error)
    } finally {
      loading.value = false
    }
  }

  useReloadOnReopen(() => {
    if (data.value === null && failure.value === 'unavailable') return reload()
  })
  void reload()

  return { data, failure, loading, reload }
}
