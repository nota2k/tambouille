import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { anAccount, api, failure, render, useHarness } from '@/__tests__/harness'
import { exchangeKeycloakCode, markPendingLink, startKeycloakFlow } from '@/api/keycloak'
import { type GoogleIdentity, loadGoogleIdentity } from '@/utils/googleIdentity'
import GoogleSignInButton from '@/components/GoogleSignInButton.vue'
import ChooseUsernameView from '../ChooseUsernameView.vue'
import ForgotPasswordView from '../ForgotPasswordView.vue'
import LoginView from '../LoginView.vue'
import OidcCallbackView from '../OidcCallbackView.vue'
import RegisterView from '../RegisterView.vue'
import ResetPasswordView from '../ResetPasswordView.vue'

// Seuls le départ de la page et l'échange avec le realm sont remplacés ; leur
// logique a ses propres tests, dans `api/__tests__/keycloak.spec.ts`.
vi.mock('@/api/keycloak', async (original) => ({
  ...(await original<typeof import('@/api/keycloak')>()),
  startKeycloakFlow: vi.fn(),
  exchangeKeycloakCode: vi.fn(),
}))
// Le script de Google, chargé une fois pour toutes par le vrai module.
vi.mock('@/utils/googleIdentity', () => ({ loadGoogleIdentity: vi.fn() }))

useHarness()
beforeEach(() => vi.clearAllMocks())

const session = { accessToken: 'jeton', user: anAccount() }

describe('LoginView', () => {
  async function open(at = '/login') {
    const view = await render(LoginView, { at })
    const signIn = async () => {
      await view.wrapper.get('input[type="text"]').setValue('nelly')
      await view.wrapper.get('input[type="password"]').setValue('secret')
      await view.submit()
    }
    const google = async () => {
      view.wrapper.getComponent(GoogleSignInButton).vm.$emit('credential', 'g')
      await flushPromises()
    }
    return { ...view, signIn, google }
  }

  it('connecte, et rend la page demandée au départ', async () => {
    api.on('POST /auth/login', session)
    const { signIn, route, auth } = await open('/login?redirect=/settings')
    await signIn()
    expect(api.last('POST /auth/login').body).toEqual({
      emailOrUsername: 'nelly',
      password: 'secret',
    })
    expect(auth.isAuthenticated).toBe(true)
    expect(route().name).toBe('settings')
  })

  it('montre le refus, par mot de passe comme par Google', async () => {
    api.on('POST /auth/login', failure(401, 'Identifiants invalides'))
    const { wrapper, signIn, google } = await open('/login?reinitialise=1')
    expect(wrapper.text()).toContain('Ton mot de passe a été changé.')
    await signIn()
    expect(wrapper.text()).toContain('Identifiants invalides')
    api.on('POST /auth/google', failure(500))
    await google()
    expect(wrapper.text()).toContain('La connexion avec Google a échoué.')
  })

  it('reprend le rattachement de la carte après la connexion', async () => {
    api.on('POST /auth/login', session).on('POST /auth/google', session)
    markPendingLink()
    const { wrapper, signIn, google, route } = await open('/login?rattachement=1')
    expect(wrapper.text()).toContain('ta carte sera rattachée')
    await signIn()
    expect(startKeycloakFlow).toHaveBeenCalledWith('relink')
    expect(route().name).toBe('login')

    // L'intention est consommée : la connexion suivante est ordinaire.
    await google()
    expect(startKeycloakFlow).toHaveBeenCalledTimes(1)
    expect(route().name).toBe('discover')
  })

  it('oublie un rattachement abandonné', async () => {
    markPendingLink()
    api.on('POST /auth/login', session)
    const { signIn } = await open()
    await signIn()
    expect(startKeycloakFlow).not.toHaveBeenCalled()
  })

  it('part vers le realm depuis le bouton de la carte', async () => {
    const { click } = await open()
    await click('Continuer avec ma carte de membre')
    expect(startKeycloakFlow).toHaveBeenCalledWith('signin')
  })
})

describe('GoogleSignInButton', () => {
  it('rend le jeton choisi dans le bouton de Google', async () => {
    const renderButton = vi.fn()
    const initialize = vi.fn<GoogleIdentity['accounts']['id']['initialize']>()
    vi.mocked(loadGoogleIdentity).mockResolvedValueOnce({
      accounts: { id: { initialize, renderButton } },
    })
    const { wrapper } = await render(GoogleSignInButton)
    expect(renderButton.mock.lastCall![0]).toBe(wrapper.element)
    expect(initialize.mock.lastCall![0].client_id).toBe('google-client-test')
    initialize.mock.lastCall![0].callback({ credential: 'jeton' })
    expect(wrapper.emitted('credential')).toEqual([['jeton']])
  })
})

describe('RegisterView', () => {
  it('crée le compte, et montre ce que le serveur refuse', async () => {
    const { wrapper, submit, route } = await render(RegisterView, { at: '/register' })
    const values = ['Nelly', 'nelly', 'n@x.test', 'un-long-secret']
    for (const [index, input] of wrapper.findAll('input').entries()) {
      await input.setValue(values[index])
    }
    api.on('POST /auth/register', failure(400, ['Email invalide', 'Pseudo pris'] as never))
    await submit()
    expect(wrapper.text()).toContain('Email invalide, Pseudo pris')

    api.on('POST /auth/register', session)
    await submit()
    expect(api.last('POST /auth/register').body).toEqual({
      displayName: 'Nelly',
      username: 'nelly',
      email: 'n@x.test',
      password: 'un-long-secret',
    })
    expect(route().name).toBe('discover')
  })

  it('passe aussi par Google', async () => {
    const { wrapper, route } = await render(RegisterView, { at: '/register' })
    const google = wrapper.getComponent(GoogleSignInButton)
    google.vm.$emit('credential', 'g')
    await flushPromises()
    expect(wrapper.text()).toContain('Route non simulée')
    api.on('POST /auth/google', session)
    google.vm.$emit('credential', 'g')
    await flushPromises()
    expect(route().name).toBe('discover')
  })
})

describe('OidcCallbackView', () => {
  const open = () => render(OidcCallbackView, { at: '/auth/callback' })
  const back = (intent: 'signin' | 'link' | 'relink') =>
    vi.mocked(exchangeKeycloakCode).mockResolvedValue({ idToken: 'ID', intent })

  it('ouvre une session', async () => {
    back('signin')
    api.on('POST /auth/oidc', session)
    expect((await open()).route().name).toBe('discover')
  })

  it('rattache la carte, et revient aux réglages', async () => {
    back('link')
    api.on('POST /auth/oidc/link', anAccount({ hasKeycloak: true }))
    const { route, auth } = await open()
    expect(route().name).toBe('settings')
    expect(auth.user?.hasKeycloak).toBe(true)
  })

  it('propose de se connecter quand l’adresse de la carte a déjà un compte', async () => {
    back('signin')
    api.on('POST /auth/oidc', failure(409, 'Prise', { code: 'CARD_EMAIL_TAKEN' }))
    const { route } = await open()
    expect(route()).toMatchObject({ name: 'login', query: { rattachement: '1' } })
    expect(sessionStorage.getItem('keycloak.pendingLink')).toBe('1')
  })

  it('dit pourquoi le retour a échoué', async () => {
    vi.mocked(exchangeKeycloakCode).mockRejectedValue(new Error('Réponse incomplète'))
    expect((await open()).wrapper.text()).toContain('Réponse incomplète')
  })
})

describe('le mot de passe oublié', () => {
  it('confirme l’envoi, ou l’impossibilité de joindre le serveur', async () => {
    const { wrapper, submit } = await render(ForgotPasswordView)
    await wrapper.get('input').setValue('n@x.test')
    api.on('POST /auth/password/forgot', failure(500))
    await submit()
    expect(wrapper.text()).toContain('Impossible de contacter le serveur')
    api.on('POST /auth/password/forgot', {})
    await submit()
    expect(wrapper.text()).toContain('un lien de réinitialisation vient')
  })

  const TOKEN = 'a'.repeat(43)
  const RESET = 'POST /auth/password/reset'

  it('refuse un lien incomplet ou abîmé sans rien envoyer', async () => {
    const at = '/reinitialiser-mot-de-passe'
    expect((await render(ResetPasswordView, { at })).wrapper.text()).toContain('incomplet')
    const broken = await render(ResetPasswordView, { at: `${at}?token=court` })
    expect(broken.wrapper.text()).toContain('invalide ou a expiré')
  })

  it('vérifie la saisie, change le mot de passe et efface le jeton de l’adresse', async () => {
    const { wrapper, submit, route } = await render(ResetPasswordView, {
      at: `/reinitialiser-mot-de-passe?token=${TOKEN}`,
    })
    expect(route().query).toEqual({})
    const type = async (first: string, second: string) => {
      const [password, confirmation] = wrapper.findAll('input')
      await password!.setValue(first)
      await confirmation!.setValue(second)
      await submit()
    }
    await type('un-long-secret', 'autre')
    expect(wrapper.text()).toContain('ne sont pas identiques')
    await type('court', 'court')
    expect(wrapper.text()).toContain('entre 8 et 72')
    expect(api.to(RESET)).toHaveLength(0)

    api.on(RESET, failure(400))
    await type('un-long-secret', 'un-long-secret')
    expect(wrapper.text()).toContain('invalide ou a expiré')
    api.on(RESET, failure(500))
    await submit()
    expect(wrapper.text()).toContain('Une erreur est survenue.')

    api.on(RESET, {})
    await submit()
    expect(api.last(RESET).body).toEqual({ token: TOKEN, password: 'un-long-secret' })
    expect(route()).toMatchObject({ name: 'login', query: { reinitialise: '1' } })
  })
})

describe('ChooseUsernameView', () => {
  it('pose le pseudo, ou dit qu’il est pris', async () => {
    const { wrapper, submit, route } = await render(ChooseUsernameView, {
      as: anAccount({ username: null }),
      at: '/bienvenue',
    })
    await wrapper.get('input').setValue(' nelly ')
    api.on('POST /auth/username', failure(409, 'Déjà pris'))
    await submit()
    expect(wrapper.text()).toContain('Déjà pris')
    api.on('POST /auth/username', anAccount())
    await submit()
    expect(api.last('POST /auth/username').body).toEqual({ username: 'nelly' })
    expect(route().name).toBe('discover')
  })
})
