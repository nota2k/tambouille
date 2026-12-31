import { describe, expect, it } from 'vitest'
import {
  anAccount,
  api,
  chooseFile,
  deferred,
  failure,
  render,
  useHarness,
} from '@/__tests__/harness'
import GoogleSignInButton from '@/components/GoogleSignInButton.vue'
import SettingsView from '../SettingsView.vue'

useHarness()

const SOURCES = '/users/nelly/watched-sources'
const label = { id: 's1', label: 'Un label', url: 'https://label.test' }

async function open(over = {}) {
  if (!api.to(`GET ${SOURCES}`).length) api.on(`GET ${SOURCES}`, { sources: [{ ...label }] })
  return render(SettingsView, { as: anAccount(over), at: '/settings' })
}

describe('SettingsView, le profil', () => {
  it('enregistre le nom et la description, et met le compte à jour', async () => {
    const { wrapper, auth, submit } = await open()
    api.on('PATCH /users/me', { displayName: 'Nelly K.', bio: 'Des disques' })

    await wrapper.get('input[maxlength="50"]').setValue('Nelly K.')
    await wrapper.get('textarea').setValue('Des disques')
    await submit()

    expect(api.last('PATCH /users/me').body).toEqual({
      displayName: 'Nelly K.',
      bio: 'Des disques',
    })
    expect(auth.user).toMatchObject({ displayName: 'Nelly K.', bio: 'Des disques' })
  })

  it('montre le refus du serveur', async () => {
    const { wrapper, submit } = await open()
    api.on('PATCH /users/me', failure(400, 'Nom trop long'))
    await submit()
    expect(wrapper.text()).toContain('Nom trop long')
  })

  it('envoie la photo choisie, et ne fait rien si le choix est annulé', async () => {
    const { wrapper, auth } = await open()
    api.on('POST /users/me/avatar', { avatarUrl: 'avatars/a.webp' })
    const input = wrapper.get('input[type="file"]')

    await chooseFile(input, null)
    expect(api.to('POST /users/me/avatar')).toHaveLength(0)

    await chooseFile(input, new File(['x'], 'a.png'))
    expect(api.last('POST /users/me/avatar').body).toBeInstanceOf(FormData)
    expect(auth.user?.avatarUrl).toBe('avatars/a.webp')
    expect(wrapper.get('button img').attributes('src')).toBe('https://media.test/avatars/a.webp')
  })
})

describe('SettingsView, les moyens de connexion', () => {
  it('pose un premier mot de passe sur un compte venu de Google', async () => {
    const { wrapper } = await open({ hasPassword: false })
    // Le compte rendu garde `hasPassword: false` pour que la confirmation reste à l'écran.
    api.on('POST /auth/password', anAccount({ hasPassword: false }))
    const form = wrapper.findAll('form').find((f) => f.find('[type="password"]').exists())!

    await form.get('input').setValue('un-long-secret')
    await form.trigger('submit')
    await expect.poll(() => wrapper.text()).toContain('Mot de passe enregistré.')
    expect(api.last('POST /auth/password').body).toEqual({ password: 'un-long-secret' })

    api.on('POST /auth/password', failure(400, 'Trop court'))
    await form.trigger('submit')
    await expect.poll(() => wrapper.text()).toContain('Trop court')
  })

  it('associe un compte Google, une seule demande à la fois', async () => {
    const { wrapper, auth } = await open()
    const answer = deferred<unknown>()
    api.on('POST /auth/google/link', () => answer.promise)
    const google = wrapper.getComponent(GoogleSignInButton)

    google.vm.$emit('credential', 'jeton-google')
    google.vm.$emit('credential', 'jeton-google')
    await expect.poll(() => api.to('POST /auth/google/link').length).toBe(1)

    answer.resolve(anAccount({ hasGoogle: true }))
    await expect.poll(() => auth.user?.hasGoogle).toBe(true)
    expect(wrapper.text()).toContain('Ton compte Google est associé.')
  })

  it('dit pourquoi Google est refusé, et montre une carte déjà associée', async () => {
    const { wrapper } = await open({ hasKeycloak: true })
    expect(wrapper.text()).toContain('Ta carte de membre est associée.')

    api.on('POST /auth/google/link', failure(409, 'Déjà pris'))
    wrapper.getComponent(GoogleSignInButton).vm.$emit('credential', 'j')
    await expect.poll(() => wrapper.text()).toContain('Déjà pris')
  })
})

describe('SettingsView, le compte du forum', () => {
  const TOKEN = 'POST /users/me/incongrues/token'
  const VERIFY = 'POST /users/me/incongrues/verify'
  const PSEUDO = 'input[placeholder="Votre pseudo sur le forum"]'

  it('va de la demande de jeton à la vérification, puis délie', async () => {
    const { wrapper, auth, click } = await open()
    api.on(TOKEN, { token: 'JETON-1' })
    const pseudo = wrapper.get(PSEUDO)
    const form = wrapper.findAll('form').find((f) => f.find(PSEUDO).exists())!

    // Un pseudo vide ne part pas.
    await form.trigger('submit')
    expect(api.to(TOKEN)).toHaveLength(0)

    await pseudo.setValue('  nelly_forum ')
    await form.trigger('submit')
    await expect.poll(() => wrapper.text()).toContain('JETON-1')
    expect(api.last(TOKEN).body).toEqual({ incongruesUsername: 'nelly_forum' })

    api.on(TOKEN, { token: 'JETON-2' })
    await click('Redemander un jeton')
    expect(wrapper.text()).toContain('JETON-2')

    api.on(VERIFY, { verifie: false, raison: 'Pas trouvé' })
    await click("J'ai déposé le jeton")
    expect(wrapper.text()).toContain('Pas trouvé')

    api.on(VERIFY, { verifie: true })
    await click("J'ai déposé le jeton")
    expect(auth.user).toMatchObject({ incongruesVerified: true, incongruesToken: null })
    expect(wrapper.text()).toContain('Compte lié et vérifié')

    api.on('DELETE /users/me/incongrues', {})
    await click('Délier ce compte')
    expect(auth.user?.incongruesUsername).toBeNull()
    expect(wrapper.find(PSEUDO).exists()).toBe(true)
  })

  it('montre chaque échec sans rien changer au compte', async () => {
    const { wrapper, auth, click } = await open({
      incongruesUsername: 'nelly_forum',
      incongruesToken: 'JETON',
    })
    api.on(TOKEN, failure(429, 'Trop de demandes'))
    await click('Redemander un jeton')
    expect(wrapper.text()).toContain('Trop de demandes')

    api.on(VERIFY, failure(503, 'Forum injoignable'))
    await click("J'ai déposé le jeton")
    expect(wrapper.text()).toContain('Forum injoignable')

    api.on('DELETE /users/me/incongrues', failure(500, 'Raté'))
    await click('Délier ce pseudo')
    expect(wrapper.text()).toContain('Raté')
    expect(auth.user?.incongruesUsername).toBe('nelly_forum')
  })

  it('montre le refus d’un pseudo déjà pris', async () => {
    const { wrapper } = await open()
    api.on(TOKEN, failure(409, 'Pseudo déjà lié'))
    await wrapper.get(PSEUDO).setValue('autre')
    await wrapper
      .findAll('form')
      .find((f) => f.find(PSEUDO).exists())!
      .trigger('submit')
    await expect.poll(() => wrapper.text()).toContain('Pseudo déjà lié')
  })
})

describe('SettingsView, les sorties suivies', () => {
  const NEW = 'input[type="url"]'
  const LABEL = 'li input'

  it('ajoute, renomme et retire une source', async () => {
    const { wrapper, click } = await open()
    api.on('POST /users/me/watched-sources', { id: 's2', label: 'Émission', url: 'https://e.test' })
    await wrapper.get(NEW).setValue(' https://e.test ')
    await wrapper.findAll('form')[1]!.trigger('submit')
    await expect.poll(() => wrapper.findAll('li')).toHaveLength(2)
    expect(api.last('POST /users/me/watched-sources').body).toEqual({ url: 'https://e.test' })

    api.on('PATCH /users/me/watched-sources/s1', {})
    await wrapper.get(LABEL).setValue(' Autre nom ')
    expect(api.last('PATCH /users/me/watched-sources/s1').body).toEqual({ label: 'Autre nom' })

    api.on('DELETE /users/me/watched-sources/s2', {})
    await click('Ne plus suivre Émission')
    expect(wrapper.findAll('li')).toHaveLength(1)
  })

  it('rend son ancien nom à une source vidée ou refusée', async () => {
    const { wrapper } = await open()
    const field = wrapper.get<HTMLInputElement>(LABEL)

    await field.setValue('   ')
    await expect.poll(() => field.element.value).toBe('Un label')
    expect(api.calls.some((call) => call.method === 'PATCH')).toBe(false)

    api.on('PATCH /users/me/watched-sources/s1', failure(400, 'Nom refusé'))
    await field.setValue('Mauvais')
    await expect.poll(() => wrapper.text()).toContain('Nom refusé')
    expect(field.element.value).toBe('Un label')
  })

  it('montre les échecs d’ajout et de retrait, et garde la liste', async () => {
    const { wrapper, click } = await open()
    api.on('POST /users/me/watched-sources', failure(422, 'Flux illisible'))
    await wrapper.get(NEW).setValue('https://x.test')
    await wrapper.findAll('form')[1]!.trigger('submit')
    await expect.poll(() => wrapper.text()).toContain('Flux illisible')

    api.on('DELETE /users/me/watched-sources/s1', failure(500, 'Pas retirée'))
    await click('Ne plus suivre Un label')
    expect(wrapper.text()).toContain('Pas retirée')
    expect(wrapper.findAll('li')).toHaveLength(1)
  })

  it('dit quand les sources n’ont pas pu être lues', async () => {
    const { wrapper } = await render(SettingsView, { as: anAccount() })
    expect(wrapper.text()).toContain('Route non simulée')
    expect(wrapper.text()).toContain("Aucune source suivie pour l'instant.")
  })

  it('ne demande rien pour un compte sans pseudo', async () => {
    await render(SettingsView, { as: anAccount({ username: null }) })
    expect(api.calls).toHaveLength(0)
  })
})

describe('SettingsView, la suppression du compte', () => {
  const CONFIRM = 'input[autocomplete="off"]'

  it('exige le mot exact, puis déconnecte et quitte la page', async () => {
    const { wrapper, auth, route } = await open()
    api.on('DELETE /users/me', {})
    const form = wrapper.findAll('form').at(-1)!

    await wrapper.get(CONFIRM).setValue('supprimer')
    await form.trigger('submit')
    expect(api.to('DELETE /users/me')).toHaveLength(0)

    await wrapper.get(CONFIRM).setValue('SUPPRIMER')
    await form.trigger('submit')
    await expect.poll(() => route().name).toBe('discover')
    expect(auth.isAuthenticated).toBe(false)
  })

  it('garde le compte ouvert si le serveur refuse', async () => {
    const { wrapper, auth } = await open()
    api.on('DELETE /users/me', failure(500, 'Réessaie'))
    await wrapper.get(CONFIRM).setValue('SUPPRIMER')
    await wrapper.findAll('form').at(-1)!.trigger('submit')
    await expect.poll(() => wrapper.text()).toContain('Réessaie')
    expect(auth.isAuthenticated).toBe(true)
  })
})
