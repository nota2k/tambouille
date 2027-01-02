import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import {
  type ApiCall,
  aMix,
  anAccount,
  aPlaylist,
  api,
  author,
  failure,
  mixPage,
  render,
  useHarness,
} from '@/__tests__/harness'
import AboutView from '../AboutView.vue'
import CollectionView from '../CollectionView.vue'
import EmbedMixView from '../EmbedMixView.vue'
import EmbedPlaylistView from '../EmbedPlaylistView.vue'
import UserConnectionsView from '../UserConnectionsView.vue'
import UserPlaylistsView from '../UserPlaylistsView.vue'

useHarness()

describe('CollectionView', () => {
  const PLAYLISTS = 'GET /users/nelly/playlists'
  const FAVORITES = 'GET /mixes/me/favorites'
  const HISTORY = 'GET /mixes/me/recent'

  async function open() {
    api
      .on('GET /mixes', mixPage([aMix()], { total: 30, totalPages: 2 }))
      .on(FAVORITES, mixPage([aMix({ id: 'f', title: 'Chéri' })], { total: 4 }))
      .on(
        HISTORY,
        mixPage([aMix({ id: 'h', title: 'Hier soir', isListened: true })], {
          total: 60,
          totalPages: 3,
        }),
      )
      .on(PLAYLISTS, { items: [aPlaylist()], total: 3, totalPages: 2 })
      .on('GET /mixes/tags', ['dub'])
      .on('GET /users/nelly/followed-playlists', {
        items: [aPlaylist({ id: 'p2', title: 'Aubes', user: author({ displayName: 'Pierrot' }) })],
      })
    return render(CollectionView, { as: anAccount(), at: '/collection' })
  }

  it('compte et montre chaque onglet', async () => {
    const { wrapper, click } = await open()
    expect(wrapper.text()).toContain('Mix (30)')
    await click('Favoris (4)')
    expect(wrapper.text()).toContain('Chéri')
    await click('Playlists (3)')
    expect(wrapper.text()).toContain('Dimanche')
    expect(wrapper.text()).toMatch(/Playlists suivies.*Aubes.*Pierrot/)
    await click('Suivant')
    expect(api.last(PLAYLISTS).params).toMatchObject({ page: 2 })
  })

  it('filtre, trie et réinitialise en repartant de la première page', async () => {
    const { wrapper, click } = await open()
    const params = () => api.last('GET /mixes').params
    await click('Suivant')
    expect(params()).toMatchObject({ page: 2, username: 'nelly' })

    const [tag, sort] = wrapper.findAll('select')
    await tag!.setValue('dub')
    await sort!.setValue('oldest')
    await flushPromises()
    expect(params()).toMatchObject({ page: 1, tag: 'dub', sort: 'oldest' })

    vi.useFakeTimers()
    await wrapper.get('input').setValue(' acid ')
    await vi.advanceTimersByTimeAsync(300)
    expect(params()).toMatchObject({ q: 'acid' })

    await click('Réinitialiser')
    await vi.advanceTimersByTimeAsync(300)
    expect(params()).toEqual({
      page: 1,
      limit: expect.any(Number),
      sort: 'recent',
      username: 'nelly',
    })
  })

  it('se passe du filtre par tag s’il ne peut pas être lu', async () => {
    api.on('GET /mixes', mixPage([])).on(FAVORITES, mixPage([])).on(HISTORY, mixPage([]))
    api.on(PLAYLISTS, { items: [], total: 0, totalPages: 1 })
    api.on('GET /users/nelly/followed-playlists', { items: [] })
    const { wrapper, click } = await render(CollectionView, { as: anAccount() })
    expect(wrapper.findAll('select')).toHaveLength(1)
    expect(wrapper.text()).toContain("Aucun mix pour l'instant.")
    await click('Playlists (0)')
    expect(wrapper.text()).toContain("Aucune playlist pour l'instant.")
    await click('Historique (0)')
    expect(wrapper.text()).toContain("Aucune écoute pour l'instant.")
  })

  it('retrouve les mix écoutés, page par page, et y cherche', async () => {
    const { wrapper, click } = await open()
    await click('Historique (60)')
    expect(wrapper.text()).toContain('Hier soir')
    expect(wrapper.get('[data-test="ecoute"]').text()).toBe('Écouté')
    // Les tags proposés sont ceux de ses propres mix : ils ne valent pas ici.
    expect(wrapper.findAll('select')).toHaveLength(1)

    await click('Suivant')
    expect(api.last(HISTORY).params).toMatchObject({ page: 2, sort: 'recent' })

    vi.useFakeTimers()
    await wrapper.get('input').setValue('dub')
    await vi.advanceTimersByTimeAsync(300)
    expect(api.last(HISTORY).params).toMatchObject({ page: 1, q: 'dub' })
  })

  it('n’emporte pas dans l’historique un tag choisi sur ses mix', async () => {
    const { wrapper, click } = await open()
    await wrapper.findAll('select')[0]!.setValue('dub')
    await flushPromises()
    await click('Historique (60)')
    expect(api.last(HISTORY).params).not.toHaveProperty('tag')
  })
})

describe('les listes d’un profil', () => {
  it('UserPlaylistsView tourne les pages, et repart de la première en changeant de profil', async () => {
    const page = (title: string) => ({ items: [aPlaylist({ title })], total: 30, totalPages: 2 })
    api.on('GET /users/nelly/playlists', page('A')).on('GET /users/nils/playlists', page('B'))
    const { wrapper, router, click } = await render(UserPlaylistsView, {
      at: '/users/nelly/playlists',
    })
    await click('Suivant')
    expect(api.last('GET /users/nelly/playlists').params).toMatchObject({ page: 2 })
    await router.push('/users/nils/playlists')
    await flushPromises()
    expect(api.last('GET /users/nils/playlists').params).toMatchObject({ page: 1 })
    expect(wrapper.text()).toContain('B')
  })

  it('UserConnectionsView montre abonnés puis abonnements', async () => {
    api.on('GET /users/nelly/followers', {
      items: [author({ id: 'u2', username: 'nils', displayName: 'Nils' })],
      total: 1,
    })
    api.on('GET /users/nelly/following', { items: [], total: 0 })
    const { wrapper, router } = await render(UserConnectionsView, { at: '/users/nelly/followers' })
    expect(wrapper.text()).toContain('Abonnés (1)')
    expect(wrapper.text()).toContain('@nils')
    await router.push('/users/nelly/following')
    await flushPromises()
    expect(wrapper.text()).toContain('Aucun abonnement')
  })
})

describe('les lecteurs intégrés', () => {
  it('EmbedMixView prépare le mix sans le lancer', async () => {
    api.on('GET /mixes/by-slug/nelly/x', aMix({ artist: 'Ron Trent', coverUrl: 'covers/a.webp' }))
    const { wrapper, player } = await render(EmbedMixView, { at: '/embed/mixes/nelly/x' })
    expect(wrapper.text()).toContain('Ron Trent')
    expect(player).toMatchObject({ currentMix: { id: 'm1' }, isPlaying: false })
  })

  it('EmbedPlaylistView prépare le premier mix, et lance celui qu’on choisit', async () => {
    api
      .on('GET /playlists/p1', aPlaylist({ mixesCount: 2 }))
      .on('GET /playlists/p1/mixes', mixPage([aMix(), aMix({ id: 'm2', title: 'Deux' })]))
    const { wrapper, player } = await render(EmbedPlaylistView, { at: '/embed/playlists/p1' })
    expect(player).toMatchObject({ currentMix: { id: 'm1' }, isPlaying: false })
    await wrapper.findAll('li button')[1]!.trigger('click')
    expect(player).toMatchObject({ currentMix: { id: 'm2' }, isPlaying: true })
  })

  it('EmbedPlaylistView enchaîne ses pages, puis s’arrête', async () => {
    api
      .on('GET /playlists/p1', aPlaylist({ mixesCount: 2 }))
      .on('GET /playlists/p1/mixes', ({ params }: ApiCall) =>
        mixPage([[aMix()], [aMix({ id: 'm2' })]][Number(params!.page) - 1] ?? [], {
          totalPages: 2,
        }),
      )
    const { player } = await render(EmbedPlaylistView, { at: '/embed/playlists/p1' })
    player.toggle()
    await player.advance()
    expect(player).toMatchObject({ currentMix: { id: 'm2' }, isPlaying: true })
    await player.advance()
    expect(player.isPlaying).toBe(false)
    expect(api.to('GET /mixes/random')).toHaveLength(0)
  })

  it('EmbedPlaylistView charge la suite à la demande, sans doubler un mix', async () => {
    const MIXES = 'GET /playlists/p1/mixes'
    api
      .on('GET /playlists/p1', aPlaylist({ mixesCount: 51 }))
      .on(MIXES, mixPage([aMix()], { totalPages: 2 }))
    const { wrapper, click } = await render(EmbedPlaylistView, { at: '/embed/playlists/p1' })
    api.on(MIXES, failure(500))
    await click('Voir la suite')
    api.on(MIXES, mixPage([aMix(), aMix({ id: 'm51', title: 'Cinquante et un' })]))
    await click('Voir la suite')
    expect(api.last(MIXES).params).toMatchObject({ page: 2 })
    expect(wrapper.findAll('li')).toHaveLength(2)
    expect(wrapper.text()).toContain('Cinquante et un')
    expect(wrapper.text()).not.toContain('Voir la suite')
  })

  it('disent quand le contenu a disparu', async () => {
    const mix = await render(EmbedMixView, { at: '/embed/mixes/nelly/x' })
    expect(mix.wrapper.text()).toContain("Ce mix n'est plus disponible.")
    const playlist = await render(EmbedPlaylistView, { at: '/embed/playlists/p1' })
    expect(playlist.wrapper.text()).toContain("Cette playlist n'est plus disponible.")
  })
})

describe('AboutView', () => {
  it('se décrit aux moteurs sous son adresse', async () => {
    await render(AboutView, { at: '/a-propos' })
    expect(document.title).toContain('Comment ça marche')
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${window.location.origin}/a-propos`,
    )
  })
})
