import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { aMix, anAccount, aPlaylist, api, failure, render, useHarness } from '@/__tests__/harness'
import AddToPlaylistButton from '../AddToPlaylistButton.vue'
import FavoriteButton from '../FavoriteButton.vue'
import ShareButton from '../ShareButton.vue'

useHarness()

const escape = async () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await flushPromises()
}

describe('AddToPlaylistButton', () => {
  const OPEN = 'Ajouter à une playlist'

  async function open(playlists: unknown = [aPlaylist()]) {
    api.on('GET /playlists/me', playlists)
    const view = await render(AddToPlaylistButton, { props: { mixId: 'm1' }, as: anAccount() })
    await view.click(OPEN)
    return view
  }

  it('envoie une visite anonyme se connecter', async () => {
    const { click, route } = await render(AddToPlaylistButton, { props: { mixId: 'm1' } })
    await click(OPEN)
    expect(route().name).toBe('login')
  })

  it('coche et décoche une playlist, en suivant son compte', async () => {
    const { wrapper } = await open()
    expect(api.last('GET /playlists/me').params).toEqual({ mixId: 'm1' })
    api.on('POST /playlists/p1/mixes', {}).on('DELETE /playlists/p1/mixes/m1', {})

    const row = () => wrapper.get('li button')
    await row().trigger('click')
    await flushPromises()
    expect(api.last('POST /playlists/p1/mixes').body).toEqual({ mixId: 'm1' })
    expect(row().text()).toContain('1')

    await row().trigger('click')
    await flushPromises()
    expect(api.to('DELETE /playlists/p1/mixes/m1')).toHaveLength(1)
    expect(row().text()).toContain('0')
  })

  it('remet la case comme avant si l’ajout échoue, et laisse réessayer', async () => {
    const { wrapper, click } = await open()
    api.on('POST /playlists/p1/mixes', failure(500))
    await wrapper.get('li button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Une erreur est survenue.')

    await click('Réessayer')
    expect(wrapper.get('li button').text()).toContain('0')
  })

  it('crée une playlist avec le mix dedans', async () => {
    const { wrapper, submit } = await open([])
    expect(wrapper.text()).toContain("Aucune playlist pour l'instant.")
    await submit()
    expect(api.to('POST /playlists')).toHaveLength(0)

    api.on('POST /playlists', aPlaylist({ id: 'p2', title: 'Neuve' }))
    api.on('POST /playlists/p2/mixes', {})
    await wrapper.get('input').setValue(' Neuve ')
    await submit()
    expect(api.last('POST /playlists').body).toEqual({ title: 'Neuve' })
    expect(wrapper.get('li').text()).toMatch(/Neuve\s*1/)

    api.on('POST /playlists', failure(500))
    await wrapper.get('input').setValue('Autre')
    await submit()
    expect(wrapper.text()).toContain('Une erreur est survenue.')
  })

  it('se ferme sur Échap en rendant le focus, au clic dehors et au second clic', async () => {
    const { wrapper, button, click } = await open()
    await escape()
    expect(wrapper.find('form').exists()).toBe(false)
    expect(document.activeElement).toBe(button(OPEN).element)

    await click(OPEN)
    wrapper.get('form').element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(true)
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(false)

    await click(OPEN)
    await click(OPEN)
    expect(wrapper.find('form').exists()).toBe(false)
  })
})

describe('FavoriteButton', () => {
  it('bascule le favori, et revient en arrière si le serveur refuse', async () => {
    const mix = aMix()
    const { wrapper, click } = await render(FavoriteButton, { props: { mix }, as: anAccount() })
    const pressed = () => wrapper.get('button').attributes('aria-pressed')
    // La prop est mutée en place par `toggleMixFavorite` : on relit l'objet du composant.
    const current = () => (wrapper.props() as { mix: typeof mix }).mix

    api.on('POST /mixes/m1/favorite', {})
    await click('Mettre en favori')
    expect(current()).toMatchObject({ isFavorited: true, favoritesCount: 1 })

    api.on('DELETE /mixes/m1/favorite', failure(500))
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(current()).toMatchObject({ isFavorited: true, favoritesCount: 1 })
    expect(pressed()).toBeDefined()
  })

  it('envoie une visite anonyme se connecter', async () => {
    const { click, route } = await render(FavoriteButton, { props: { mix: aMix() } })
    await click('Mettre en favori')
    expect(route().name).toBe('login')
  })
})

describe('ShareButton', () => {
  const url = 'https://tambouille.test/mixes/nelly/x'
  const embedUrl = 'https://tambouille.test/embed/mixes/nelly/x'
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
  const inDialog = async (label: string) => {
    const found = [...dialog()!.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === label,
    )
    found!.click()
    await flushPromises()
  }

  function clipboard(writeText = vi.fn().mockResolvedValue(undefined)) {
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    return writeText
  }

  it('copie le lien directement quand il n’y a rien à intégrer', async () => {
    const writeText = clipboard()
    const { wrapper, click } = await render(ShareButton, { props: { url } })
    vi.useFakeTimers()
    await click('Copier le lien')
    expect(writeText).toHaveBeenCalledWith(url)
    expect(wrapper.get('button').attributes('aria-label')).toBe('Lien copié')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.get('button').attributes('aria-label')).toBe('Copier le lien')
  })

  it('n’annonce pas une copie refusée', async () => {
    clipboard(vi.fn().mockRejectedValue(new Error('refusé')))
    const { wrapper, click } = await render(ShareButton, { props: { url } })
    await click('Copier le lien')
    expect(wrapper.get('button').attributes('aria-label')).toBe('Copier le lien')
  })

  it('ouvre le dialogue, coupe la lecture, et copie le code d’intégration', async () => {
    const writeText = clipboard()
    const { click, player } = await render(ShareButton, { props: { url, embedUrl } })
    player.play(aMix())
    await click('Partager')
    expect(player.isPlaying).toBe(false)
    dialog()!.querySelector('input')!.dispatchEvent(new Event('focus'))
    await inDialog('Copier le lien')
    expect(writeText).toHaveBeenLastCalledWith(url)

    // L'aperçu ne se charge qu'à l'ouverture de son onglet.
    expect(dialog()!.querySelector('iframe')).toBeNull()
    await inDialog('Intégration')
    expect(dialog()!.querySelector('iframe')!.getAttribute('src')).toBe(embedUrl)
    dialog()!.querySelector('textarea')!.dispatchEvent(new Event('focus'))
    await inDialog('Copier le code')
    expect(writeText.mock.lastCall![0]).toContain('<iframe')
    expect(dialog()!.textContent).toContain('Code copié')
  })

  it('se ferme sur Échap, au clic sur le fond et au second clic', async () => {
    const { click, button } = await render(ShareButton, { props: { url, embedUrl } })
    await click('Partager')
    await escape()
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(button('Partager').element)

    await click('Partager')
    dialog()!.click()
    await flushPromises()
    expect(dialog()).not.toBeNull()
    dialog()!.parentElement!.click()
    await flushPromises()
    expect(dialog()).toBeNull()

    await click('Partager')
    await click('Partager')
    expect(dialog()).toBeNull()
  })
})
