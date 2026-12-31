import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  aMix,
  anAccount,
  api,
  author,
  deferred,
  failure,
  mixPage,
  render,
  useHarness,
} from '@/__tests__/harness'
import DiscoverView from '../DiscoverView.vue'

useHarness()

const featured = aMix({
  id: 'une',
  title: 'À la une',
  artist: 'Ron Trent',
  tags: ['house'],
  playlist: { id: 'c1', title: 'Nuits blanches', slug: 'nuits-blanches' },
  tracklist: [{ id: 't', artist: 'A', title: 'B', timecodeSec: 0 }],
})
const nils = author({ id: 'u2', username: 'nils', displayName: 'Nils' })
const menu = [
  featured,
  aMix({ id: 'm2', title: 'Le dernier', tags: ['house', 'dub'] }),
  aMix({ id: 'm3', title: 'Un autre', user: nils }),
]
const found = [...menu]

const mixes = vi.fn()
beforeEach(() => {
  mixes.mockImplementation(() => mixPage(found))
  api.on('GET /mixes', mixes)
  api.on('GET /mixes/menu', { items: menu })
  api.on('GET /mixes/arrivals', { items: [] })
})

const search = () => api.last('GET /mixes').params
const titles = (wrapper: { findAll: (s: string) => { text: () => string }[] }) =>
  wrapper.findAll('h3').map((h) => h.text())

describe('DiscoverView, l’accueil', () => {
  it('met le premier mix du menu à la une, et les autres à la suite', async () => {
    const { wrapper, player, click } = await render(DiscoverView)
    expect(wrapper.get('h2').text()).toBe('À la une')
    expect(titles(wrapper)).toEqual(['Le dernier', 'Un autre'])
    expect(wrapper.text()).toMatch(/dans la playlist\s*Nuits blanches/)
    expect(wrapper.text()).toContain('@nils')
    expect(wrapper.text()).not.toContain('Chez tes abonnements')
    expect(wrapper.text()).not.toContain('Nouveautés')
    expect(api.to('GET /mixes')).toHaveLength(0)
    await click('Écouter')
    expect(player.currentMix?.id).toBe('une')
  })

  it('ajoute les abonnements et la reprise pour un compte connecté', async () => {
    api.on('GET /mixes/feed/following', mixPage([aMix({ id: 'f' })]))
    api.on('GET /mixes/me/recent', mixPage([aMix({ id: 'r' })]))
    const { wrapper } = await render(DiscoverView, { as: anAccount() })
    expect(wrapper.text()).toContain('Chez tes abonnements')
    expect(wrapper.text()).toContain('Repris là où')
  })

  it('annonce les nouveautés, une ligne par dépôt', async () => {
    const playlist = { id: 'c1', title: 'Nuits blanches', slug: 'nuits-blanches' }
    api.on('GET /mixes/arrivals', {
      items: [
        { count: 34, mix: aMix({ id: 'a', playlist, createdAt: new Date().toISOString() }) },
        { count: 8, mix: aMix({ id: 'b', user: nils }) },
        { count: 1, mix: aMix({ id: 'c', title: 'Seul', slug: 'seul', playlist }) },
      ],
    })
    const { wrapper } = await render(DiscoverView)
    const rows = wrapper.findAll('aside li a')
    // La date est sur sa propre ligne : `text()` la colle, l'écran non.
    expect(rows.map((row) => row.text().replace(/\s+/g, ' '))).toEqual([
      "Nelly a ajouté 34 mix à Nuits blanchesaujourd'hui",
      'Nils a ajouté 8 mix15 janvier 2026',
      'Seul, par Nelly15 janvier 2026',
    ])
    expect(rows.map((row) => row.attributes('href'))).toEqual([
      '/playlists/nelly/nuits-blanches',
      '/users/nils',
      '/mixes/nelly/seul',
    ])
  })

  it.each([
    ['menu', 'Au menu aujourd'],
    ['arrivals', 'Nouveautés'],
    ['feed/following', 'Chez tes abonnements'],
    ['me/recent', 'Repris là où'],
  ])('se passe de /mixes/%s en panne, et garde le reste', async (broken, heading) => {
    const arrivals = [{ count: 1, mix: aMix({ id: 'a' }) }]
    api.on('GET /mixes/arrivals', { items: arrivals })
    api.on('GET /mixes/feed/following', mixPage([aMix({ id: 'f' })]))
    api.on('GET /mixes/me/recent', mixPage([aMix({ id: 'r' })]))
    api.on(`GET /mixes/${broken}`, failure(500))
    const { wrapper } = await render(DiscoverView, { as: anAccount() })
    const shown = ['Au menu aujourd', 'Nouveautés', 'Chez tes abonnements', 'Repris là où'].filter(
      (text) => wrapper.text().includes(text),
    )
    expect(shown).toHaveLength(3)
    expect(shown).not.toContain(heading)
    expect(wrapper.text()).not.toContain("Aucun mix pour l'instant")
  })

  it('le dit quand le site n’a pas de mix', async () => {
    api.on('GET /mixes/menu', { items: [] })
    api.on('GET /mixes/random', { mix: null })
    const { wrapper, click, player } = await render(DiscoverView)
    expect(wrapper.text()).toContain("Aucun mix pour l'instant")
    await click('Au hasard')
    expect(player.currentMix).toBeNull()
  })

  it('tient la place pendant le chargement', async () => {
    const answer = deferred<unknown>()
    api.on('GET /mixes/menu', () => answer.promise)
    const { wrapper } = await render(DiscoverView)
    expect(wrapper.text()).toContain('Au menu aujourd')
    expect(wrapper.text()).toContain('Nouveautés')
    answer.resolve({ items: [] })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Au menu aujourd')
  })

  it('sert un mix au hasard, même absent de la page', async () => {
    api.on('GET /mixes/random', { mix: aMix({ id: 'ailleurs' }) })
    const { click, player } = await render(DiscoverView)
    await click('Sers-moi quelque chose')
    expect(player.currentMix?.id).toBe('ailleurs')
  })
})

describe('DiscoverView, la recherche', () => {
  it('filtre par tag, un ou plusieurs, et efface tout', async () => {
    const { wrapper, click } = await render(DiscoverView)
    await click('dub')
    expect(search()).toMatchObject({ tags: 'dub', page: 1 })

    api.on('GET /mixes/tags', ['dub', 'house'])
    await click('Par tag (1)')
    await click('#house')
    expect(search()).toMatchObject({ tags: 'dub,house' })
    await click('house')
    expect(search()).toMatchObject({ tags: 'dub' })
    await click('#house')
    await click('Tout effacer')
    // Plus rien à filtrer : l'accueil reprend la page.
    expect(wrapper.text()).toContain('Au menu aujourd')
  })

  it('trie par écoutes, et tourne les pages', async () => {
    mixes.mockImplementation(() => mixPage(found, { totalPages: 3 }))
    const { wrapper, click } = await render(DiscoverView)
    await click('Plus écoutés')
    expect(search()).toMatchObject({ sort: 'plays', page: 1 })
    await click('Suivant')
    expect(search()).toMatchObject({ page: 2 })
    expect(wrapper.text()).toContain('Page 2 / 3')
    await click('Précédent')
    expect(search()).toMatchObject({ page: 1 })
    await click('Récents')
    expect(search()).toMatchObject({ sort: 'recent', page: 1 })
    await click('Suivant')
    expect(search()).toMatchObject({ sort: 'recent', page: 2 })
  })

  it('revient au menu, sans les tags ni la recherche', async () => {
    const { wrapper, click, router } = await render(DiscoverView)
    await click('dub')
    await click('Plus écoutés')
    expect(wrapper.text()).toContain('3 mix')
    await click('Au menu')
    expect(wrapper.text()).toContain('Au menu aujourd')
    const calls = api.calls.length
    await click('Au menu')
    expect(api.calls).toHaveLength(calls)

    api.on('GET /users/search', { items: [] })
    vi.useFakeTimers()
    await router.push('/?q=ne')
    await vi.advanceTimersByTimeAsync(300)
    await click('Au menu')
    await vi.advanceTimersByTimeAsync(300)
    vi.useRealTimers()
    await flushPromises()
    expect(router.currentRoute.value.query.q).toBeUndefined()
    expect(wrapper.text()).toContain('Au menu aujourd')
  })

  it('suit la recherche de l’adresse, avec les comptes trouvés', async () => {
    vi.useFakeTimers()
    const { wrapper, router } = await render(DiscoverView)
    api.on('GET /users/search', {
      items: [author({ avatarUrl: 'avatars/n.webp' }), author({ id: 'u2', displayName: 'Nils' })],
    })
    await router.push('/?q=ne')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(search()).toMatchObject({ q: 'ne' })
    expect(wrapper.text()).toContain('Contributeurs')
    expect(wrapper.text()).toContain('3 mix')

    mixes.mockImplementation(() => mixPage([]))
    api.on('GET /mixes/menu', { items: [] })
    await router.push('/?q=z')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.text()).toContain('Aucun résultat trouvé.')

    await router.push('/')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.text()).toContain("Aucun mix pour l'instant")
  })
})

describe('DiscoverView, ouverte sur une adresse de recherche', () => {
  beforeEach(() => api.on('GET /users/search', { items: [] }))

  it('lance la recherche, puis retrouve l’accueil quand on l’efface', async () => {
    const { wrapper, router } = await render(DiscoverView, { at: '/?q=want' })
    expect(search()).toMatchObject({ q: 'want' })
    expect(wrapper.text()).toContain('Le dernier')
    expect(wrapper.text()).not.toContain('Aucun résultat trouvé')

    vi.useFakeTimers()
    await router.push('/')
    await vi.advanceTimersByTimeAsync(300)
    vi.useRealTimers()
    await flushPromises()
    expect(wrapper.get('h2').text()).toBe('À la une')
  })

  it('n’annonce pas une recherche vide avant la réponse', async () => {
    const answer = deferred<ReturnType<typeof mixPage>>()
    mixes.mockImplementation(() => answer.promise)
    const { wrapper } = await render(DiscoverView, { at: '/?q=want' })
    expect(wrapper.text()).not.toContain('Aucun résultat trouvé')
    answer.resolve(mixPage([]))
    await flushPromises()
    expect(wrapper.text()).toContain('Aucun résultat trouvé')
  })
})
