import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Mix } from '@/types'

const get = vi.fn()
vi.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => get(...args) } }))

const { resolveMixes } = await import('../useFournee')

function mix(id: string): Mix {
  return {
    id,
    title: `mix ${id}`,
    slug: `mix-${id}`,
    description: null,
    artist: null,
    audioUrl: `${id}.mp3`,
    sourceType: null,
    sourceRef: null,
    sourcePageUrl: null,
    coverUrl: null,
    durationSec: 600,
    playsCount: 0,
    favoritesCount: 0,
    commentsCount: 0,
    isFavorited: false,
    tags: [],
    tracklist: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    publishedAt: '2026-01-01T00:00:00.000Z',
    playlist: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    userId: `u-${id}`,
    user: { id: `u-${id}`, username: id, displayName: id, avatarUrl: null },
  }
}

/** Un mix cité comme dans son adresse : `compte/titre`. */
function ref(slug: string, username = 'djnelly') {
  return { username, slug }
}

describe('resolveMixes', () => {
  beforeEach(() => {
    // Accolades nécessaires : `() => get.mockReset()` renvoie le mock
    // lui-même (mockReset() renvoie `this`), et Vitest traite la valeur de
    // retour d'un hook comme un callback de nettoyage — il rappellerait
    // `get` sans argument juste après le test.
    get.mockReset()
  })

  it('rend les mix dans l’ordre du fichier, pas celui des réponses', async () => {
    get.mockImplementation((url: string) => {
      const id = url.split('/').pop() as string
      const delai = id === 'a' ? 20 : 0
      return new Promise((resolve) => setTimeout(() => resolve({ data: mix(id) }), delai))
    })
    const resolus = await resolveMixes([ref('a'), ref('b'), ref('c')])
    expect(resolus.map((m) => m.id)).toEqual(['a', 'b', 'c'])
  })

  it('retire sans bruit un mix supprimé depuis l’écriture du fichier', async () => {
    get.mockImplementation((url: string) => {
      const id = url.split('/').pop() as string
      return id === 'b' ? Promise.reject(new Error('404')) : Promise.resolve({ data: mix(id) })
    })
    const resolus = await resolveMixes([ref('a'), ref('b'), ref('c')])
    expect(resolus.map((m) => m.id)).toEqual(['a', 'c'])
  })

  it('interroge chaque mix une fois, par son compte et son titre', async () => {
    get.mockImplementation((url: string) =>
      Promise.resolve({ data: mix(url.split('/').pop() as string) }),
    )
    await resolveMixes([ref('a'), ref('b')])
    expect(get).toHaveBeenCalledTimes(2)
    expect(get).toHaveBeenCalledWith('/mixes/by-slug/djnelly/a')
    expect(get).toHaveBeenCalledWith('/mixes/by-slug/djnelly/b')
  })

  it('distingue deux mix de même titre déposés par deux comptes', async () => {
    // Un titre d'URL n'est unique que par compte : sans le compte dans la
    // requête, ces deux-là seraient le même mix demandé deux fois.
    get.mockImplementation((url: string) =>
      Promise.resolve({ data: mix(url.split('/').slice(-2).join('-')) }),
    )
    const resolus = await resolveMixes([ref('mix-57'), ref('mix-57', 'Lenta-po')])
    expect(resolus.map((m) => m.id)).toEqual(['djnelly-mix-57', 'Lenta-po-mix-57'])
  })
})
