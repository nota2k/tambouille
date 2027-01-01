import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach } from 'vitest'
import type { Component } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { anAccount, api, useHarness } from '@/__tests__/harness'
import { useAuthStore } from '@/stores/auth'
import type { AuthUser } from '@/types'
import AdminApp from '../AdminApp.vue'
import { createAdminRouter } from '../router'
import { watchRefusals } from '../useAdminSession'
import { clearToast } from '../useToast'

/**
 * De quoi monter le backoffice entier, comme le fait son `main.ts`. L'API
 * simulée et les données viennent du banc du site.
 */

// Une fois par fichier, comme au démarrage : le client d'API est partagé.
watchRefusals()

export function anAdmin(over: Partial<AuthUser> = {}): AuthUser {
  return anAccount({ id: 'a1', username: 'nota2k', displayName: 'Nota', isAdmin: true, ...over })
}

let wrappers: VueWrapper[] = []

interface MountOptions {
  /** Le compte de la session gardée par le navigateur ; `null` pour une visite sans session. */
  as?: AuthUser | null
  /** Ce que rend `/auth/me` au démarrage ; par défaut, ce même compte. */
  me?: unknown
  /** Des vues d'essai, par nom de route. */
  views?: Record<string, Component>
}

/** Ouvre le backoffice à cette adresse, par défaut avec une session d'administrateur. */
export async function mountAdmin(path: string, options: MountOptions = {}) {
  const { as = anAdmin(), me = as, views = {} } = options
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  if (as) auth.setSession({ accessToken: 'jeton', user: as })
  api.on('GET /auth/me', me)

  const router = createAdminRouter(createMemoryHistory())
  for (const [name, component] of Object.entries(views)) {
    const { path, meta } = router.getRoutes().find((route) => route.name === name)!
    router.addRoute({ path, name, meta, component })
  }
  await router.push(path)

  const wrapper = mount(AdminApp, {
    attachTo: document.body,
    global: { plugins: [pinia, router] },
  }) as VueWrapper
  wrappers.push(wrapper)
  await flushPromises()

  /** Le bouton (ou lien) dont le texte ou l'intitulé accessible est celui-ci. */
  const button = (label: string) => {
    const found = wrapper
      .findAll('button, a')
      .find((el) => el.text().trim() === label || el.attributes('aria-label') === label)
    if (!found) throw new Error(`Aucun bouton « ${label} » dans : ${wrapper.text()}`)
    return found
  }
  const click = async (label: string) => {
    await button(label).trigger('click')
    await flushPromises()
  }
  /** L'écran de connexion, absent tant que la session est ouverte. */
  const login = () => wrapper.find('dialog[aria-labelledby="login-title"]')
  /** Remplit l'écran de connexion et l'envoie. */
  const signIn = async (id = 'nota2k', password = 'secret') => {
    await login().get('input[type="text"]').setValue(id)
    await login().get('input[type="password"]').setValue(password)
    await login().get('form').trigger('submit')
    await flushPromises()
  }
  const route = () => router.currentRoute.value
  return { wrapper, router, route, auth, button, click, login, signIn }
}

/** À appeler en tête de fichier, à la place de `useHarness`. */
export function useAdminHarness() {
  useHarness()
  beforeEach(clearToast)
  afterEach(() => {
    for (const wrapper of wrappers) wrapper.unmount()
    wrappers = []
  })
}
