import { watch } from 'vue'
import { useAdminSession } from './useAdminSession'

/**
 * Rappelle `reload` quand la session rouvre. La page est restée montée sous la
 * connexion : à elle de ne recharger que ce qui manque, pour garder une saisie.
 */
export function useReloadOnReopen(reload: () => unknown) {
  const { open } = useAdminSession()
  watch(open, (isOpen) => {
    if (isOpen) void reload()
  })
}
