import { describe, expect, it } from 'vitest'
import { aMix, anAccount, api, failure, useHarness } from '@/__tests__/harness'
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
})
