import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  anAccount,
  api,
  deferred,
  failure,
  render,
  setMatchMedia,
  useHarness,
} from '@/__tests__/harness'
import App from '@/App.vue'
import TraitsLateraux from '@/components/TraitsLateraux.vue'
import { reinitialiserPourTest, useTransitionDePage } from '@/composables/useTransitionDePage'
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

describe('les routes des administrateurs', () => {
  beforeEach(() => router.push('/a-propos'))

  const admin = () => anAccount({ isAdmin: true })

  it('demandent une connexion, en gardant la page visée', async () => {
    expect(await go('/settings/fournees/fo1')).toMatchObject({
      name: 'login',
      query: { redirect: '/settings/fournees/fo1' },
    })
  })

  it.each(['/settings/fournees/nouvelle', '/settings/fournees/fo1'])(
    'sont introuvables pour un compte ordinaire, à l’adresse demandée : %s',
    async (path) => {
      api.on('GET /auth/me', anAccount())
      expect(await go(path, anAccount())).toMatchObject({ name: 'not-found', fullPath: path })
    },
  )

  it('s’ouvrent à un administrateur, sans relire son compte', async () => {
    expect((await go('/settings/fournees/nouvelle', admin())).name).toBe('fournee-new')
    expect((await go('/settings/fournees/fo1')).name).toBe('fournee-edit')
    expect(api.to('GET /auth/me')).toHaveLength(0)
  })

  it('relisent le compte avant de refuser, le droit ayant pu être donné depuis', async () => {
    api.on('GET /auth/me', admin())
    // Une session d'avant cette version ne dit rien du droit.
    const stored = anAccount({ isAdmin: undefined })
    expect((await go('/settings/fournees/fo1', stored)).name).toBe('fournee-edit')
    expect(useAuthStore().user?.isAdmin).toBe(true)
  })

  it('refusent quand le compte ne peut pas être relu', async () => {
    api.on('GET /auth/me', failure(500))
    expect((await go('/settings/fournees/fo1', anAccount())).name).toBe('not-found')
  })

  it('demandent une connexion quand la session a expiré', async () => {
    api.on('GET /auth/me', failure(401))
    expect(await go('/settings/fournees/fo1', anAccount())).toMatchObject({
      name: 'login',
      query: { redirect: '/settings/fournees/fo1' },
    })
  })

  it('renvoient la liste à sa section des réglages', async () => {
    expect(await go('/settings/fournees', admin())).toMatchObject({
      name: 'settings',
      hash: '#fournees',
    })
  })
})

describe('une navigation refusée', () => {
  it('laisse la page, son titre et son écran tels quels', async () => {
    await router.push('/a-propos')
    reinitialiserPourTest()
    document.title = 'Une saisie en cours'
    const release = router.beforeEach(() => false)
    await router.push('/')
    release()
    expect(router.currentRoute.value.name).toBe('about')
    expect(document.title).toBe('Une saisie en cours')
    expect(useTransitionDePage().visible.value).toBe(false)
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

  it('retire les traits décoratifs de l’éditeur, qu’ils couvriraient', async () => {
    const as = anAccount({ isAdmin: true })
    api.on('GET /auth/me', as)
    const traits = async (at: string) =>
      (await render(App, { as, at, stubs })).wrapper.findComponent(TraitsLateraux).exists()
    expect(await traits('/settings')).toBe(true)
    expect(await traits('/settings/fournees/fo1')).toBe(false)
    expect(await traits('/settings/fournees/nouvelle')).toBe(false)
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

describe('la fournée demandée en avance', () => {
  /** Un routeur neuf : seule la première navigation de la visite est concernée. */
  async function arrive(path: string, user?: ReturnType<typeof anAccount>) {
    vi.resetModules()
    const harness = await import('@/__tests__/harness')
    const { createPinia, setActivePinia } = await import('pinia')
    const { useAuthStore } = await import('@/stores/auth')
    const { default: fresh } = await import('../index')
    setActivePinia(createPinia())
    if (user) useAuthStore().setSession({ accessToken: 'jeton', user })
    const asked = () => harness.api.to('GET /fournees/current').length
    return { router: fresh, asked, arrival: fresh.push(path) }
  }

  it.each(['/', '/?q=', '/#menu'])('part avant que l’accueil ne soit chargé : %s', async (path) => {
    const view = deferred<{ default: object }>()
    vi.doMock('@/views/DiscoverView.vue', () => view.promise)
    const { router, asked, arrival } = await arrive(path)
    await expect.poll(asked).toBe(1)
    expect(router.currentRoute.value.matched).toHaveLength(0)
    view.resolve({ default: { template: '<div />' } })
    await arrival
    vi.doUnmock('@/views/DiscoverView.vue')
    expect(router.currentRoute.value.name).toBe('discover')
    expect(asked()).toBe(1)
  })

  it.each([
    ['une recherche', '/?q=dub', undefined],
    ['une autre page', '/a-propos', undefined],
    ['un compte encore sans pseudo', '/', anAccount({ username: null })],
  ])('ne part pas pour %s', async (_case, path, user) => {
    const { asked, arrival } = await arrive(path, user)
    await arrival
    expect(asked()).toBe(0)
  })

  it('ne part pas en revenant à l’accueil : la page la demande elle-même', async () => {
    const { router, asked, arrival } = await arrive('/a-propos')
    await arrival
    await router.push('/')
    expect(asked()).toBe(0)
  })

  it('n’est demandée qu’une fois par l’application entière', async () => {
    vi.resetModules()
    const harness = await import('@/__tests__/harness')
    harness.api.on('GET /fournees/current', { fournee: harness.aFournee() })
    document.body.innerHTML = '<div id="app"></div>'
    window.history.replaceState(null, '', '/')
    await import('@/main')
    await expect
      .poll(() => document.querySelector('#app main')?.textContent, { timeout: 5000 })
      .toContain('Sous la neige')
    expect(harness.api.to('GET /fournees/current')).toHaveLength(1)
  })
})
