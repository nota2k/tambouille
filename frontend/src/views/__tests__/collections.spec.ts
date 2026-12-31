import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import {
  aChannel,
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
import PlaylistDetailView from '../PlaylistDetailView.vue'
import UserConnectionsView from '../UserConnectionsView.vue'
import UserPlaylistsView from '../UserPlaylistsView.vue'

useHarness()

describe('CollectionView', () => {
  const PLAYLISTS = 'GET /users/nelly/playlists'
  const FAVORITES = 'GET /mixes/me/favorites'

  async function open() {
    api
      .on('GET /mixes', mixPage([aMix()], { total: 30, totalPages: 2 }))
      .on(FAVORITES, mixPage([aMix({ id: 'f', title: 'Chéri' })], { total: 4 }))
      .on(PLAYLISTS, { items: [aPlaylist()], total: 3, totalPages: 2 })
      .on('GET /mixes/tags', ['dub'])
      .on('GET /users/nelly/channels', { items: [aChannel()], total: 1, totalPages: 1 })
      .on('GET /users/nelly/followed-channels', {
        items: [aChannel({ id: 'c2', title: 'Aubes', user: author({ id: 'u3' }) })],
      })
    return render(CollectionView, { as: anAccount(), at: '/collection' })
  }

  it('compte et montre chaque onglet', async () => {
    const { wrapper, click } = await open()
    expect(wrapper.text()).toContain('Mix (30)')
    await click('Favoris (4)')
    expect(wrapper.text()).toContain('Chéri')
    await click('Chaînes (1)')
    expect(wrapper.text()).toContain('Nuits blanches')
    expect(wrapper.text()).toMatch(/Chaînes suivies.*Aubes/)
    await click('Playlists (3)')
    expect(wrapper.text()).toContain('Dimanche')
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
    api.on('GET /mixes', mixPage([])).on(FAVORITES, mixPage([]))
    api.on(PLAYLISTS, { items: [], total: 0, totalPages: 1 })
    api.on('GET /users/nelly/channels', { items: [], total: 0, totalPages: 1 })
    api.on('GET /users/nelly/followed-channels', { items: [] })
    const { wrapper, click } = await render(CollectionView, { as: anAccount() })
    expect(wrapper.findAll('select')).toHaveLength(1)
    expect(wrapper.text()).toContain("Aucun mix pour l'instant.")
    await click('Chaînes (0)')
    expect(wrapper.text()).toContain('Aucune chaîne')
    await click('Playlists (0)')
    expect(wrapper.text()).toContain("Aucune playlist pour l'instant.")
  })
})

describe('PlaylistDetailView', () => {
  const mixes = [aMix(), aMix({ id: 'm2', title: 'Deux', artist: 'Ron Trent' })]
  const playlist = {
    ...aPlaylist({ description: 'Pour le four', mixesCount: 2, coverUrls: ['covers/a.webp'] }),
    mixes,
  }

  async function open(over = {}) {
    api.on('GET /playlists/p1', { ...playlist, mixes: [...mixes], ...over })
    return render(PlaylistDetailView, { as: anAccount(), at: '/playlists/p1', asPage: true })
  }

  it('décrit la playlist et ses morceaux aux moteurs', async () => {
    await open()
    const script = document.head.querySelector('script[type="application/ld+json"]')!
    expect(JSON.parse(script.textContent!)).toMatchObject({
      '@type': 'MusicPlaylist',
      numTracks: 2,
      track: [{ byArtist: { name: 'Nelly' } }, { byArtist: { name: 'Ron Trent' } }],
    })
  })

  it('modifie le titre et la description', async () => {
    const { wrapper, click, submit } = await open()
    await click('Modifier cette playlist')
    await click('Annuler')
    await click('Modifier cette playlist')
    await wrapper.get('input').setValue('  ')
    await submit()
    expect(api.to('PATCH /playlists/p1')).toHaveLength(0)

    api.on('PATCH /playlists/p1', { title: 'Lundi', description: null })
    await wrapper.get('input').setValue('Lundi')
    await wrapper.get('textarea').setValue('')
    await submit()
    expect(api.last('PATCH /playlists/p1').body).toEqual({ title: 'Lundi', description: '' })
    expect(wrapper.get('h1').text()).toBe('Lundi')
    expect(wrapper.text()).not.toContain('Pour le four')
  })

  it('retire un mix, et le remet à sa place si le serveur refuse', async () => {
    const { wrapper } = await open()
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

  it('supprime la playlist après confirmation', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const { click, route } = await open()
    await click('Supprimer cette playlist')
    expect(route().name).toBe('playlist-detail')
    confirm.mockReturnValue(true)
    api.on('DELETE /playlists/p1', {})
    await click('Supprimer cette playlist')
    expect(route().path).toBe('/users/nelly')
  })

  it('dit quand la playlist n’existe pas, et la cache aux moteurs', async () => {
    const { wrapper } = await render(PlaylistDetailView, { at: '/playlists/x' })
    expect(wrapper.text()).toContain("Cette playlist n'existe pas.")
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'noindex',
    )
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
    const mixes = [aMix(), aMix({ id: 'm2', title: 'Deux' })]
    api.on('GET /playlists/p1', { ...aPlaylist({ mixesCount: 2 }), mixes })
    const { wrapper, player } = await render(EmbedPlaylistView, { at: '/embed/playlists/p1' })
    expect(player).toMatchObject({ currentMix: { id: 'm1' }, isPlaying: false })
    await wrapper.findAll('li button')[1]!.trigger('click')
    expect(player).toMatchObject({ currentMix: { id: 'm2' }, isPlaying: true })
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
