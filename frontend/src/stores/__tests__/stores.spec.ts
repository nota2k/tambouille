import { describe, expect, it, vi } from 'vitest'
import { aMix, anAccount, api, deferred, failure, useHarness } from '@/__tests__/harness'
import type { Mix } from '@/types'
import { apiClient } from '@/api/client'
import { useAuthStore } from '../auth'
import { usePlayerStore } from '../player'

useHarness()

const account = anAccount()
const session = { accessToken: 'jeton', user: account }

describe('le store de connexion', () => {
  it.each([
    ['login', 'POST /auth/login', { emailOrUsername: 'nelly', password: 's' }],
    [
      'register',
      'POST /auth/register',
      { email: 'n@x.test', username: 'nelly', password: 's', displayName: 'Nelly' },
    ],
  ] as const)('%s ouvre une session', async (action, route, payload) => {
    api.on(route, session)
    const auth = useAuthStore()
    await auth[action](payload as never)
    expect(api.last(route).body).toEqual(payload)
    expect(auth).toMatchObject({ isAuthenticated: true, user: account })
  })

  it.each([
    ['loginWithGoogle', 'POST /auth/google'],
    ['loginWithKeycloak', 'POST /auth/oidc'],
  ] as const)('%s ouvre une session à partir du jeton tiers', async (action, route) => {
    api.on(route, session)
    const auth = useAuthStore()
    await auth[action]('id-token')
    expect(api.last(route).body).toEqual({ idToken: 'id-token' })
    expect(auth.accessToken).toBe('jeton')
  })

  it.each([
    ['linkGoogle', 'POST /auth/google/link'],
    ['linkKeycloak', 'POST /auth/oidc/link'],
    ['setUsername', 'POST /auth/username'],
    ['setPassword', 'POST /auth/password'],
  ] as const)('%s met le compte à jour sans toucher à la session', async (action, route) => {
    api.on(route, anAccount({ displayName: 'Autre' }))
    const auth = useAuthStore()
    auth.setSession(session)
    await auth[action]('valeur')
    expect(auth).toMatchObject({ accessToken: 'jeton', user: { displayName: 'Autre' } })
  })

  it('demande et applique une réinitialisation sans ouvrir de session', async () => {
    api.on('POST /auth/password/forgot', {}).on('POST /auth/password/reset', {})
    const auth = useAuthStore()
    await auth.requestPasswordReset('n@x.test')
    await auth.resetPassword({ token: 't', password: 'p' })
    expect(api.last('POST /auth/password/reset').body).toEqual({ token: 't', password: 'p' })
    expect(auth.isAuthenticated).toBe(false)
  })

  it('ne relit le compte que si une session est ouverte', async () => {
    const auth = useAuthStore()
    await auth.fetchCurrentUser()
    expect(api.calls).toHaveLength(0)

    auth.setSession(session)
    api.on('GET /auth/me', anAccount({ displayName: 'À jour' }))
    await auth.fetchCurrentUser()
    expect(auth.user?.displayName).toBe('À jour')
  })

  it('oublie tout à la suppression du compte', async () => {
    api.on('DELETE /users/me', {})
    const auth = useAuthStore()
    auth.setSession(session)
    await auth.deleteAccount()
    expect(auth).toMatchObject({ accessToken: null, user: null })
  })
})

describe('le client d’API', () => {
  it('joint le jeton de la session, et rien pour une visite anonyme', async () => {
    api.on('GET /mixes', {})
    await apiClient.get('/mixes')
    expect(api.last('GET /mixes').headers.Authorization).toBeUndefined()
    useAuthStore().setSession(session)
    await apiClient.get('/mixes')
    expect(api.last('GET /mixes').headers.Authorization).toBe('Bearer jeton')
  })

  it('ferme la session sur un 401, et seulement sur un 401', async () => {
    const auth = useAuthStore()
    auth.setSession(session)
    api.on('GET /mixes', failure(500))
    await expect(apiClient.get('/mixes')).rejects.toThrow()
    expect(auth.isAuthenticated).toBe(true)
    api.on('GET /mixes', failure(401))
    await expect(apiClient.get('/mixes')).rejects.toThrow()
    expect(auth.isAuthenticated).toBe(false)
  })
})

describe('le store du lecteur', () => {
  it('charge sans lancer, et ne recharge pas le mix déjà là', () => {
    const player = usePlayerStore()
    player.load(aMix())
    expect(player).toMatchObject({ isPlaying: false, currentMix: { id: 'm1' } })
    player.play(aMix())
    player.setCurrentTime(30)
    player.load(aMix())
    expect(player).toMatchObject({ isPlaying: true, currentTime: 30 })
  })

  it('repart de zéro en changeant de mix, pas en reprenant le même', () => {
    const player = usePlayerStore()
    player.playAt(aMix(), 10)
    player.setCurrentTime(10)
    player.setDuration(100)
    player.play(aMix())
    expect(player).toMatchObject({ currentTime: 10, pendingSeekSec: 10 })
    player.play(aMix({ id: 'm2' }))
    expect(player).toMatchObject({ currentTime: 0, duration: 0, pendingSeekSec: null })
  })

  it('ne bascule rien sans mix', () => {
    const player = usePlayerStore()
    player.toggle()
    expect(player.isPlaying).toBe(false)
  })

  describe('la suite', () => {
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => aMix({ id, title: id.toUpperCase() }))
    const ids = (player: ReturnType<typeof usePlayerStore>) => player.queue.map(({ id }) => id)

    it('retient ce qui suit dans la liste, et rien de ce qui précède', () => {
      const player = usePlayerStore()
      player.play(b!, { mixes: [a!, b!, c!, d!] })
      expect(ids(player)).toEqual(['c', 'd'])
      expect(player.nextMix?.id).toBe('c')
    })

    it('survit à un saut dans le mix en cours, pas à un autre lancement', () => {
      const player = usePlayerStore()
      player.play(a!, { mixes: [a!, b!] })
      player.playAt(a!, 60)
      expect(ids(player)).toEqual(['b'])
      player.play(c!)
      expect(ids(player)).toEqual([])
    })

    it('avance dans la liste, puis au hasard, sans resservir un mix déjà joué', async () => {
      const draws = [a!, b!, d!]
      api.on('GET /mixes/random', () => ({ mix: draws.shift() }))
      const player = usePlayerStore()
      player.play(a!, { mixes: [a!, b!] })
      await player.advance()
      expect(player).toMatchObject({ currentMix: { id: 'b' }, chained: true, isPlaying: true })
      await player.advance()
      expect(player.currentMix?.id).toBe('d')
    })

    it('lit les pages suivantes, et saute un mix décalé d’une page à l’autre', async () => {
      const pages = [[a!, b!], null]
      const more = vi.fn(async (step: number) => pages[step]!)
      api.on('GET /mixes/random', { mix: c! })
      const player = usePlayerStore()
      player.play(a!, { mixes: [a!], more })
      await player.advance()
      expect(player.currentMix?.id).toBe('b')
      await player.advance()
      expect(player.currentMix?.id).toBe('c')
      expect(more.mock.calls).toEqual([[0], [1]])
    })

    it('continue au hasard quand la page suivante ne répond pas', async () => {
      api.on('GET /mixes/random', { mix: c! })
      const player = usePlayerStore()
      player.play(a!, { mixes: [a!], more: () => Promise.reject(new Error('réseau')) })
      await player.advance()
      expect(player.currentMix?.id).toBe('c')
    })

    it('s’arrête sans réponse du serveur, ou si le catalogue n’a que ce mix', async () => {
      const player = usePlayerStore()
      player.play(a!)
      await player.advance()
      expect(player).toMatchObject({ currentMix: { id: 'a' }, isPlaying: false })

      api.on('GET /mixes/random', { mix: a! })
      player.toggle()
      await player.advance()
      expect(player.isPlaying).toBe(false)
    })

    it('ne demande rien au hasard chez un hôte', async () => {
      const player = usePlayerStore()
      player.load(a!)
      player.toggle()
      await player.advance()
      expect(player.isPlaying).toBe(false)
      expect(api.calls).toHaveLength(0)
    })

    it('tient pour finie une liste dont la page suivante n’apporte rien', async () => {
      api.on('GET /mixes/random', { mix: c! })
      const more = vi.fn<() => Promise<Mix[]>>().mockResolvedValue([a!])
      const player = usePlayerStore()
      player.play(a!, { mixes: [a!], more })
      await player.advance()
      expect(more).toHaveBeenCalledOnce()
      expect(player.currentMix?.id).toBe('c')
    })

    it('respecte une pause demandée pendant qu’il cherche le mix suivant', async () => {
      const late = deferred<{ mix: Mix }>()
      api.on('GET /mixes/random', () => late.promise)
      const player = usePlayerStore()
      player.play(a!)
      const advancing = player.advance()
      player.toggle()
      late.resolve({ mix: b! })
      await advancing
      expect(player).toMatchObject({ currentMix: { id: 'a' }, isPlaying: false })
      expect(player.nextMix?.id).toBe('b')
    })

    it('enchaîne même si le widget s’est dit en pause juste avant la fin', async () => {
      const late = deferred<{ mix: Mix }>()
      api.on('GET /mixes/random', () => late.promise)
      const player = usePlayerStore()
      player.play(a!)
      player.pause()
      const advancing = player.advance()
      late.resolve({ mix: b! })
      await advancing
      expect(player).toMatchObject({ currentMix: { id: 'b' }, isPlaying: true })
    })

    it('se met en pause quand le serveur ne répond jamais', async () => {
      vi.useFakeTimers()
      try {
        api.on('GET /mixes/random', () => new Promise(() => {}))
        const player = usePlayerStore()
        player.play(a!)
        void player.advance()
        await vi.advanceTimersByTimeAsync(14_000)
        expect(player.isPlaying).toBe(true)
        await vi.advanceTimersByTimeAsync(2_000)
        expect(player.isPlaying).toBe(false)
      } finally {
        vi.useRealTimers()
      }
    })

    it('ignore une réponse arrivée après un autre lancement', async () => {
      const late = deferred<{ mix: Mix }>()
      api.on('GET /mixes/random', () => late.promise)
      const player = usePlayerStore()
      player.play(a!)
      const advancing = player.advance()
      player.play(b!, { mixes: [b!, c!] })
      late.resolve({ mix: d! })
      await advancing
      expect(player.currentMix?.id).toBe('b')
      expect(ids(player)).toEqual(['c'])
    })
  })
})
