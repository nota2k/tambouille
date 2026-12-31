import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import {
  aChannel,
  aMix,
  anAccount,
  api,
  aProfile,
  author,
  chooseFile,
  failure,
  mixPage,
  render,
  useHarness,
} from '@/__tests__/harness'
import AboutView from '../AboutView.vue'
import ChannelView from '../ChannelView.vue'
import EditChannelView from '../EditChannelView.vue'
import EditMixView from '../EditMixView.vue'
import MixDetailView from '../MixDetailView.vue'
import ProfileView from '../ProfileView.vue'
import UserConnectionsView from '../UserConnectionsView.vue'

useHarness()

const CHANNEL = 'GET /channels/by-slug/nelly/nuits-blanches'
const AT = '/chaines/nelly/nuits-blanches'
const visitor = anAccount({ id: 'u9', username: 'ana' })
const source = { label: 'LYL Radio', url: 'https://lyl.live/show/nuits' }

describe('ChannelView', () => {
  async function open(over = {}, options = {}) {
    api
      .on(CHANNEL, aChannel({ mixesCount: 30, followersCount: 1, ...over }))
      .on(
        'GET /channels/c1/mixes',
        mixPage([aMix({ publishedAt: '2015-03-02T12:00:00.000Z' })], { totalPages: 2 }),
      )
    return render(ChannelView, { at: AT, asPage: true, ...options })
  }

  it('montre les épisodes page par page, à leur date de parution', async () => {
    const { wrapper, click } = await open({ coverUrl: 'covers/n.webp', description: 'La nuit' })
    expect(wrapper.get('h1').text()).toBe('Nuits blanches')
    expect(wrapper.text()).toContain('2 mars 2015')
    expect(wrapper.text()).not.toContain('Relaie')
    expect(wrapper.html()).toContain('/channels/c1/rss')
    await click('Suivant')
    expect(api.last('GET /channels/c1/mixes').params).toMatchObject({ page: 2 })
  })

  it('cite la source à un visiteur sans compte, et le mène à la connexion s’il veut suivre', async () => {
    const { wrapper, click, route } = await open({ source })
    expect(wrapper.get(`a[href="${source.url}"]`).text()).toBe('LYL Radio')
    expect(wrapper.text()).not.toContain('Modifier cette chaîne')
    await click('Suivre')
    expect(route().name).toBe('login')
  })

  it('suit, et revient en arrière si le serveur refuse', async () => {
    const { wrapper, click } = await open({}, { as: visitor })
    api.on('POST /channels/c1/follow', {}).on('DELETE /channels/c1/follow', failure(500))
    await click('Suivre')
    expect(wrapper.text()).toContain('2 abonnés')
    await click('Suivie')
    expect(api.to('DELETE /channels/c1/follow')).toHaveLength(1)
    expect(wrapper.text()).toContain('2 abonnés')
  })

  it('propose au titulaire de modifier, pas de suivre', async () => {
    api.on(CHANNEL, aChannel()).on('GET /channels/c1/mixes', mixPage([]))
    const { wrapper, button } = await render(ChannelView, { at: AT, as: anAccount() })
    expect(button('Modifier cette chaîne').attributes('href')).toBe(`${AT}/edit`)
    expect(wrapper.text()).toContain('Choisis cette chaîne en déposant')
    expect(wrapper.text()).not.toContain('Suivre')
  })

  it('dit qu’une chaîne n’existe pas', async () => {
    const { wrapper } = await render(ChannelView, { at: AT })
    expect(wrapper.text()).toContain("Cette chaîne n'existe pas")
  })
})

describe('EditChannelView', () => {
  async function edit(over = {}, as = anAccount()) {
    api.on(CHANNEL, aChannel({ description: 'La nuit', ...over }))
    return render(EditChannelView, { at: `${AT}/edit`, as, asPage: true })
  }

  it('crée une chaîne et y mène', async () => {
    const { wrapper, submit, route } = await render(EditChannelView, {
      at: '/chaines/nouvelle',
      as: anAccount(),
      asPage: true,
    })
    await submit()
    expect(api.calls).toHaveLength(0)

    await wrapper.get('#channel-title').setValue(' Nuits blanches ')
    api.on('POST /channels', failure(400, 'Titre refusé'))
    await submit()
    expect(wrapper.text()).toContain('Titre refusé')

    api.on('POST /channels', aChannel())
    await submit()
    const body = api.last('POST /channels').body as FormData
    expect(body.get('title')).toBe('Nuits blanches')
    expect(body.has('cover')).toBe(false)
    expect(route().fullPath).toBe(AT)
  })

  it('modifie le titre et la pochette sans changer d’adresse', async () => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL() {} }),
    )
    const { wrapper, submit, route } = await edit()
    expect(wrapper.text()).toContain(AT)
    await chooseFile(wrapper.get('#channel-cover'), new File(['a'], 'a.png'))
    await wrapper.get('#channel-title').setValue('Aubes')
    api.on('PATCH /channels/c1', {})
    await submit()
    const body = api.last('PATCH /channels/c1').body as FormData
    expect(body.get('title')).toBe('Aubes')
    expect(body.get('description')).toBe('La nuit')
    expect(body.get('cover')).toBeTruthy()
    expect(route().fullPath).toBe(AT)
  })

  it('renvoie un autre compte vers la page publique', async () => {
    const { route } = await edit({}, visitor)
    expect(route().fullPath).toBe(AT)
  })

  it('dit pourquoi une source est refusée, puis la relie sans perdre la saisie', async () => {
    const { wrapper, submit } = await edit()
    await wrapper.get('#channel-title').setValue('En cours')
    await submit('form:not(#channel-form)')
    expect(api.to('PUT /channels/c1/source')).toHaveLength(0)

    await wrapper.get('#channel-source').setValue('http://lyl.live')
    await submit('form:not(#channel-form)')
    expect(wrapper.text()).toContain('doit commencer par https://')
    expect(api.to('PUT /channels/c1/source')).toHaveLength(0)

    await wrapper.get('#channel-source').setValue(source.url)
    api.on('PUT /channels/c1/source', failure(400, 'Il faut une liste d’épisodes'))
    await submit('form:not(#channel-form)')
    expect(wrapper.text()).toContain('Il faut une liste d’épisodes')

    api.on('PUT /channels/c1/source', {}).on(CHANNEL, aChannel({ source }))
    await submit('form:not(#channel-form)')
    expect(api.last('PUT /channels/c1/source').body).toEqual({ url: source.url })
    expect(wrapper.text()).toContain('LYL Radio')
    expect((wrapper.get('#channel-title').element as HTMLInputElement).value).toBe('En cours')
  })

  it('montre la dernière erreur au titulaire, et délie', async () => {
    const { wrapper, click } = await edit({
      source: { ...source, fetchedAt: '2026-12-31T18:00:00.000Z', lastError: 'Adresse muette' },
    })
    expect(wrapper.text()).toContain('Dernière relecture en échec : Adresse muette')
    expect(wrapper.text()).toContain('31 décembre 2026')
    api.on('DELETE /channels/c1/source', {}).on(CHANNEL, aChannel())
    await click('Délier')
    expect(wrapper.find('#channel-source').exists()).toBe(true)
  })

  it('ne supprime qu’après confirmation', async () => {
    const { wrapper, click, route } = await edit()
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    await click('Supprimer la chaîne')
    expect(api.to('DELETE /channels/c1')).toHaveLength(0)

    confirm.mockReturnValue(true)
    api.on('DELETE /channels/c1', failure(500))
    await click('Supprimer la chaîne')
    expect(wrapper.text()).toContain('n’a pas pu être supprimée')

    api.on('DELETE /channels/c1', {})
    await click('Supprimer la chaîne')
    expect(route().fullPath).toBe('/users/nelly')
  })

  it('dit qu’une chaîne n’existe pas', async () => {
    const { wrapper } = await render(EditChannelView, { at: `${AT}/edit`, as: anAccount() })
    expect(wrapper.text()).toContain("Cette chaîne n'existe pas")
  })
})

describe('la chaîne d’un mix', () => {
  const channel = { id: 'c1', title: 'Nuits blanches', slug: 'nuits-blanches' }
  const MIX = 'GET /mixes/by-slug/nelly/fond-de-casserole'

  it('se change et se retire depuis le formulaire du mix', async () => {
    api.on(MIX, aMix({ channel })).on('GET /channels/me', [channel]).on('PATCH /mixes/m1', {})
    const { wrapper, submit } = await render(EditMixView, {
      at: '/mixes/nelly/fond-de-casserole/edit',
      as: anAccount(),
      asPage: true,
    })
    const select = wrapper.get('#mix-channel')
    expect((select.element as HTMLSelectElement).value).toBe('c1')
    await select.setValue('')
    await submit()
    expect((api.last('PATCH /mixes/m1').body as FormData).get('channelId')).toBe('')
  })

  it('se crée depuis le formulaire, sans perdre la saisie', async () => {
    api.on(MIX, aMix()).on('GET /channels/me', []).on('PATCH /mixes/m1', {})
    const { wrapper, submit, click } = await render(EditMixView, {
      at: '/mixes/nelly/fond-de-casserole/edit',
      as: anAccount(),
      asPage: true,
    })
    await wrapper.get('input').setValue('Titre en cours')
    const select = wrapper.get<HTMLSelectElement>('#mix-channel')
    await select.setValue('new')
    await flushPromises()
    const field = wrapper.get<HTMLInputElement>('[aria-label="Titre de la nouvelle chaîne"]')
    expect(field.element.validationMessage).toContain('Crée cette chaîne')
    await field.trigger('keydown', { key: 'Enter' })
    expect(api.to('POST /channels')).toHaveLength(0)

    await field.setValue(' Nuits blanches ')
    api.on('POST /channels', failure(400, 'Titre refusé'))
    await click('Créer')
    expect(wrapper.text()).toContain('Titre refusé')

    api.on('POST /channels', aChannel())
    await field.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(field.element.isConnected).toBe(false)
    await submit()
    const body = api.last('PATCH /mixes/m1').body as FormData
    expect(body.get('channelId')).toBe('c1')
    expect(body.get('title')).toBe('Titre en cours')
  })

  it('ne se crée plus dès qu’on choisit une autre option', async () => {
    api.on(MIX, aMix({ channel })).on('GET /channels/me', [channel])
    const { wrapper } = await render(EditMixView, {
      at: '/mixes/nelly/fond-de-casserole/edit',
      as: anAccount(),
    })
    const select = wrapper.get<HTMLSelectElement>('#mix-channel')
    await select.setValue('new')
    await select.setValue('')
    expect(wrapper.find('[aria-label="Titre de la nouvelle chaîne"]').exists()).toBe(false)
    expect(select.element.value).toBe('')
  })

  it('est citée sur la page du mix', async () => {
    api
      .on(MIX, aMix({ channel }))
      .on('GET /users/nelly', aProfile())
      .on('GET /mixes/m1/comments', { items: [] })
    const { button } = await render(MixDetailView, { at: '/mixes/nelly/fond-de-casserole' })
    expect(button('Nuits blanches').attributes('href')).toBe(AT)
  })
})

describe('les chaînes d’un compte', () => {
  function serve() {
    api
      .on('GET /users/nelly', aProfile())
      .on('GET /users/nelly/followers', { items: [] })
      .on('GET /users/nelly/following', { items: [], total: 0 })
      .on('GET /users/nelly/playlists', { items: [], total: 0 })
      .on('GET /users/nelly/watched-sources', { sources: [], items: [] })
      .on('GET /mixes', mixPage([]))
      .on('GET /mixes/me/favorites', mixPage([]))
  }

  it('ont leur onglet sur le profil', async () => {
    serve()
    api.on('GET /users/nelly/channels', {
      items: [aChannel({ source, mixesCount: 77, isFollowing: true })],
      total: 30,
      totalPages: 2,
    })
    const { wrapper, click } = await render(ProfileView, { at: '/users/nelly', as: visitor })
    await click('Chaînes (30)')
    expect(wrapper.text()).toContain('77 mix · relaie LYL Radio')
    expect(wrapper.text()).toContain('Suivie')
    expect(wrapper.text()).not.toContain('Nouvelle chaîne')
    await click('Suivant')
    expect(api.last('GET /users/nelly/channels').params).toMatchObject({ page: 2 })
  })

  it('n’ont d’onglet vide que pour le titulaire', async () => {
    serve()
    const other = await render(ProfileView, { at: '/users/nelly', as: visitor })
    expect(other.wrapper.text()).not.toContain('Chaînes')
    const own = await render(ProfileView, { at: '/users/nelly', as: anAccount() })
    await own.click('Chaînes (0)')
    expect(own.button('+ Nouvelle chaîne').attributes('href')).toBe('/chaines/nouvelle')
  })

  it('suivies s’ajoutent aux abonnements', async () => {
    serve()
    api.on('GET /users/nelly/followed-channels', {
      items: [aChannel({ user: author({ id: 'u3', displayName: 'Pierrot' }) })],
    })
    const { wrapper, router } = await render(UserConnectionsView, {
      at: '/users/nelly/following',
    })
    expect(wrapper.text()).toContain('Pierrot · 0 mix')
    await router.push('/users/nelly/followers')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Chaînes suivies')
  })
})

it('dit à qui écrire pour ne plus être relayé', async () => {
  const { button } = await render(AboutView)
  expect(button('Écris-nous').attributes('href')).toMatch(/^mailto:/)
})
