import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { anAccount, api, render, setMatchMedia, useHarness } from '@/__tests__/harness'
import App from '@/App.vue'
import { useAuthStore } from '@/stores/auth'
import router from '../index'

useHarness()

/** Les gardes du vrai routeur ; les vues, chargées à la demande, ne sont pas montées. */
async function go(path: string, user?: ReturnType<typeof anAccount>) {
  const auth = useAuthStore()
  if (user) auth.setSession({ accessToken: 'jeton', user })
  await router.push(path)
  return router.currentRoute.value
}

describe('les gardes du routeur', () => {
  beforeEach(() => router.push('/a-propos'))

  it('demande une connexion, en gardant la page visée', async () => {
    expect(await go('/settings')).toMatchObject({
      name: 'login',
      query: { redirect: '/settings' },
    })
  })

  it('n’offre pas la connexion à qui est déjà connecté', async () => {
    expect((await go('/login', anAccount())).name).toBe('discover')
  })

  it('retient un compte sans pseudo, sauf sur les écrans qui le débloquent', async () => {
    const incomplete = anAccount({ username: null })
    expect((await go('/settings', incomplete)).name).toBe('choose-username')
    expect((await go('/reinitialiser-mot-de-passe')).name).toBe('reset-password')
    expect((await go('/auth/callback')).name).toBe('oidc-callback')
  })
})

describe('App', () => {
  beforeEach(() => setMatchMedia(true))
  const stubs = { RouterView: true }

  it('relit le compte à l’ouverture, et ferme une session périmée', async () => {
    api.on('GET /auth/me', anAccount({ displayName: 'À jour' }))
    const fresh = await render(App, { as: anAccount(), stubs })
    expect(fresh.auth.user?.displayName).toBe('À jour')
    expect(fresh.wrapper.find('header').exists()).toBe(true)
    expect(fresh.wrapper.find('footer').exists()).toBe(true)

    api.reset()
    const stale = await render(App, { as: anAccount(), stubs })
    expect(stale.auth.isAuthenticated).toBe(false)
  })

  it('retire tout le décor autour d’un lecteur intégré', async () => {
    const { wrapper } = await render(App, { at: '/embed/playlists/p1', stubs })
    expect(wrapper.find('header').exists()).toBe(false)
    expect(wrapper.find('footer').exists()).toBe(false)
  })

  it('se monte par `main.ts` dans la page', async () => {
    vi.resetModules()
    document.body.innerHTML = '<div id="app"></div>'
    window.history.replaceState(null, '', '/a-propos')
    await import('@/main')
    await flushPromises()
    await expect
      .poll(() => document.querySelector('#app main')?.textContent, { timeout: 5000 })
      .toContain('Un endroit pour déposer des mix')
  })
})
