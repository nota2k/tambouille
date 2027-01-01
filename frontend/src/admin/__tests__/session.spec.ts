import { flushPromises } from '@vue/test-utils'
import { AxiosError, isCancel } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, onUnmounted, ref } from 'vue'
import { anAccount, api, deferred, failure } from '@/__tests__/harness'
import { apiClient } from '@/api/client'
import { siteUrl } from '../siteUrl'
import { showToast } from '../useToast'
import { anAdmin, mountAdmin, useAdminHarness } from './harness'

useAdminHarness()

const LOGIN = 'POST /auth/login'
const REFUSED = "Ce compte n'a pas accès au backoffice."
const EXPIRED = 'Ta session a expiré.'

const sessionOf = (user = anAdmin()) => ({ accessToken: 'neuf', user })
const adminRequired = () =>
  failure(403, 'Réservé aux administrateurs', { statusCode: 403, code: 'admin_required' })

/** Une fiche à remplir, qui compte ses démontages et appelle l'API à la demande. */
function aForm() {
  const unmounted = vi.fn()
  const view = defineComponent({
    setup() {
      onUnmounted(unmounted)
      const text = ref('')
      const save = () => apiClient.patch('/admin/mixes/m1', { title: text.value }).catch(() => {})
      return { text, save }
    },
    template: '<input id="title" v-model="text"><button @click="save">Enregistrer</button>',
  })
  return { view, unmounted }
}

/** Ouvre la fiche, y tape un titre, et l'envoie à une API qui refuse. */
async function typeThenFail(refusal: unknown) {
  const form = aForm()
  const admin = await mountAdmin('/mix/m1', { views: { mix: form.view } })
  const title = () => admin.wrapper.get<HTMLInputElement>('#title')
  await title().setValue('Titre en cours')
  title().element.focus()
  api.on('PATCH /admin/mixes/m1', refusal)
  await admin.click('Enregistrer')
  return { ...admin, ...form, title }
}

describe('La connexion au backoffice', () => {
  it('se montre sans session, et n’appelle aucune route d’administration', async () => {
    const { wrapper, login } = await mountAdmin('/utilisateurs', { as: null })
    expect(login().text()).toContain('Connexion')
    expect(wrapper.find('nav').exists()).toBe(false)
    expect(api.calls).toHaveLength(0)
    expect(document.activeElement).toBe(login().get('input[type="text"]').element)
  })

  it('n’offre que le mot de passe, et mène au site pour en changer', async () => {
    const { login } = await mountAdmin('/', { as: null })
    const links = login().findAll('a')
    expect(links.map((a) => a.attributes('href'))).toEqual([
      'https://site.test/mot-de-passe-oublie',
    ])
    expect(links[0]!.text()).toContain('Mot de passe oublié')
    expect(links[0]!.attributes('target')).toBe('_blank')
    expect(login().findAll('button')).toHaveLength(1)
  })

  it('dit pourquoi un mot de passe est refusé, et reste là', async () => {
    api.on(LOGIN, failure(401, 'Identifiants invalides'))
    const { login, signIn, auth } = await mountAdmin('/', { as: null })
    await signIn()
    expect(login().get('[role="alert"]').text()).toBe('Identifiants invalides')
    expect(auth.accessToken).toBeNull()
  })

  it('se dit en panne quand le serveur ne répond pas', async () => {
    api.on(LOGIN, () => Promise.reject(new AxiosError('Network Error')))
    const { login, signIn } = await mountAdmin('/', { as: null })
    await signIn()
    expect(login().get('[role="alert"]').text()).toContain('La connexion a échoué.')
  })

  it('refuse un compte ordinaire, sans garder de session', async () => {
    api.on(LOGIN, sessionOf(anAccount()))
    const { wrapper, login, signIn, auth } = await mountAdmin('/', { as: null })
    await signIn()
    expect(login().get('[role="alert"]').text()).toBe(REFUSED)
    expect(auth.accessToken).toBeNull()
    expect(wrapper.find('main h1').exists()).toBe(false)
  })

  it('ouvre la page demandée à un administrateur', async () => {
    api.on(LOGIN, sessionOf())
    const { wrapper, login, signIn, route } = await mountAdmin('/mix?q=want', { as: null })
    await signIn(' nota2k ')
    expect(api.last(LOGIN).body).toEqual({ emailOrUsername: 'nota2k', password: 'secret' })
    expect(login().exists()).toBe(false)
    expect(route().fullPath).toBe('/mix?q=want')
    expect(wrapper.get('main h1').text()).toBe('Mixs')
    expect(document.activeElement).toBe(wrapper.get('main').element)
  })

  it('n’envoie qu’une demande pour deux validations', async () => {
    const reply = deferred<unknown>()
    api.on(LOGIN, () => reply.promise)
    const { login, signIn } = await mountAdmin('/', { as: null })
    await signIn()
    await login().get('form').trigger('submit')
    expect(api.to(LOGIN)).toHaveLength(1)
    reply.resolve(sessionOf())
    await flushPromises()
    expect(login().exists()).toBe(false)
  })

  it('se rouvre si le navigateur la ferme malgré tout', async () => {
    const { login } = await mountAdmin('/', { as: null })
    const dialog = login().element as HTMLDialogElement
    dialog.close()
    await nextTick()
    expect(dialog.open).toBe(true)
  })
})

describe('Une session gardée, au démarrage', () => {
  it('ne montre rien avant d’être vérifiée', async () => {
    const me = deferred<unknown>()
    const { wrapper, login } = await mountAdmin('/', { me: () => me.promise })
    expect(login().exists()).toBe(false)
    expect(wrapper.find('nav').exists()).toBe(false)
    me.resolve(anAdmin())
    await flushPromises()
    expect(wrapper.find('nav').exists()).toBe(true)
  })

  it('est refusée si le droit a été retiré', async () => {
    const { login, auth } = await mountAdmin('/', { me: anAdmin({ isAdmin: false }) })
    expect(login().get('[role="alert"]').text()).toBe(REFUSED)
    expect(auth.accessToken).toBeNull()
  })

  it('se dit expirée quand l’API ne la reconnaît plus', async () => {
    const { login } = await mountAdmin('/', { me: failure(401) })
    expect(login().get('[role="alert"]').text()).toBe(EXPIRED)
  })

  it.each([
    ['le réseau manque', () => Promise.reject(new AxiosError('Network Error'))],
    ['l’API est en panne', failure(503)],
  ])('reste ouverte quand %s', async (_case, me) => {
    const { login, auth, wrapper } = await mountAdmin('/', { me })
    expect(login().exists()).toBe(false)
    expect(wrapper.find('nav').exists()).toBe(true)
    expect(auth.accessToken).toBe('jeton')
  })

  it.each([403, 404, 429])('se ferme quand l’API la refuse par un %i', async (status) => {
    const { login, auth } = await mountAdmin('/', { me: failure(status) })
    expect(login().get('[role="alert"]').text()).toBe(EXPIRED)
    expect(auth.accessToken).toBeNull()
  })
})

describe('Une session fermée pendant la visite', () => {
  it('recouvre la page sans perdre la saisie', async () => {
    const { wrapper, login, signIn, title, unmounted } = await typeThenFail(failure(401))
    expect(login().get('[role="alert"]').text()).toBe(EXPIRED)
    // Cachée par `display: none` : ni clavier, ni lecteur d'écran.
    expect(wrapper.get('main').isVisible()).toBe(false)
    expect(wrapper.get('nav').isVisible()).toBe(false)
    expect(document.activeElement).toBe(login().get('input[type="text"]').element)

    api.on(LOGIN, sessionOf())
    await signIn()
    expect(login().exists()).toBe(false)
    expect(wrapper.get('main').isVisible()).toBe(true)
    expect(title().element.value).toBe('Titre en cours')
    expect(document.activeElement).toBe(title().element)
    expect(unmounted).not.toHaveBeenCalled()
  })

  it('garde la saisie après un mot de passe refusé', async () => {
    const { login, signIn, title } = await typeThenFail(failure(401))
    api.on(LOGIN, failure(401, 'Identifiants invalides'))
    await signIn()
    expect(login().get('[role="alert"]').text()).toBe('Identifiants invalides')
    api.on(LOGIN, sessionOf())
    await signIn()
    expect(title().element.value).toBe('Titre en cours')
  })

  it('ne montre pas la saisie à une autre personne', async () => {
    const { wrapper, signIn, title, unmounted, route } = await typeThenFail(failure(401))
    api.on(LOGIN, sessionOf(anAdmin({ id: 'a2', username: 'pierrot' })))
    await signIn('pierrot')
    expect(unmounted).toHaveBeenCalledOnce()
    expect(title().element.value).toBe('')
    expect(route().path).toBe('/mix/m1')
    expect(wrapper.get('header').text()).toContain('pierrot')
  })

  it('ne change pas de page sous la connexion', async () => {
    const { router, route, signIn, unmounted } = await typeThenFail(failure(401))
    await router.push('/utilisateurs')
    expect(route().path).toBe('/mix/m1')
    expect(unmounted).not.toHaveBeenCalled()

    api.on(LOGIN, sessionOf())
    await signIn()
    await router.push('/utilisateurs')
    expect(route().path).toBe('/utilisateurs')
  })

  it.each([
    ['401', '/admin/stats', failure(401)],
    ['retrait du droit', '/admin/stats', adminRequired()],
    ['401 du reste de l’API', '/mixes/tags', failure(401)],
  ])('ne ferme pas la suivante sur un %s en retard', async (_case, url, refusal) => {
    const { login, signIn, auth } = await mountAdmin('/')
    const late = deferred<unknown>()
    api.on(`GET ${url}`, () => late.promise).on('GET /admin/users', failure(401))
    const slow = apiClient.get(url).catch((error: unknown) => error)
    await apiClient.get('/admin/users').catch(() => {})
    await nextTick()
    api.on(LOGIN, sessionOf())
    await signIn()

    late.resolve(refusal)
    expect(isCancel(await slow)).toBe(true)
    await nextTick()
    expect(login().exists()).toBe(false)
    expect(auth.accessToken).toBe('neuf')
  })

  it.each(['/admin/stats', '/mixes/tags'])(
    'ne laisse pas partir de demande à %s avant la reconnexion',
    async (url) => {
      const { signIn } = await typeThenFail(failure(401))
      api.on(`GET ${url}`, { ok: true })
      const refused = await apiClient.get(url).catch((error: unknown) => error)
      expect(isCancel(refused)).toBe(true)
      expect(api.to(`GET ${url}`)).toHaveLength(0)

      api.on(LOGIN, sessionOf())
      await signIn()
      expect((await apiClient.get(url)).data).toEqual({ ok: true })
    },
  )

  it('suit le retrait du droit', async () => {
    const { login, auth } = await typeThenFail(adminRequired())
    expect(login().get('[role="alert"]').text()).toBe(REFUSED)
    expect(auth.accessToken).toBeNull()
  })

  it.each([
    ['refus ordinaire', failure(403, 'Un administrateur ne se supprime pas')],
    ['panne', failure(500)],
  ])('ne suit pas un %s', async (_case, refusal) => {
    const { login, auth } = await typeThenFail(refusal)
    expect(login().exists()).toBe(false)
    expect(auth.accessToken).toBe('jeton')
  })
})

describe('Le cadre', () => {
  it('ferme la session et démonte la page par « Quitter »', async () => {
    const form = aForm()
    const { wrapper, click, login, auth } = await mountAdmin('/mix/m1', {
      views: { mix: form.view },
    })
    await click('Quitter')
    expect(login().get('[role="alert"]').text()).toBe('')
    expect(auth.accessToken).toBeNull()
    expect(form.unmounted).toHaveBeenCalledOnce()
    expect(wrapper.find('#title').exists()).toBe(false)
  })

  it('mène aux écrans, et aux fournées du site dans un nouvel onglet', async () => {
    const { wrapper } = await mountAdmin('/')
    const links = wrapper.findAll('nav a')
    expect(links.map((a) => a.attributes('href'))).toEqual([
      '/',
      '/utilisateurs',
      '/mix',
      'https://site.test/settings#fournees',
    ])
    expect(links[3]!.attributes('target')).toBe('_blank')
    expect(wrapper.get('header').text()).toContain('nota2k')
    expect(siteUrl('/mixes/x')).toBe('https://site.test/mixes/x')
  })

  it.each([
    ['/', 'Accueil', 'Accueil'],
    ['/utilisateurs?q=ne', 'Utilisateurs', 'Utilisateurs'],
    ['/utilisateurs/u1', 'Utilisateurs', 'Utilisateur'],
    ['/mix', 'Mixs', 'Mixs'],
    ['/mix/m1', 'Mixs', 'Mix'],
    ['/rien/ici', undefined, 'Page introuvable'],
  ])('situe %s', async (path, section, title) => {
    const { wrapper } = await mountAdmin(path)
    const current = wrapper.findAll('nav a[aria-current]').map((a) => a.text())
    expect(current).toEqual(section ? [section] : [])
    expect(document.title).toBe(`${title} — Tambouille backoffice`)
    expect(wrapper.findAll('main h1')).toHaveLength(1)
  })

  it('annonce un message, puis l’efface', async () => {
    const { wrapper } = await mountAdmin('/')
    vi.useFakeTimers()
    const status = () => wrapper.get('[role="status"]').text()
    showToast('Compte enregistré.')
    await nextTick()
    expect(status()).toBe('Compte enregistré.')
    vi.advanceTimersByTime(3000)
    showToast('Mix enregistré.')
    vi.advanceTimersByTime(3000)
    await nextTick()
    expect(status()).toBe('Mix enregistré.')
    vi.advanceTimersByTime(1500)
    await nextTick()
    expect(status()).toBe('')
  })
})
