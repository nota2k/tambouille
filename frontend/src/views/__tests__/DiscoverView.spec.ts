import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  aFournee,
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
import { positionDeDefilement } from '@/router/scroll'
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
  api.on('GET /fournees/current', { fournee: null })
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
    expect(player.queue.map(({ id }) => id)).toEqual(menu.slice(1).map(({ id }) => id))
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
    mixes.mockImplementation(() => mixPage(found, { total: 48, totalPages: 3 }))
    const { wrapper, click } = await render(DiscoverView)
    await click('Plus écoutés')
    expect(search()).toMatchObject({ sort: 'plays', page: 1 })
    // Le total de la liste, pas le nombre de mix de la page.
    expect(wrapper.text()).toContain('48 mix')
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
    expect(wrapper.text()).toContain('Comptes')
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

describe('DiscoverView, les liens des mix', () => {
  it('mène du nom de l’artiste à tous ses mix, et en revient', async () => {
    const { wrapper, click, router } = await render(DiscoverView)
    expect(wrapper.get('a[href="/?artiste=Ron+Trent"]').text()).toBe('Ron Trent')
    await router.push('/?artiste=Ron+Trent')
    await flushPromises()
    expect(search()).toMatchObject({ artist: 'Ron Trent', page: 1 })
    expect(wrapper.text()).toContain('Mix de Ron Trent')

    await click('Mix de Ron Trent')
    expect(router.currentRoute.value.fullPath).toBe('/')
    expect(wrapper.get('h2').text()).toBe('À la une')
  })

  it('mène d’un tag à tous les mix qui le portent, sans garder les autres filtres', async () => {
    const { wrapper, router } = await render(DiscoverView, { at: '/?artiste=Ron+Trent' })
    await wrapper.get('a.tb-tag[href="/?tags=dub"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/?tags=dub')
    expect(search()).toMatchObject({ tags: 'dub' })
    expect(search()?.artist).toBeUndefined()
  })

  it('lit les tags d’une adresse partagée', async () => {
    await render(DiscoverView, { at: '/?tags=dub,house' })
    expect(search()).toMatchObject({ tags: 'dub,house' })
  })
})

describe('DiscoverView, les mix non écoutés', () => {
  beforeEach(() => {
    api.on('GET /mixes/feed/following', mixPage([]))
    api.on('GET /mixes/me/recent', mixPage([]))
  })

  it('les filtre pour un compte connecté, et le retient dans l’adresse', async () => {
    const { wrapper, click, button, router } = await render(DiscoverView, { as: anAccount() })
    expect(button('Non écoutés').attributes('aria-pressed')).toBe('false')
    await click('Non écoutés')
    expect(router.currentRoute.value.fullPath).toBe('/?ecoute=non')
    expect(search()).toMatchObject({ unlistened: '1', sort: 'recent', page: 1 })
    expect(button('Non écoutés').attributes('aria-pressed')).toBe('true')
    expect(wrapper.text()).toContain('3 mix')

    await click('Non écoutés')
    expect(router.currentRoute.value.fullPath).toBe('/')
    expect(wrapper.text()).toContain('Au menu aujourd')
  })

  it('se combine avec les tags et le tri', async () => {
    const { click } = await render(DiscoverView, { as: anAccount(), at: '/?tags=dub&ecoute=non' })
    expect(search()).toMatchObject({ tags: 'dub', unlistened: '1' })
    await click('Plus écoutés')
    expect(search()).toMatchObject({ tags: 'dub', unlistened: '1', sort: 'plays' })
    await click('Non écoutés')
    expect(search()).toMatchObject({ tags: 'dub', sort: 'plays' })
    expect(search()?.unlistened).toBeUndefined()
  })

  it('n’existe pas sans compte, même demandé par l’adresse', async () => {
    const { wrapper } = await render(DiscoverView, { at: '/?ecoute=non' })
    expect(wrapper.text()).not.toContain('Non écoutés')
    expect(wrapper.text()).toContain('Au menu aujourd')
    expect(api.to('GET /mixes')).toHaveLength(0)
  })

  it('dit que tout est écouté, et propose de tout montrer', async () => {
    mixes.mockImplementation(({ params }) => mixPage(params.unlistened ? [] : found))
    const { wrapper, click } = await render(DiscoverView, {
      as: anAccount(),
      at: '/?tags=dub&ecoute=non',
    })
    expect(wrapper.text()).toContain('Aucun mix non écouté')
    expect(wrapper.text()).not.toContain('Aucun résultat trouvé')
    await click('Montrer aussi les mix écoutés')
    expect(search()).toMatchObject({ tags: 'dub' })
    expect(wrapper.text()).toContain('3 mix')
  })

  it('marque le mix à la une quand il est écouté', async () => {
    api.on('GET /mixes/menu', { items: [aMix({ isListened: true })] })
    const { wrapper } = await render(DiscoverView, { as: anAccount() })
    expect(wrapper.get('[data-test="ecoute"]').text()).toBe('Écouté')
  })
})

describe('DiscoverView, la fournée du jour', () => {
  const BANNER = 'section[aria-label^="La fournée"]'
  const WAITING = '[data-test="attente"]'
  const siteFeed = () => document.head.querySelector('link[rel="alternate"][title="Tambouille"]')

  /** La fournée ne répond que lorsque le test le décide. */
  function holdFournee() {
    const answer = deferred<unknown>()
    api.on('GET /fournees/current', () => answer.promise)
    return answer
  }

  it('ne montre rien avant la réponse, puis tout d’un coup', async () => {
    const answer = holdFournee()
    const { wrapper } = await render(DiscoverView)
    expect(wrapper.get(WAITING).classes()).toContain('min-h-screen')
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
    expect(wrapper.find('[aria-hidden="true"]').exists()).toBe(false)
    // Ce qui ne se voit pas n'attend pas : le titre du document, le flux du site.
    expect(document.title).toContain('Tambouille')
    expect(siteFeed()).not.toBeNull()

    // Chaque état du DOM est relevé : le titre ne doit jamais précéder le bandeau.
    const seen: string[] = []
    const observer = new MutationObserver(() => {
      seen.push(`${wrapper.find(BANNER).exists()} ${wrapper.find('h1').exists()}`)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    answer.resolve({ fournee: aFournee() })
    await flushPromises()
    observer.disconnect()
    expect(new Set(seen)).toEqual(new Set(['true true']))
    expect(wrapper.find(WAITING).exists()).toBe(false)
    expect(wrapper.get(BANNER).text()).toContain('Sous la neige')
  })

  it('demande le menu sans attendre la fournée', async () => {
    holdFournee()
    await render(DiscoverView)
    expect(api.to('GET /mixes/menu')).toHaveLength(1)
  })

  it('garde le squelette du menu, une fois la fournée connue', async () => {
    api.on('GET /mixes/menu', () => deferred().promise)
    api.on('GET /fournees/current', { fournee: aFournee() })
    const { wrapper } = await render(DiscoverView)
    expect(wrapper.find(BANNER).exists()).toBe(true)
    expect(wrapper.text()).toContain('Au menu aujourd')
  })

  it.each([
    ['sans fournée', { fournee: null }],
    ['en panne', failure(500)],
  ])('s’affiche sans bandeau (%s)', async (_case, reply) => {
    api.on('GET /fournees/current', reply)
    const { wrapper } = await render(DiscoverView)
    expect(wrapper.find('h1').exists()).toBe(true)
    expect(wrapper.find(BANNER).exists()).toBe(false)
  })

  it('se passe de bandeau au bout d’une seconde et demie, pour toute la visite', async () => {
    vi.useFakeTimers()
    const answer = holdFournee()
    const { wrapper } = await render(DiscoverView)
    await vi.advanceTimersByTimeAsync(1499)
    expect(wrapper.find('h1').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(wrapper.find('h1').exists()).toBe(true)
    answer.resolve({ fournee: aFournee() })
    await flushPromises()
    expect(wrapper.find(BANNER).exists()).toBe(false)
  })

  it('n’attend pas la fournée pour une recherche, et la montre au retour', async () => {
    api.on('GET /users/search', { items: [] })
    const answer = holdFournee()
    const { wrapper, router } = await render(DiscoverView, { at: '/?q=dub' })
    expect(wrapper.find(WAITING).exists()).toBe(false)
    expect(titles(wrapper)).toContain('Le dernier')
    const before = wrapper.html()
    answer.resolve({ fournee: aFournee() })
    await flushPromises()
    // Ni bandeau ni bouton de flux : rien ne bouge sous les yeux.
    expect(wrapper.html()).toBe(before)

    vi.useFakeTimers()
    await router.push('/')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.find(BANNER).exists()).toBe(true)
  })

  it('ne la montre pas au retour d’une recherche si elle a trop tardé', async () => {
    vi.useFakeTimers()
    api.on('GET /users/search', { items: [] })
    const answer = holdFournee()
    const { wrapper, router } = await render(DiscoverView, { at: '/?q=dub' })
    await vi.advanceTimersByTimeAsync(1500)
    answer.resolve({ fournee: aFournee() })
    await router.push('/')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.find('h1').exists()).toBe(true)
    expect(wrapper.find(BANNER).exists()).toBe(false)
  })

  it('revient d’un coup, sans attente, quand on rouvre l’accueil', async () => {
    api.on('GET /fournees/current', { fournee: aFournee() })
    await render(DiscoverView)
    holdFournee()
    const { wrapper } = await render(DiscoverView)
    expect(wrapper.find(WAITING).exists()).toBe(false)
    expect(wrapper.find(BANNER).exists()).toBe(true)
  })

  describe('avec une position à retrouver', () => {
    const page = { hash: '' }
    const restore = (top: number | null) =>
      positionDeDefilement(page, page, top === null ? null : { left: 0, top })
    afterEach(() => restore(null))

    const height = (el: { attributes: (name: string) => string | undefined }) =>
      el.attributes('style') ?? ''

    it('réserve la hauteur avant de défiler, et la garde jusqu’au menu', async () => {
      const answer = holdFournee()
      const menuAnswer = deferred<unknown>()
      api.on('GET /mixes/menu', () => menuAnswer.promise)
      const { wrapper } = await render(DiscoverView)
      const waiting = () => wrapper.get(WAITING)
      expect(height(waiting())).toBe('')

      // Posée trop tôt, la position serait rognée par une page encore courte.
      const seen: string[] = []
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {
        if (wrapper.find(WAITING).exists()) seen.push(height(waiting()))
      })
      await restore(2200)
      expect(seen[0]).toContain('2200px + 100vh')
      expect(waiting().classes()).toContain('min-h-screen')

      // Le squelette peut être plus court que la page quittée.
      const content = () => wrapper.get('h1').element.closest<HTMLElement>('.py-9')!
      answer.resolve({ fournee: null })
      await flushPromises()
      expect(content().getAttribute('style')).toContain('2200px + 100vh')
      menuAnswer.resolve({ items: menu })
      await flushPromises()
      expect(content().getAttribute('style') ?? '').not.toContain('2200px')
    })

    it('ne réserve rien pour une visite en haut de page', async () => {
      holdFournee()
      const { wrapper } = await render(DiscoverView)
      await restore(2200)
      await restore(null)
      expect(height(wrapper.get(WAITING))).toBe('')
    })
  })
})
