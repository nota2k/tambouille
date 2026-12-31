import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Les trois scripts chargés chez des tiers. Chacun ne se demande qu'une fois, et
 * un échec ne doit pas être retenu : sinon une coupure réseau condamnerait le
 * lecteur ou la connexion jusqu'au rechargement de la page.
 */
let added: HTMLScriptElement[]

beforeEach(() => {
  vi.resetModules()
  added = []
  vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
    added.push(node as unknown as HTMLScriptElement)
    return node
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe.each([
  {
    name: 'Mixcloud',
    global: 'Mixcloud',
    load: async () => (await import('../mixcloud')).loadMixcloudWidgetApi,
  },
  {
    name: 'SoundCloud',
    global: 'SC',
    load: async () => (await import('../soundcloud')).loadSoundcloudWidgetApi,
  },
])('le widget $name', ({ global, load }) => {
  it('se charge une seule fois', async () => {
    const loader = await load()
    const first = loader()
    expect(loader()).toBe(first)
    expect(added).toHaveLength(1)
    const widget = {}
    vi.stubGlobal(global, widget)
    added[0]!.dispatchEvent(new Event('load'))
    expect(await first).toBe(widget)
  })

  it('se sert du script déjà présent', async () => {
    const widget = {}
    vi.stubGlobal(global, widget)
    expect(await (await load())()).toBe(widget)
    expect(added).toHaveLength(0)
  })

  it.each(['error', 'load'])('retente après un échec (%s sans widget)', async (event) => {
    const loader = await load()
    const first = loader()
    added[0]!.dispatchEvent(new Event(event))
    await expect(first).rejects.toThrow()
    void loader().catch(() => {})
    expect(added).toHaveLength(2)
  })
})

describe('la connexion Google', () => {
  const load = async () => (await import('../googleIdentity')).loadGoogleIdentity

  it('se charge une fois, et retente après un échec', async () => {
    const loader = await load()
    const first = loader()
    expect(loader()).toBe(first)
    added[0]!.onerror!(new Event('error'))
    expect(await first).toBeNull()

    const second = loader()
    expect(added).toHaveLength(2)
    vi.stubGlobal('google', { accounts: {} })
    added[1]!.onload!(new Event('load'))
    expect(await second).toEqual({ accounts: {} })
  })

  it('se sert du script déjà présent', async () => {
    vi.stubGlobal('google', { accounts: {} })
    expect(await (await load())()).toEqual({ accounts: {} })
    expect(added).toHaveLength(0)
  })
})
