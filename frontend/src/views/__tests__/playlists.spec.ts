import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import {
  aMix,
  anAccount,
  aPlaylist,
  api,
  aProfile,
  author,
  chooseFile,
  deferred,
  failure,
  mixPage,
  render,
  useHarness,
} from '@/__tests__/harness'
import PlaylistSelect from '@/components/PlaylistSelect.vue'
import type { Playlist } from '@/types'
import AboutView from '../AboutView.vue'
import DiscoverView from '../DiscoverView.vue'
import EditPlaylistView from '../EditPlaylistView.vue'
import MixDetailView from '../MixDetailView.vue'
import PlaylistDetailView from '../PlaylistDetailView.vue'
import UploadView from '../UploadView.vue'
import UserConnectionsView from '../UserConnectionsView.vue'
import UserPlaylistsView from '../UserPlaylistsView.vue'

useHarness()

const PLAYLIST = 'GET /playlists/by-slug/nelly/nuits-blanches'
const MIXES = 'GET /playlists/p1/mixes'
const AT = '/playlists/nelly/nuits-blanches'
const visitor = anAccount({ id: 'u9', username: 'ana' })
const source = { label: 'LYL Radio', url: 'https://lyl.live/show/nuits' }

/** Une émission : rangée par date, comme l'étaient les chaînes. */
const nuits = (over: Partial<Playlist> = {}) =>
  aPlaylist({ title: 'Nuits blanches', slug: 'nuits-blanches', order: 'date', ...over })

describe('PlaylistDetailView', () => {
  async function open(over: Partial<Playlist> = {}, options = {}) {
    api
      .on(PLAYLIST, nuits({ mixesCount: 30, followersCount: 1, ...over }))
      .on(MIXES, mixPage([aMix({ publishedAt: '2015-03-02T12:00:00.000Z' })], { totalPages: 2 }))
    return render(PlaylistDetailView, { at: AT, asPage: true, ...options })
  }

  const jsonLd = () =>
    JSON.parse(document.head.querySelector('script[type="application/ld+json"]')!.textContent!)

  it('montre une émission page par page, à ses dates de parution', async () => {
    const { wrapper, click } = await open({
      coverUrls: ['covers/n.webp'],
      description: 'La nuit',
    })
    expect(wrapper.get('h1').text()).toBe('Nuits blanches')
    expect(wrapper.text()).toContain('2 mars 2015')
    expect(wrapper.text()).not.toContain('Relaie')
    expect(wrapper.html()).toContain('/playlists/p1/rss')
    expect(jsonLd()).toMatchObject({ '@type': 'PodcastSeries' })
    await click('Suivant')
    expect(api.last(MIXES).params).toMatchObject({ page: 2 })
  })

  it('continue la lecture sur la page suivante', async () => {
    const { wrapper, player } = await open()
    await wrapper.get('[aria-label="Lire ce mix"]').trigger('click')
    while (player.nextMix) await player.advance()
    await flushPromises()
    await player.prepareNext()
    expect(api.last(MIXES).params).toMatchObject({ page: 2, limit: 25 })
  })

  it('ne saute pas une page quand on lance un mix avant qu’elle soit chargée', async () => {
    const { wrapper, player, click } = await open()
    const late = deferred<unknown>()
    api.on(MIXES, () => late.promise)
    await click('Suivant')
    const shown = api.to(MIXES).length
    await wrapper.get('[aria-label="Lire ce mix"]').trigger('click')
    while (player.queue.length) player.queue.shift()
    void player.prepareNext()
    await flushPromises()
    expect(
      api
        .to(MIXES)
        .slice(shown)
        .map(({ params }) => params!.page),
    ).toEqual([2])
  })

  it('décrit une sélection et ses morceaux aux moteurs', async () => {
    api
      .on(PLAYLIST, nuits({ order: 'manual', mixesCount: 2 }))
      .on(MIXES, mixPage([aMix(), aMix({ id: 'm2', artist: 'Ron Trent' })]))
    const { wrapper } = await render(PlaylistDetailView, { at: AT })
    expect(wrapper.text()).not.toContain('paru le')
    expect(jsonLd()).toMatchObject({
      '@type': 'MusicPlaylist',
      numTracks: 2,
      track: [{ byArtist: { name: 'Nelly' } }, { byArtist: { name: 'Ron Trent' } }],
    })
  })

  it('mène l’adresse par identifiant à la nouvelle, sans tout redemander', async () => {
    api.on('GET /playlists/p1', nuits()).on(MIXES, mixPage([aMix()]))
    // Sans `asPage` : dans l'application, les deux routes gardent la même vue montée.
    const { wrapper, route } = await render(PlaylistDetailView, { at: '/playlists/p1' })
    expect(route().fullPath).toBe(AT)
    expect(wrapper.get('h1').text()).toBe('Nuits blanches')
    expect(api.to(MIXES)).toHaveLength(1)
  })

  it('charge une autre playlist quand l’adresse change', async () => {
    const { wrapper, router } = await open()
    api
      .on('GET /playlists/by-slug/nils/aubes', aPlaylist({ id: 'p2', title: 'Aubes' }))
      .on('GET /playlists/p2/mixes', mixPage([]))
    await router.push('/playlists/nils/aubes')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Aubes')
  })

  it('cite la source à un visiteur sans compte, et le mène à la connexion s’il veut suivre', async () => {
    const { wrapper, click, route } = await open({ source })
    expect(wrapper.get(`a[href="${source.url}"]`).text()).toBe('LYL Radio')
    expect(wrapper.text()).not.toContain('Modifier cette playlist')
    expect(wrapper.find('[title="Retirer de la playlist"]').exists()).toBe(false)
    await click('Suivre')
    expect(route().name).toBe('login')
  })

  it('suit, et revient en arrière si le serveur refuse', async () => {
    const { wrapper, click } = await open({}, { as: visitor })
    api.on('POST /playlists/p1/follow', {}).on('DELETE /playlists/p1/follow', failure(500))
    await click('Suivre')
    expect(wrapper.text()).toContain('2 abonnés')
    await click('Suivie')
    expect(api.to('DELETE /playlists/p1/follow')).toHaveLength(1)
    expect(wrapper.text()).toContain('2 abonnés')
  })

  it('propose au titulaire de modifier, pas de suivre', async () => {
    api.on(PLAYLIST, nuits()).on(MIXES, mixPage([]))
    const { wrapper, button } = await render(PlaylistDetailView, { at: AT, as: anAccount() })
    expect(button('Modifier cette playlist').attributes('href')).toBe(`${AT}/edit`)
    expect(wrapper.text()).toContain('Remplis-la avec « Ajouter un mix »')
    expect(wrapper.text()).not.toContain('Suivre')
  })

  it('retire un mix, et le remet à sa place si le serveur refuse', async () => {
    api
      .on(PLAYLIST, nuits({ mixesCount: 2 }))
      .on(MIXES, mixPage([aMix(), aMix({ id: 'm2', title: 'Deux' })]))
    const { wrapper } = await render(PlaylistDetailView, { at: AT, as: anAccount() })
    const titles = () => wrapper.findAll('h3').map((h) => h.text())
    const removeFirst = async () => {
      await wrapper.get('button[title="Retirer de la playlist"]').trigger('click')
      await flushPromises()
    }
    api.on('DELETE /playlists/p1/mixes/m1', failure(500))
    await removeFirst()
    expect(titles()).toEqual(['Fond de casserole', 'Deux'])

    api.on('DELETE /playlists/p1/mixes/m1', {})
    await removeFirst()
    expect(titles()).toEqual(['Deux'])
    expect(wrapper.text()).toContain('1 mix')
  })

  it('dit qu’une playlist n’existe pas, et la cache aux moteurs', async () => {
    const { wrapper } = await render(PlaylistDetailView, { at: AT })
    expect(wrapper.text()).toContain("Cette playlist n'existe pas")
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'noindex',
    )
  })
})

describe('ajouter un mix depuis la playlist', () => {
  const FIELD = '#playlist-add-mix'
  const found = aMix({ id: 'm7', title: 'Aubes', coverUrl: 'covers/a.webp' })

  async function open(over: Partial<Playlist> = {}) {
    api
      .on(PLAYLIST, nuits({ order: 'manual', mixesCount: 2, ...over }))
      .on(MIXES, mixPage([aMix(), aMix({ id: 'm2', title: 'Deux' })]))
    const view = await render(PlaylistDetailView, { at: AT, as: anAccount(), asPage: true })
    await view.click('Ajouter un mix')
    vi.useFakeTimers()
    const search = async (q: string) => {
      await view.wrapper.get(FIELD).setValue(q)
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
    }
    return { ...view, search }
  }

  it('n’est pas proposé à un visiteur', async () => {
    api.on(PLAYLIST, nuits()).on(MIXES, mixPage([aMix()]))
    const { wrapper } = await render(PlaylistDetailView, { at: AT, as: visitor })
    expect(wrapper.text()).not.toContain('Ajouter un mix')
  })

  it('cherche un mix du site, l’ajoute, et remet la page à jour', async () => {
    const { wrapper, click, search } = await open()
    expect(document.activeElement?.id).toBe('playlist-add-mix')
    await search('a')
    expect(api.to('GET /mixes')).toHaveLength(0)

    api.on('GET /mixes', mixPage([found]))
    await search(' aubes ')
    expect(api.last('GET /mixes').params).toMatchObject({ q: 'aubes' })

    await click('Ajouter « Aubes »')
    expect(wrapper.get('[role="alert"]').text()).not.toBe('')

    api
      .on('POST /playlists/p1/mixes', {})
      .on('GET /playlists/p1', nuits({ order: 'manual', mixesCount: 3 }))
      .on(MIXES, mixPage([aMix(), found]))
    await click('Ajouter « Aubes »')
    expect(api.last('POST /playlists/p1/mixes').body).toEqual({ mixId: 'm7' })
    expect(wrapper.get('[role="status"]').text()).toBe('« Aubes » est dans la playlist')
    expect(wrapper.text()).toContain('3 mix')
    expect(wrapper.findAll('h3').map((h) => h.text())).toContain('Aubes')

    const calls = api.to('POST /playlists/p1/mixes').length
    await click('« Aubes » est ajouté')
    expect(api.to('POST /playlists/p1/mixes')).toHaveLength(calls)
  })

  it('dit quand rien n’est trouvé, et quand la recherche échoue', async () => {
    const { wrapper, search } = await open()
    api.on('GET /mixes', mixPage([]))
    await search('zzz')
    expect(wrapper.text()).toContain('Aucun mix trouvé')
    api.on('GET /mixes', failure(500))
    await search('zzzz')
    expect(wrapper.text()).not.toContain('Aucun mix trouvé')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
  })

  it('garde la réponse à la dernière recherche, même si une autre arrive après', async () => {
    const { wrapper, search } = await open()
    const slow = deferred<unknown>()
    api.on('GET /mixes', ({ params }: { params: { q: string } }) =>
      params.q === 'lent' ? slow.promise : mixPage([found]),
    )
    await search('lent')
    await search('aubes')
    slow.resolve(mixPage([aMix({ id: 'm8', title: 'Trop tard' })]))
    await flushPromises()
    expect(wrapper.text()).toContain('Aubes')
    expect(wrapper.text()).not.toContain('Trop tard')
  })

  it('se ferme à Échap, et cède la place au changement d’ordre', async () => {
    const { wrapper, click } = await open()
    await wrapper.get(FIELD).trigger('keydown', { key: 'Escape' })
    expect(wrapper.find(FIELD).exists()).toBe(false)

    await click('Ajouter un mix')
    await click("Changer l'ordre")
    expect(wrapper.find(FIELD).exists()).toBe(false)
    await click('Ajouter un mix')
    expect(wrapper.find(FIELD).exists()).toBe(true)
    expect(wrapper.find('[aria-label="Changer l\'ordre"]').exists()).toBe(false)
  })

  it('mène au dépôt, la playlist déjà choisie', async () => {
    const { button } = await open()
    const href = button('Déposer un nouveau mix').attributes('href')!
    expect(href).toBe('/upload?playlist=p1')

    api.on('GET /playlists/me', [{ id: 'p1', title: 'Nuits blanches', slug: 'nuits-blanches' }])
    const own = await render(UploadView, { at: href, as: anAccount() })
    expect(own.wrapper.getComponent(PlaylistSelect).props('modelValue')).toBe('p1')

    // Celle d'un autre compte serait refusée à l'envoi, une fois le formulaire rempli.
    const other = await render(UploadView, { at: '/upload?playlist=p9', as: anAccount() })
    expect(other.wrapper.getComponent(PlaylistSelect).props('modelValue')).toBe('')
  })
})

describe('changer l’ordre', () => {
  const mix = (id: string) => aMix({ id, title: id.toUpperCase() })
  const titles = (wrapper: VueWrapper) =>
    wrapper.findAll('ol .font-bold').map((title) => title.text())

  /** Deux pages, pour que la liste à ranger dépasse ce que montre la page. */
  async function open() {
    api
      .on(PLAYLIST, nuits({ order: 'manual', mixesCount: 3 }))
      .on(MIXES, ({ params }: { params: { page: number; limit: number } }) =>
        params.page === 1
          ? mixPage([mix('a'), mix('b')], { totalPages: 2 })
          : mixPage([mix('c')], { totalPages: 2 }),
      )
    const view = await render(PlaylistDetailView, { at: AT, as: anAccount() })
    await view.click("Changer l'ordre")
    return view
  }

  it('ne se propose ni par date, ni à un visiteur', async () => {
    api.on(PLAYLIST, nuits({ mixesCount: 2 })).on(MIXES, mixPage([mix('a'), mix('b')]))
    const byDate = await render(PlaylistDetailView, { at: AT, as: anAccount() })
    expect(byDate.wrapper.text()).not.toContain("Changer l'ordre")
    api.on(PLAYLIST, nuits({ order: 'manual', mixesCount: 2 }))
    const other = await render(PlaylistDetailView, { at: AT, as: visitor })
    expect(other.wrapper.text()).not.toContain("Changer l'ordre")
  })

  it('se fait aux boutons, sur toute la liste, en gardant le focus', async () => {
    const { wrapper, click } = await open()
    expect(titles(wrapper)).toEqual(['A', 'B', 'C'])

    api.on('PUT /playlists/p1/mixes/c/position', {})
    await click('Placer « C » plus haut')
    expect(titles(wrapper)).toEqual(['A', 'C', 'B'])
    expect(api.last('PUT /playlists/p1/mixes/c/position').body).toEqual({ before: 'b' })
    expect(wrapper.get('[role="status"]').text()).toBe('« C » est en position 2 sur 3')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Placer « C » plus haut')

    // Arrivé en tête, le bouton s'éteint : le focus passe à l'autre sens.
    await click('Placer « C » plus haut')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Placer « C » plus bas')

    api.on('PUT /playlists/p1/mixes/a/position', {})
    await click('Placer « A » à la fin')
    expect(titles(wrapper)).toEqual(['C', 'B', 'A'])
    expect(api.last('PUT /playlists/p1/mixes/a/position').body).toEqual({ before: null })

    await click('Terminé')
    expect(wrapper.find('ol').exists()).toBe(false)
    expect(api.last(MIXES).params).toMatchObject({ page: 1, limit: 25 })
  })

  it('se fait en glissant, et s’annule si la ligne est lâchée ailleurs', async () => {
    const { wrapper } = await open()
    const row = (id: string) => wrapper.get(`[data-mix="${id}"]`)
    api.on('PUT /playlists/p1/mixes/a/position', {})

    await row('a').trigger('dragstart')
    await row('c').trigger('dragover')
    expect(titles(wrapper)).toEqual(['B', 'C', 'A'])
    await row('a').trigger('dragend')
    expect(titles(wrapper)).toEqual(['A', 'B', 'C'])
    expect(api.to('PUT /playlists/p1/mixes/a/position')).toHaveLength(0)

    await row('a').trigger('dragstart')
    await row('b').trigger('dragover')
    await wrapper.get('ol').trigger('drop')
    await row('a').trigger('dragend')
    await flushPromises()
    expect(titles(wrapper)).toEqual(['B', 'A', 'C'])
    expect(api.last('PUT /playlists/p1/mixes/a/position').body).toEqual({ before: 'c' })
  })

  it('reprend l’ordre du serveur quand il refuse, et le dit', async () => {
    const { wrapper, click } = await open()
    await click('Placer « A » plus bas')
    expect(titles(wrapper)).toEqual(['A', 'B', 'C'])
    expect(wrapper.get('[role="alert"]').text()).not.toBe('')
  })

  it('dit quand la liste ne se charge pas', async () => {
    const { wrapper, click } = await open()
    await click('Terminé')
    api.on(MIXES, failure(500))
    await click("Changer l'ordre")
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
  })
})

describe('EditPlaylistView', () => {
  async function edit(over = {}, as = anAccount()) {
    api.on(PLAYLIST, nuits({ description: 'La nuit', ...over }))
    return render(EditPlaylistView, { at: `${AT}/edit`, as, asPage: true })
  }

  it('crée une playlist et y mène', async () => {
    const { wrapper, submit, route } = await render(EditPlaylistView, {
      at: '/playlists/nouvelle',
      as: anAccount(),
      asPage: true,
    })
    await submit()
    expect(api.calls).toHaveLength(0)

    await wrapper.get('#playlist-title').setValue(' Nuits blanches ')
    await wrapper.get('[value="date"]').setValue()
    api.on('POST /playlists', failure(400, 'Titre refusé'))
    await submit()
    expect(wrapper.text()).toContain('Titre refusé')

    api.on('POST /playlists', nuits())
    await submit()
    expect(api.last('POST /playlists').body).toEqual({
      title: 'Nuits blanches',
      description: '',
      order: 'date',
    })
    expect(route().fullPath).toBe(AT)
  })

  it('modifie le titre et la pochette sans changer d’adresse', async () => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL() {} }),
    )
    const { wrapper, submit, route } = await edit()
    expect(wrapper.text()).toContain(AT)
    await chooseFile(wrapper.get('#playlist-cover'), new File(['a'], 'a.png'))
    await wrapper.get('#playlist-title').setValue('Aubes')
    api.on('PATCH /playlists/p1', {})
    await submit()
    const body = api.last('PATCH /playlists/p1').body as FormData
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
    await wrapper.get('#playlist-title').setValue('En cours')
    await submit('form:not(#playlist-form)')
    expect(api.to('PUT /playlists/p1/source')).toHaveLength(0)

    await wrapper.get('#playlist-source').setValue('http://lyl.live')
    await submit('form:not(#playlist-form)')
    expect(wrapper.text()).toContain('doit commencer par https://')
    expect(api.to('PUT /playlists/p1/source')).toHaveLength(0)

    await wrapper.get('#playlist-source').setValue(source.url)
    api.on('PUT /playlists/p1/source', failure(400, 'Il faut une liste d’épisodes'))
    await submit('form:not(#playlist-form)')
    expect(wrapper.text()).toContain('Il faut une liste d’épisodes')

    api.on('PUT /playlists/p1/source', {}).on(PLAYLIST, nuits({ source }))
    await submit('form:not(#playlist-form)')
    expect(api.last('PUT /playlists/p1/source').body).toEqual({ url: source.url })
    expect(wrapper.text()).toContain('LYL Radio')
    expect((wrapper.get('#playlist-title').element as HTMLInputElement).value).toBe('En cours')
  })

  it('montre la dernière erreur au titulaire, et délie', async () => {
    const { wrapper, click } = await edit({
      source: { ...source, fetchedAt: '2026-12-31T18:00:00.000Z', lastError: 'Adresse muette' },
    })
    expect(wrapper.text()).toContain('Dernière relecture en échec : Adresse muette')
    expect(wrapper.text()).toContain('31 décembre 2026')
    api.on('DELETE /playlists/p1/source', {}).on(PLAYLIST, nuits())
    await click('Délier')
    expect(wrapper.find('#playlist-source').exists()).toBe(true)
  })

  it('prévient avant de perdre un ordre choisi, à la main ou par une source', async () => {
    const { wrapper } = await edit({ order: 'manual', mixesCount: 2 })
    expect(wrapper.text()).toContain('Relier une source range la playlist par date')
    expect(wrapper.text()).not.toContain('En enregistrant, tu perdras')
    await wrapper.get('[value="date"]').setValue()
    expect(wrapper.text()).toContain('En enregistrant, tu perdras')
  })

  it('passe par date en reliant une source, et y reste tant qu’elle l’est', async () => {
    const { wrapper, submit } = await edit({ order: 'manual' })
    await wrapper.get('#playlist-source').setValue(source.url)
    api.on('PUT /playlists/p1/source', {}).on(PLAYLIST, nuits({ source }))
    await submit('form:not(#playlist-form)')
    const manual = wrapper.get<HTMLInputElement>('[value="manual"]').element
    expect(manual.disabled).toBe(true)
    expect(wrapper.get<HTMLInputElement>('[value="date"]').element.checked).toBe(true)
  })

  it('ne supprime qu’après confirmation', async () => {
    const { wrapper, click, route } = await edit()
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    await click('Supprimer la playlist')
    expect(api.to('DELETE /playlists/p1')).toHaveLength(0)

    confirm.mockReturnValue(true)
    api.on('DELETE /playlists/p1', failure(500))
    await click('Supprimer la playlist')
    expect(wrapper.text()).toContain('n’a pas pu être supprimée')

    api.on('DELETE /playlists/p1', {})
    await click('Supprimer la playlist')
    expect(route().fullPath).toBe('/users/nelly')
  })

  it('dit qu’une playlist n’existe pas', async () => {
    const { wrapper } = await render(EditPlaylistView, { at: `${AT}/edit`, as: anAccount() })
    expect(wrapper.text()).toContain("Cette playlist n'existe pas")
  })
})

describe('la playlist d’un mix', () => {
  const playlist = { id: 'p1', title: 'Nuits blanches', slug: 'nuits-blanches' }
  const field = '[aria-label="Titre de la nouvelle playlist"]'

  it('se crée depuis le dépôt, sans quitter la page', async () => {
    api.on('GET /playlists/me', [])
    const { wrapper, click } = await render(UploadView, { at: '/upload', as: anAccount() })
    const select = wrapper.get<HTMLSelectElement>('#mix-playlist')
    await select.setValue('new')
    await flushPromises()
    const title = wrapper.get<HTMLInputElement>(field)
    // Sans cela, le mix partirait sans playlist et sans que rien ne le dise.
    expect(title.element.validationMessage).toContain('Crée cette playlist')
    await title.trigger('keydown', { key: 'Enter' })
    expect(api.to('POST /playlists')).toHaveLength(0)

    await title.setValue(' Nuits blanches ')
    api.on('POST /playlists', failure(400, 'Titre refusé'))
    await click('Créer')
    expect(wrapper.text()).toContain('Titre refusé')

    api.on('POST /playlists', nuits())
    await title.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.find(field).exists()).toBe(false)
    // Et non la valeur du `<select>` : happy-dom garde l'ancienne quand ses options changent.
    expect(wrapper.getComponent(PlaylistSelect).props('modelValue')).toBe('p1')
  })

  it('ne se crée plus dès qu’on choisit une autre option', async () => {
    api.on('GET /playlists/me', [playlist])
    const { wrapper } = await render(UploadView, { at: '/upload', as: anAccount() })
    const select = wrapper.get<HTMLSelectElement>('#mix-playlist')
    await select.setValue('new')
    await select.setValue('')
    expect(wrapper.find(field).exists()).toBe(false)
    expect(select.element.value).toBe('')
  })

  it('est citée sur la page du mix', async () => {
    api
      .on('GET /mixes/by-slug/nelly/fond-de-casserole', aMix({ playlist }))
      .on('GET /users/nelly', aProfile())
      .on('GET /mixes/m1/comments', { items: [] })
    const { button } = await render(MixDetailView, { at: '/mixes/nelly/fond-de-casserole' })
    expect(button('Nuits blanches').attributes('href')).toBe(AT)
  })

  it('suivie, est nommée là où elle amène un mix', async () => {
    const via = { id: 'p3', title: 'Trouvailles', slug: 'trouvailles', user: { username: 'nils' } }
    api
      .on('GET /mixes', mixPage([]))
      .on('GET /mixes/me/recent', mixPage([]))
      .on('GET /mixes/feed/following', { items: [{ ...aMix({ playlist }), via }] })
    const { wrapper, button } = await render(DiscoverView, { as: visitor })
    expect(wrapper.text()).toMatch(/ajouté à la playlist\s*Trouvailles/)
    expect(button('Trouvailles').attributes('href')).toBe('/playlists/nils/trouvailles')
  })
})

describe('les playlists d’un compte', () => {
  it('se créent depuis leur liste, par leur titulaire seulement', async () => {
    api.on('GET /users/nelly/playlists', { items: [], total: 0, totalPages: 1 })
    const at = '/users/nelly/playlists'
    const other = await render(UserPlaylistsView, { at, as: visitor })
    expect(other.wrapper.text()).not.toContain('Nouvelle playlist')
    const own = await render(UserPlaylistsView, { at, as: anAccount() })
    expect(own.button('+ Nouvelle playlist').attributes('href')).toBe('/playlists/nouvelle')
  })

  it('suivies s’ajoutent aux abonnements', async () => {
    api
      .on('GET /users/nelly/followers', { items: [], total: 0 })
      .on('GET /users/nelly/following', { items: [], total: 0 })
      .on('GET /users/nelly/followed-playlists', {
        items: [nuits({ user: author({ id: 'u3', displayName: 'Pierrot' }) })],
      })
    const { wrapper, router } = await render(UserConnectionsView, {
      at: '/users/nelly/following',
    })
    expect(wrapper.text()).toContain('Pierrot · 0 mix')
    await router.push('/users/nelly/followers')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Playlists suivies')
  })
})

it.each([
  ['/chaines/nelly/nuits-blanches', AT],
  ['/chaines/nelly/nuits-blanches/edit', `${AT}/edit`],
])('%s, l’adresse d’une ancienne chaîne, mène à la playlist', async (from, to) => {
  const { route } = await render(AboutView, { at: from })
  expect(route().fullPath).toBe(to)
})

it('dit à qui écrire pour ne plus être relayé', async () => {
  const { button } = await render(AboutView)
  expect(button('Écris-nous').attributes('href')).toMatch(/^mailto:/)
})
