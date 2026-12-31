import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { anAccount, api, author, failure, render, useHarness } from '@/__tests__/harness'
import NavBar from '../NavBar.vue'

useHarness()
afterEach(() => vi.useRealTimers())

const SEARCH = 'GET /users/search'
const FOUND = [
  author(),
  { ...author({ id: 'u2', displayName: 'Sans pseudo' }), username: null },
  author({ id: 'u3', username: 'nils', displayName: 'Nils', avatarUrl: 'avatars/n.webp' }),
]

/** Tape dans la recherche et laisse passer le délai de frappe. */
async function search(text: string) {
  vi.useFakeTimers()
  const view = await render(NavBar)
  const input = view.wrapper.get<HTMLInputElement>('input[type="search"]')
  await input.setValue(text)
  await vi.advanceTimersByTimeAsync(300)
  await flushPromises()
  const results = () => view.wrapper.findAll('form a')
  return { ...view, input, results }
}

describe('NavBar, la recherche', () => {
  it('propose les comptes trouvés, sauf ceux sans pseudo', async () => {
    api.on(SEARCH, { items: FOUND })
    const { results } = await search(' ne ')
    expect(api.last(SEARCH).params).toEqual({ q: 'ne', limit: 5 })
    expect(results().map((a) => a.attributes('href'))).toEqual(['/users/nelly', '/users/nils'])
  })

  it('n’interroge pas le serveur pour une seule lettre', async () => {
    const { results } = await search('n')
    expect(api.calls).toHaveLength(0)
    expect(results()).toHaveLength(0)
  })

  it('se tait quand la recherche échoue', async () => {
    api.on(SEARCH, failure(500))
    const { results } = await search('nelly')
    expect(results()).toHaveLength(0)
  })

  it('se parcourt au clavier, sans sortir de la liste', async () => {
    api.on(SEARCH, { items: FOUND })
    const { input, route } = await search('ne')
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'Enter']) {
      await input.trigger('keydown', { key })
    }
    await flushPromises()
    expect(route().path).toBe('/users/nils')
    expect(input.element.value).toBe('')
  })

  it('se referme sur Échap et au clic ailleurs, et se rouvre au retour dans le champ', async () => {
    api.on(SEARCH, { items: FOUND })
    const { input, results } = await search('ne')
    await input.trigger('keydown', { key: 'Escape' })
    expect(results()).toHaveLength(0)
    // Liste fermée : les flèches ne font plus rien.
    await input.trigger('keydown', { key: 'ArrowDown' })

    await input.trigger('focus')
    expect(results()).toHaveLength(2)
    document.body.click()
    await flushPromises()
    expect(results()).toHaveLength(0)
    await input.trigger('blur')
  })

  it('envoie vers la page de résultats, et ignore une recherche vide', async () => {
    const { wrapper, input, route, submit } = await render(NavBar).then((view) => ({
      ...view,
      input: view.wrapper.get<HTMLInputElement>('input[type="search"]'),
    }))
    await submit()
    expect(route().query).toEqual({})
    await input.setValue(' acid ')
    await submit()
    expect(route()).toMatchObject({ name: 'discover', query: { q: 'acid' } })
    expect(wrapper.get<HTMLInputElement>('input').element.value).toBe('')
  })

  it('prend le focus sur Ctrl K, sauf pendant une saisie ailleurs', async () => {
    const { wrapper } = await render(NavBar)
    const input = wrapper.get<HTMLInputElement>('input').element
    // happy-dom ne met rien en page : on déclare le champ visible.
    Object.defineProperty(input, 'offsetParent', { value: document.body })
    const press = (init: KeyboardEventInit) =>
      document.dispatchEvent(new KeyboardEvent('keydown', init))

    const other = document.body.appendChild(document.createElement('textarea'))
    other.focus()
    press({ key: 'k', ctrlKey: true })
    expect(document.activeElement).toBe(other)

    other.blur()
    press({ key: 'k' })
    expect(document.activeElement).not.toBe(input)
    press({ key: 'k', ctrlKey: true })
    expect(document.activeElement).toBe(input)
  })
})

describe('NavBar, les menus', () => {
  it('offre la connexion à une visite anonyme', async () => {
    const { wrapper } = await render(NavBar)
    expect(wrapper.text()).toContain('Connexion')
    expect(wrapper.text()).not.toContain('Collection')
  })

  it('déconnecte depuis le menu du compte', async () => {
    const { wrapper, auth, click, route } = await render(NavBar, {
      as: anAccount(),
      at: '/collection',
    })
    await click('Mon compte')
    expect(wrapper.text()).toContain('Mon profil')
    await click('Se déconnecter')
    expect(auth.isAuthenticated).toBe(false)
    expect(route().name).toBe('discover')
  })

  it('bloque le défilement sous le menu mobile, et le rend à la fermeture', async () => {
    const { router, click } = await render(NavBar, { as: anAccount() })
    const menu = () => document.querySelector('#mobile-menu')
    await click('Ouvrir le menu')
    expect(menu()?.textContent).toContain('Réglages')
    expect(document.body.style.overflow).toBe('hidden')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(document.body.style.overflow).toBe('')

    await click('Ouvrir le menu')
    await router.push('/a-propos')
    await flushPromises()
    expect(document.body.style.overflow).toBe('')
  })

  it('déconnecte depuis le menu mobile', async () => {
    const { auth, click } = await render(NavBar, { as: anAccount() })
    await click('Ouvrir le menu')
    const logout = [...document.querySelectorAll<HTMLElement>('#mobile-menu button')].find((b) =>
      b.textContent?.includes('Se déconnecter'),
    )
    logout!.click()
    await flushPromises()
    expect(auth.isAuthenticated).toBe(false)
  })
})

describe('NavBar, la recherche du menu mobile', () => {
  it('mène aux résultats et referme le menu, même depuis la même recherche', async () => {
    const { wrapper, route } = await render(NavBar, { at: '/?q=dub' })
    await wrapper.get('[aria-controls="mobile-menu"]').trigger('click')
    const input = document.querySelector<HTMLInputElement>('#mobile-menu input[type="search"]')!
    expect(input.getAttribute('aria-label')).toBe('Chercher')
    input.value = 'dub'
    input.dispatchEvent(new Event('input'))
    input.form!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(route().query.q).toBe('dub')
    expect(wrapper.get('[aria-controls="mobile-menu"]').attributes('aria-expanded')).toBe('false')
  })
})
