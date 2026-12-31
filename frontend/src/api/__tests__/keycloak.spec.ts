import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useHarness } from '@/__tests__/harness'
import {
  clearPendingLink,
  exchangeKeycloakCode,
  isKeycloakConfigured,
  markPendingLink,
  startKeycloakFlow,
  takePendingLink,
} from '../keycloak'

useHarness()

let assign: ReturnType<typeof vi.fn<(url: string) => void>>
beforeEach(() => {
  assign = vi.fn<(url: string) => void>()
  vi.spyOn(window.location, 'assign').mockImplementation((url) => assign(String(url)))
})

/** Part vers le realm et rend l'adresse demandée, comme si la personne en revenait. */
async function leave(intent: 'signin' | 'link' | 'relink' = 'signin') {
  await startKeycloakFlow(intent)
  return new URL(assign.mock.lastCall![0])
}

const answer = (body: unknown, ok = true) => {
  const fetch = vi.fn().mockResolvedValue({ ok, json: async () => body })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('le départ vers le realm', () => {
  it('demande un code avec PKCE, sans jamais envoyer le verifier', async () => {
    expect(isKeycloakConfigured()).toBe(true)
    const url = await leave()
    expect(url.origin + url.pathname).toBe(
      'https://realm.test/realms/club/protocol/openid-connect/auth',
    )
    const params = Object.fromEntries(url.searchParams)
    expect(params).toMatchObject({
      client_id: 'tambouille-test',
      response_type: 'code',
      scope: 'openid email profile',
      code_challenge_method: 'S256',
    })

    const verifier = sessionStorage.getItem('keycloak.verifier')!
    expect(url.href).not.toContain(verifier)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    expect(params.code_challenge).toBe(Buffer.from(digest).toString('base64url'))
  })

  it('tire un état neuf à chaque fois', async () => {
    const first = (await leave()).searchParams.get('state')
    expect((await leave()).searchParams.get('state')).not.toBe(first)
  })
})

describe('le retour du realm', () => {
  it('échange le code contre le jeton, en rendant l’intention de départ', async () => {
    const state = (await leave('link')).searchParams.get('state')
    const verifier = sessionStorage.getItem('keycloak.verifier')
    const fetch = answer({ id_token: 'ID' })

    expect(await exchangeKeycloakCode(`?code=C&state=${state}`)).toEqual({
      idToken: 'ID',
      intent: 'link',
    })
    const [url, init] = fetch.mock.lastCall!
    expect(url).toBe('https://realm.test/realms/club/protocol/openid-connect/token')
    expect(init.body.get('code')).toBe('C')
    expect(init.body.get('code_verifier')).toBe(verifier)
    expect(sessionStorage.getItem('keycloak.verifier')).toBeNull()
  })

  it('n’échange rien si l’état ne correspond pas, et ne laisse rien à rejouer', async () => {
    await leave()
    const fetch = answer({ id_token: 'ID' })
    await expect(exchangeKeycloakCode('?code=C&state=autre')).rejects.toThrow('aucune demande')
    expect(fetch).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('keycloak.state')).toBeNull()
  })

  it('rapporte le refus du realm dans ses mots', async () => {
    await expect(
      exchangeKeycloakCode('?error=access_denied&error_description=Annulé'),
    ).rejects.toThrow('Annulé')
    await expect(exchangeKeycloakCode('?error=access_denied')).rejects.toThrow('access_denied')
  })

  it('refuse une réponse sans code, un échange raté et une réponse sans jeton', async () => {
    const back = async () => `state=${(await leave()).searchParams.get('state')}`
    await expect(exchangeKeycloakCode(`?${await back()}`)).rejects.toThrow('incomplète')
    answer({}, false)
    await expect(exchangeKeycloakCode(`?code=C&${await back()}`)).rejects.toThrow('a échoué')
    answer({})
    await expect(exchangeKeycloakCode(`?code=C&${await back()}`)).rejects.toThrow(
      "jeton d'identité",
    )
  })
})

describe('la carte à rattacher', () => {
  it('ne se lit qu’une fois', () => {
    markPendingLink()
    expect(takePendingLink()).toBe(true)
    expect(takePendingLink()).toBe(false)
  })

  it('s’oublie sur demande', () => {
    markPendingLink()
    clearPendingLink()
    expect(takePendingLink()).toBe(false)
  })
})
