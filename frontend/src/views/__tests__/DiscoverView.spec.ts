import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  aMix,
  anAccount,
  api,
  type ApiCall,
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
const latest = [
  featured,
  aMix({ id: 'm2', title: 'Le dernier', tags: ['house', 'dub'] }),
  aMix({
    id: 'm3',
    title: 'Un autre',
    user: author({ id: 'u2', username: 'nils', displayName: 'Nils' }),
  }),
]

/** `/mixes` sert la une, le palmarès, les derniers et la recherche : on répond selon l'appel. */
const mixes = vi.fn()
beforeEach(() => {
  mixes.mockImplementation(({ params }: ApiCall) =>
    params?.sinceDays ? mixPage([featured]) : mixPage(latest),
  )
  api.on('GET /mixes', mixes)
})

const search = () => api.last('GET /mixes').params

describe('DiscoverView, l’accueil', () => {
  it('sort la une de la liste des derniers mix', async () => {
    const { wrapper, player, click } = await render(DiscoverView)
    expect(wrapper.get('h2').text()).toBe('À la une')
    expect(wrapper.findAll('h3').map((h) => h.text())).toEqual(['Le dernier', 'Un autre'])
    expect(wrapper.text()).toMatch(/dans la playlist\s*Nuits blanches/)
    expect(wrapper.text()).not.toContain('Chez tes abonnements')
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

  it('se passe de la une si elle échoue, et le dit quand il n’y a rien', async () => {
    mixes.mockImplementation(({ params }: ApiCall) =>
      params?.sinceDays ? failure(500) : mixPage([]),
    )
    const { wrapper, click, player } = await render(DiscoverView)
    expect(wrapper.text()).toContain("Aucun mix pour l'instant")
    await click('Au hasard')
    expect(player.currentMix).toBeNull()
  })

  it('tient la place pendant le chargement', async () => {
    const answer = deferred<unknown>()
    mixes.mockReturnValue(answer.promise)
    const { wrapper } = await render(DiscoverView)
    expect(wrapper.text()).toContain('Derniers mix')
    answer.resolve(mixPage([]))
    await flushPromises()
    expect(wrapper.text()).not.toContain('Derniers mix')
  })

  it('sert un mix au hasard parmi ceux de la page', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const { click, player } = await render(DiscoverView)
    await click('Sers-moi quelque chose')
    expect(player.currentMix?.id).toBe('m3')
  })
})

describe('DiscoverView, la recherche', () => {
  it('filtre par tag, un ou plusieurs, et efface tout', async () => {
    const { click } = await render(DiscoverView)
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
    expect(search()!.tags).toBeUndefined()
  })

  it('trie par écoutes, et tourne les pages', async () => {
    mixes.mockImplementation(() => mixPage(latest, { totalPages: 3 }))
    const { wrapper, click } = await render(DiscoverView)
    await click('Plus écoutés')
    expect(search()).toMatchObject({ sort: 'plays', page: 1 })
    await click('Suivant')
    expect(search()).toMatchObject({ page: 2 })
    expect(wrapper.text()).toContain('Page 2 / 3')
    await click('Précédent')
    expect(search()).toMatchObject({ page: 1 })
    await click('Récents')
    expect(search()).toMatchObject({ sort: 'recent' })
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
