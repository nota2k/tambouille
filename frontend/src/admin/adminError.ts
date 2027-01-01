import { apiErrorMessage } from '@/utils/apiError'
import { useAdminSession } from './useAdminSession'

/**
 * Pourquoi une écriture n'a pas été confirmée. À appeler dès l'échec.
 *
 * Une écriture coupée par la fermeture de la session a pu aboutir : le message ne
 * dit donc ni succès ni échec.
 */
export function writeErrorMessage(error: unknown, fallback: string): string {
  if (!useAdminSession().open.value) {
    return "La session s'est fermée avant la réponse. Réessaie."
  }
  return apiErrorMessage(error, fallback)
}
