import axios, { CanceledError } from 'axios'
import { defineStore, storeToRefs } from 'pinia'
import { ref } from 'vue'
import { apiClient } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { apiErrorStatus } from '@/utils/apiError'

const REFUSED = "Ce compte n'a pas accès au backoffice."
const EXPIRED = 'Ta session a expiré.'

/** Le refus d'`AdminGuard`. Un autre 403 ne touche pas à la session. */
const ADMIN_REQUIRED = 'admin_required'

const useSessionStore = defineStore('admin-session', () => {
  const auth = useAuthStore()

  /** Faux tant que la session gardée par le navigateur n'a pas été vérifiée. */
  const ready = ref(false)
  const open = ref(false)
  /** Pourquoi la connexion s'affiche, s'il y a quelque chose à en dire. */
  const notice = ref('')
  /**
   * Le compte dont la page est montée. Il survit à une session fermée malgré
   * elle : c'est ce qui garde la saisie, et la retire à une autre personne.
   */
  const visitor = ref<string | null>(null)
  /** De quoi annuler les demandes de la session ouverte. */
  let requests = new AbortController()

  function close(reason: string) {
    // Un refus en retard fermerait la session suivante.
    requests.abort()
    auth.logout()
    open.value = false
    notice.value = reason
  }

  function admit() {
    if (!auth.user?.isAdmin) return close(REFUSED)
    requests = new AbortController()
    visitor.value = auth.user.id
    open.value = true
  }

  const signal = () => requests.signal

  /** Vérifie la session gardée par le navigateur, avant de montrer quoi que ce soit. */
  async function start() {
    if (auth.isAuthenticated) {
      const status = await auth.fetchCurrentUser().then(() => undefined, apiErrorStatus)
      // Une panne ne déconnecte pas : le compte gardé suffit, l'API protège le reste.
      if (status === undefined || status >= 500) admit()
      else close(EXPIRED)
    }
    ready.value = true
  }

  async function signIn(id: string, password: string) {
    notice.value = ''
    await auth.login({ emailOrUsername: id, password })
    admit()
  }

  function signOut() {
    close('')
    visitor.value = null
  }

  return { ready, open, notice, visitor, signal, close, start, signIn, signOut }
})

/**
 * La session du backoffice : celle du site, réservée aux administrateurs. Le
 * backoffice ne fait que masquer, c'est l'API qui protège.
 */
export function useAdminSession() {
  const store = useSessionStore()
  const { ready, open, notice, visitor } = storeToRefs(store)
  const { start, signIn, signOut } = store
  return { ready, open, notice, visitor, start, signIn, signOut }
}

/**
 * Suit les refus de l'API pendant la visite. À appeler une fois, au démarrage.
 *
 * Les demandes suivent leur session : annulées quand elle se ferme, et retenues
 * tant qu'aucune n'est ouverte. Celles de `/auth/` y échappent : elles l'ouvrent.
 * Une écriture annulée a pu aboutir : son écran doit laisser réessayer, sans
 * annoncer de succès.
 *
 * Le client commun a déjà oublié la session sur un 401. Sans session ouverte il
 * n'y a rien à fermer : un mauvais mot de passe rend aussi un 401.
 */
export function watchRefusals() {
  apiClient.interceptors.request.use((config) => {
    if (config.url?.startsWith('/auth/')) return config
    const session = useSessionStore()
    if (!session.open) throw new CanceledError('Session fermée', config)
    const signals = [session.signal(), config.signal as AbortSignal | undefined]
    config.signal = AbortSignal.any(signals.filter((signal) => signal !== undefined))
    return config
  })
  apiClient.interceptors.response.use(undefined, (error: unknown) => {
    const session = useSessionStore()
    if (session.open && axios.isAxiosError<{ code?: unknown } | undefined>(error)) {
      const { status, data } = error.response ?? {}
      if (status === 401) session.close(EXPIRED)
      if (status === 403 && data?.code === ADMIN_REQUIRED) session.close(REFUSED)
    }
    return Promise.reject(error)
  })
}
