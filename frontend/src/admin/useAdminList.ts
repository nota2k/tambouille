import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import { apiClient } from '@/api/client'
import type { Page } from './types'
import { useReloadOnReopen } from './useReloadOnReopen'

const TYPING_MS = 300

type Filters = Record<string, string>

/** La dernière adresse de chaque liste, avec ses filtres et sa page. */
const useListStore = defineStore('admin-lists', () => ({ addresses: ref<Filters>({}) }))

/** Où revenir depuis une fiche : la liste telle qu'on l'a laissée. */
export function useListAddress(path: string) {
  const store = useListStore()
  return computed(() => store.addresses[path] ?? path)
}

/**
 * Une liste paginée, dont l'adresse porte les filtres et la page.
 *
 * L'adresse commande : un filtre la change après une courte attente, et c'est son
 * changement qui lance la demande. `keys` nomme les filtres, dans l'adresse comme
 * pour l'API.
 */
export function useAdminList<T>(endpoint: string, keys: readonly string[]) {
  const route = useRoute()
  const router = useRouter()
  const store = useListStore()
  const { path } = route

  const items = ref([]) as Ref<T[]>
  const total = ref(0)
  const totalPages = ref(1)
  const loading = ref(false)
  const failed = ref(false)

  const readFilters = (): Filters =>
    Object.fromEntries(
      keys.map((key) => {
        const value = route.query[key]
        return [key, typeof value === 'string' ? value : '']
      }),
    )
  const readPage = () => {
    const value = Number(route.query.page)
    return Number.isSafeInteger(value) && value > 0 ? value : 1
  }

  const filters = ref(readFilters())
  let timer: ReturnType<typeof setTimeout> | undefined

  /** Sans les champs vides, ni la première page : l'adresse reste courte. */
  const query = (from: Filters, pageNumber: number): LocationQueryRaw => ({
    ...Object.fromEntries(
      keys.map((key) => [key, from[key]?.trim()] as const).filter(([, value]) => value),
    ),
    ...(pageNumber > 1 ? { page: pageNumber } : {}),
  })

  /** Vrai si les champs disent autre chose que l'adresse, aux espaces du bord près. */
  const changed = () => {
    const current = readFilters()
    return keys.some((key) => (filters.value[key] ?? '').trim() !== current[key]!.trim())
  }

  function stopTimer() {
    clearTimeout(timer)
    timer = undefined
  }

  function applyFilters() {
    stopTimer()
    return router.replace({ path, query: query(filters.value, 1) })
  }

  watch(
    filters,
    () => {
      stopTimer()
      if (changed()) timer = setTimeout(applyFilters, TYPING_MS)
    },
    { deep: true },
  )

  const page = computed({
    get: readPage,
    set: (value) => {
      // Une recherche attend encore : ses pages ne sont pas celles qu'on voit.
      if (changed()) void applyFilters()
      else void router.push({ path, query: query(readFilters(), value) })
    },
  })

  let latest = 0

  async function reload() {
    const mine = ++latest
    const asked = readPage()
    loading.value = true
    failed.value = false
    try {
      const params = query(readFilters(), asked)
      const { data } = await apiClient.get<Page<T>>(endpoint, { params })
      if (mine !== latest) return
      // La page s'est vidée, par exemple de son dernier élément supprimé.
      if (asked > data.totalPages) {
        await router.replace({ path, query: query(readFilters(), data.totalPages) })
        return
      }
      items.value = data.items
      total.value = data.total
      totalPages.value = data.totalPages
    } catch {
      if (mine === latest) failed.value = true
    } finally {
      if (mine === latest) loading.value = false
    }
  }

  watch(
    () => route.fullPath,
    (fullPath) => {
      // La route change avant que la page ne soit démontée.
      if (route.path !== path) return
      store.addresses[path] = fullPath
      // Une frappe en attente passe avant l'adresse.
      if (timer === undefined && changed()) filters.value = readFilters()
      void reload()
    },
    { immediate: true },
  )

  useReloadOnReopen(() => {
    // La connexion a pu recouvrir la page avant que la recherche ne parte.
    if (changed()) return applyFilters()
    if (failed.value) return reload()
  })

  onScopeDispose(() => {
    stopTimer()
    latest++
  })

  return { items, total, totalPages, loading, failed, filters, page, reload }
}
