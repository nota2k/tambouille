import { flushPromises } from '@vue/test-utils'
import { AxiosError } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import { api, deferred, failure } from '@/__tests__/harness'
import type { AdminUser, AdminUserRow } from '../types'
import { anAdmin, mountAdmin, useAdminHarness } from './harness'

useAdminHarness()

const LIST = 'GET /admin/users'
const READ = 'GET /admin/users/u1'
const SAVE = 'PATCH /admin/users/u1'
const ERASE = 'DELETE /admin/users/u1'
const LOGIN = 'POST /auth/login'

const aRow = (over: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: 'u1',
  username: 'pierrot',
  displayName: 'Pierrot la Lune',
  email: 'pierrot@example.test',
  avatarUrl: null,
  isAdmin: false,
  createdAt: '2026-12-04T12:00:00.000Z',
  mixesCount: 3,
  ...over,
})

const aUser = (over: Partial<AdminUser> = {}): AdminUser => ({
  ...aRow(),
  bio: 'Dub et tartines.',
  avatarUrl: 'avatars/a.jpg',
  coverUrl: 'banners/b.jpg',
  signIn: ['password', 'member-card'],
  playlistsCount: 1,
  commentsCount: 2,
  deletion: { mixes: 3, playlists: 1, comments: 12, fournees: [4, 7] },
  ...over,
})

const pageOf = (...items: AdminUserRow[]) => ({
  items,
  total: items.length,
  page: 1,
  limit: 25,
  totalPages: 1,
})

async function mountUser(user: unknown = aUser()) {
  api.on(READ, user).on(LIST, pageOf())
  const admin = await mountAdmin('/utilisateurs/u1')
  const { wrapper } = admin
  const save = () => wrapper.get<HTMLButtonElement>('button[type="submit"][form]')
  const name = () => wrapper.get<HTMLInputElement>('#user-name')
  const submit = async () => {
    await wrapper.get('main form').trigger('submit')
    await flushPromises()
  }
  /** La fenêtre ouverte dont le titre contient ce texte. */
  const dialog = (title: string) =>
    wrapper.findAll<HTMLDialogElement>('main dialog').find((el) => {
      return el.element.open && el.get('h2').text().includes(title)
    })
  const press = async (title: string, label: string) => {
    const found = dialog(title)!
      .findAll('button')
      .find((el) => el.text() === label)
    await found!.trigger('click')
    await flushPromises()
  }
  return { ...admin, save, name, submit, dialog, press }
}

/** Ouvre la fenêtre de suppression, et y retape `typed`. */
async function askDeletion(user: AdminUser = aUser(), typed?: string) {
  const admin = await mountUser(user)
  await admin.click('Supprimer le compte…')
  const box = () => admin.dialog('Supprimer le compte')
  const confirm = () => box()!.get<HTMLButtonElement>('button[type="submit"]')
  const type = (value: string) => box()!.get('input').setValue(value)
  const send = async () => {
    await box()!.get('form').trigger('submit')
    await flushPromises()
  }
  if (typed !== undefined) await type(typed)
  return { ...admin, box, confirm, type, send }
}

describe('La liste des comptes', () => {
  it('montre chaque compte, et mène à sa fiche', async () => {
    api.on(
      LIST,
      pageOf(
        aRow({ isAdmin: true, avatarUrl: 'avatars/a.jpg' }),
        aRow({ id: 'u2', username: null, displayName: 'Camille', email: 'camille@example.test' }),
      ),
    )
    const { wrapper } = await mountAdmin('/utilisateurs')
    const [first, second] = wrapper.findAll('tbody tr')
    expect(first!.text()).toContain('admin')
    expect(first!.text()).toContain('@pierrot')
    expect(first!.text()).toContain('pierrot@example.test')
    expect(first!.text()).toContain('4 déc. 2026')
    expect(first!.get('img').attributes('src')).toContain('avatars/a.jpg')
    expect(first!.get('a').attributes('href')).toBe('/utilisateurs/u1')
    expect(second!.text()).toContain('inscription inachevée')
    expect(second!.text()).not.toContain('admin')
    expect(second!.text()).not.toContain('@null')
    expect(second!.get('a[aria-label]').attributes('aria-label')).toBe('Modifier Camille')
    expect(wrapper.get('main').text()).toContain('2 comptes')
  })

  it('le dit quand rien ne correspond', async () => {
    api.on(LIST, pageOf())
    const { wrapper } = await mountAdmin('/utilisateurs?q=zzz')
    expect(wrapper.get<HTMLInputElement>('input[type="search"]').element.value).toBe('zzz')
    expect(wrapper.get('main').text()).toContain('Aucun compte ne correspond.')
    expect(wrapper.find('table').exists()).toBe(false)
  })

  it('trie, et tourne les pages', async () => {
    api.on(LIST, { ...pageOf(aRow()), total: 30, totalPages: 2 })
    const { wrapper, click, route } = await mountAdmin('/utilisateurs')
    const sort = wrapper.get<HTMLSelectElement>('select')
    expect(sort.element.value).toBe('recent')
    await click('Suivant')
    expect(route().query).toEqual({ page: '2' })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await sort.setValue('mixes')
    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(route().query).toEqual({ sort: 'mixes' })
  })

  it('dit la panne, et réessaie', async () => {
    api.on(LIST, failure(500))
    const { wrapper, click } = await mountAdmin('/utilisateurs')
    expect(wrapper.get('main [role="alert"]').text()).toContain("L'API ne répond pas")
    api.on(LIST, pageOf(aRow()))
    await click('Réessayer')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })
})

describe('La fiche d’un compte', () => {
  it('montre ce qui ne se modifie pas', async () => {
    const { wrapper } = await mountUser()
    const facts = wrapper.get('dl').text()
    for (const text of [
      '@pierrot',
      'pierrot@example.test',
      '4 déc. 2026',
      'Mot de passe, carte de membre',
      '3 mixs, 1 playlist, 2 commentaires',
    ]) {
      expect(facts).toContain(text)
    }
    expect(wrapper.get('dl a').attributes('href')).toBe('/mix?userId=u1')
  })

  it('montre un compte sans nom, sans image et sans mix', async () => {
    const { wrapper } = await mountUser(
      aUser({ username: null, bio: null, avatarUrl: null, coverUrl: null, mixesCount: 0 }),
    )
    const text = wrapper.get('main').text()
    expect(text).toContain('Pas encore choisi')
    expect(text).toContain('Aucun mix, 1 playlist')
    expect(text).toContain('Aucune photo')
    expect(text).toContain('Aucune bannière')
  })

  it('n’enregistre que ce qui a changé', async () => {
    const { wrapper, save, name, submit } = await mountUser()
    expect(save().element.disabled).toBe(true)
    await submit()
    expect(api.to(SAVE)).toHaveLength(0)

    await name().setValue('Pierrot')
    expect(save().element.disabled).toBe(false)
    api.on(SAVE, aUser({ displayName: 'Pierrot' }))
    await submit()
    expect(api.last(SAVE).body).toEqual({ displayName: 'Pierrot' })
    expect(save().element.disabled).toBe(true)
    expect(wrapper.get('h1').text()).toBe('Pierrot')
    expect(wrapper.text()).toContain('Compte enregistré.')
  })

  it('ne compte pas pour un changement une saisie défaite', async () => {
    const { save, name } = await mountUser()
    await name().setValue('Autre')
    await name().setValue('Pierrot la Lune ')
    expect(save().element.disabled).toBe(true)
  })

  it('retire la photo et la bannière à l’enregistrement', async () => {
    const { wrapper, click, submit } = await mountUser()
    // Le bouton disparaît : le focus passe au texte qui remplace l'image.
    await click('Retirer la photo')
    expect(document.activeElement?.textContent).toBe('Aucune photo')
    await click('Retirer la bannière')
    expect(document.activeElement?.textContent).toBe('Aucune bannière')
    expect(api.to(SAVE)).toHaveLength(0)
    await wrapper.get('textarea').setValue('')
    api.on(SAVE, aUser({ avatarUrl: null, coverUrl: null, bio: '' }))
    await submit()
    expect(api.last(SAVE).body).toEqual({ bio: '', removeAvatar: true, removeCover: true })
  })

  it('n’envoie qu’une demande pour deux clics, et garde la frappe entre-temps', async () => {
    const reply = deferred<unknown>()
    const { wrapper, name, submit, save } = await mountUser()
    api.on(SAVE, () => reply.promise)
    await name().setValue('Pierrot')
    await submit()
    await submit()
    expect(api.to(SAVE)).toHaveLength(1)
    await wrapper.get('textarea').setValue('Tapée pendant l’envoi')
    reply.resolve(aUser({ displayName: 'Pierrot' }))
    await flushPromises()
    expect(wrapper.get<HTMLTextAreaElement>('textarea').element.value).toBe('Tapée pendant l’envoi')
    expect(save().element.disabled).toBe(false)
  })

  it('refuse un nom vide sans rien envoyer, jusqu’à sa correction', async () => {
    const refusal = 'Le nom affiché ne peut pas être vide.'
    const { wrapper, name, submit } = await mountUser()
    await name().setValue('   ')
    await submit()
    expect(wrapper.get('main form').text()).toContain(refusal)
    expect(document.activeElement).toBe(name().element)
    expect(api.to(SAVE)).toHaveLength(0)
    await name().setValue('P')
    expect(wrapper.get('main form').text()).not.toContain(refusal)
  })

  it.each([
    ['le refus de l’API', failure(400, 'bio : trop long'), 'bio : trop long'],
    [
      'une panne',
      () => Promise.reject(new AxiosError('Network Error')),
      "L'enregistrement a échoué. Réessaie.",
    ],
  ])('dit %s, et garde la saisie', async (_case, refusal, message) => {
    const { wrapper, name, submit } = await mountUser()
    api.on(SAVE, refusal)
    await name().setValue('Pierrot')
    await submit()
    expect(wrapper.get('main form [role="alert"]').text()).toBe(message)
    expect(name().element.value).toBe('Pierrot')
  })

  it.each([
    ['à l’ouverture', false],
    ['à l’enregistrement', true],
  ])('dit que le compte n’existe plus, %s', async (_case, later) => {
    const gone = failure(404, 'Compte introuvable')
    const { wrapper, name, submit, click, route } = await mountUser(later ? aUser() : gone)
    if (later) {
      api.on(SAVE, gone)
      await name().setValue('Pierrot')
      await submit()
    }
    expect(wrapper.get('h1').text()).toBe("Ce compte n'existe plus.")
    await click('Retour à la liste')
    expect(route().path).toBe('/utilisateurs')
  })

  it('dit une panne au chargement, et réessaie', async () => {
    const { wrapper, click } = await mountUser(failure(500))
    expect(wrapper.get('main [role="alert"]').text()).toContain("L'API ne répond pas")
    api.on(READ, aUser())
    await click('Réessayer')
    expect(wrapper.get('h1').text()).toBe('Pierrot la Lune')
  })

  it('ramène à la liste telle qu’elle était', async () => {
    api.on(LIST, pageOf(aRow())).on(READ, aUser())
    const { click, route } = await mountAdmin('/utilisateurs?q=pie&sort=name')
    await click('Modifier Pierrot la Lune')
    await click('← Utilisateurs')
    expect(route().fullPath).toBe('/utilisateurs?q=pie&sort=name')
  })
})

describe('Une session fermée sur la fiche', () => {
  const reopen = () => api.on(LOGIN, { accessToken: 'neuf', user: anAdmin() })

  it('recharge la fiche qui n’avait pas pu l’être', async () => {
    const { wrapper, signIn } = await mountUser(failure(401))
    api.on(READ, aUser())
    reopen()
    await signIn()
    expect(wrapper.get('h1').text()).toBe('Pierrot la Lune')
  })

  it('garde la saisie, n’annonce aucun succès, et laisse réessayer', async () => {
    const { wrapper, name, submit, signIn } = await mountUser()
    const reply = deferred<unknown>()
    api.on(SAVE, () => reply.promise)
    await name().setValue('Pierrot')
    await submit()
    // Une autre demande ferme la session, puis l'écriture aboutit quand même.
    const { apiClient } = await import('@/api/client')
    api.on('GET /admin/stats', failure(401))
    await apiClient.get('/admin/stats').catch(() => {})
    reply.resolve(aUser({ displayName: 'Pierrot' }))
    await flushPromises()
    expect(wrapper.text()).not.toContain('Compte enregistré.')

    reopen()
    await signIn()
    expect(name().element.value).toBe('Pierrot')
    expect(wrapper.get('main form [role="alert"]').text()).toContain("La session s'est fermée")
    expect(api.to(READ)).toHaveLength(1)
    api.on(SAVE, aUser({ displayName: 'Pierrot' }))
    await submit()
    expect(wrapper.text()).toContain('Compte enregistré.')
  })
})

describe('La suppression d’un compte', () => {
  it('ne se propose pas pour un administrateur', async () => {
    const { wrapper } = await mountUser(aUser({ isAdmin: true }))
    const text = wrapper.get('main').text()
    expect(text).toContain("Un compte administrateur ne se supprime pas d'ici.")
    expect(wrapper.findAll('main button').map((el) => el.text())).not.toContain(
      'Supprimer le compte…',
    )
  })

  it('annonce ce qui part avec le compte', async () => {
    const { box } = await askDeletion()
    const text = box()!.text()
    expect(box()!.get('h2').text()).toBe('Supprimer le compte @pierrot ?')
    expect(text).toContain('3 mixs, avec leurs fichiers')
    expect(text).toContain('1 playlist')
    expect(text).toContain('12 commentaires')
    expect(text).toContain('les fournées n° 4 et 7')
    expect(document.activeElement).toBe(box()!.get('input').element)
  })

  it('n’annonce pas de fournée quand aucune n’est touchée', async () => {
    const { box } = await askDeletion(
      aUser({ deletion: { mixes: 0, playlists: 0, comments: 0, fournees: [] } }),
    )
    expect(box()!.text()).toContain('aucun mix')
    expect(box()!.text()).not.toContain('fournée')
  })

  it.each([
    ['le nom d’utilisateur', aUser(), 'pierrot'],
    ['l’adresse mail, faute de nom', aUser({ username: null }), 'pierrot@example.test'],
  ])('attend %s exact', async (_case, user, word) => {
    const { confirm, type, send } = await askDeletion(user)
    for (const wrong of ['', word.toUpperCase(), word.slice(0, -1), `${word} `]) {
      await type(wrong)
      expect(confirm().element.disabled).toBe(true)
      await send()
    }
    expect(api.to(ERASE)).toHaveLength(0)
    await type(word)
    expect(confirm().element.disabled).toBe(false)
  })

  it('part une seule fois, puis ramène à la liste sans rien demander', async () => {
    const reply = deferred<unknown>()
    const { wrapper, name, click, dialog, route } = await mountUser()
    await name().setValue('Saisie en cours')
    await click('Supprimer le compte…')
    api.on(ERASE, () => reply.promise)
    const box = dialog('Supprimer')!
    await box.get('input').setValue('pierrot')
    await box.get('form').trigger('submit')
    await box.get('form').trigger('submit')
    await flushPromises()
    expect(api.to(ERASE)).toHaveLength(1)
    await box.trigger('cancel')
    expect(box.element.open).toBe(true)

    reply.resolve('')
    await flushPromises()
    expect(route().path).toBe('/utilisateurs')
    expect(wrapper.text()).toContain('Compte supprimé.')
  })

  it('dit le refus de l’API dans la fenêtre, et garde la session', async () => {
    const { box, send, login, auth, press } = await askDeletion(aUser(), 'pierrot')
    api.on(ERASE, failure(403, "Un compte administrateur ne se supprime pas d'ici"))
    await send()
    expect(box()!.get('[role="alert"]').text()).toBe(
      "Un compte administrateur ne se supprime pas d'ici",
    )
    expect(login().exists()).toBe(false)
    expect(auth.accessToken).toBe('jeton')
    await press('Supprimer', 'Annuler')
    expect(box()).toBeUndefined()
  })

  it('repart de zéro quand la fenêtre se rouvre', async () => {
    const { box, send, click, confirm } = await askDeletion(aUser(), 'pierrot')
    api.on(ERASE, failure(500))
    await send()
    expect(box()!.get('[role="alert"]').text()).toBe('La suppression a échoué. Réessaie.')
    await box()!.trigger('cancel')
    await click('Supprimer le compte…')
    expect(confirm().element.disabled).toBe(true)
    expect(box()!.get('[role="alert"]').text()).toBe('')
  })

  it('dit que le compte n’existe plus s’il est déjà parti', async () => {
    const { wrapper, send } = await askDeletion(aUser(), 'pierrot')
    api.on(ERASE, failure(404, 'Compte introuvable'))
    await send()
    expect(wrapper.get('h1').text()).toBe("Ce compte n'existe plus.")
    expect(wrapper.find('main dialog[open]').exists()).toBe(false)
  })
})

describe('Pendant la suppression d’un compte', () => {
  it('ne quitte pas la fiche, et y dit l’échec', async () => {
    const reply = deferred<unknown>()
    const { send, box, router, route } = await askDeletion(aUser(), 'pierrot')
    api.on(ERASE, () => reply.promise)
    await send()
    await router.push('/utilisateurs')
    expect(route().path).toBe('/utilisateurs/u1')
    reply.resolve(failure(500))
    await flushPromises()
    expect(box()!.get('[role="alert"]').text()).toBe('La suppression a échoué. Réessaie.')
    await router.push('/utilisateurs')
    expect(route().path).toBe('/utilisateurs')
  })

  it('garde la fenêtre quand la session se ferme, puis suit le second essai', async () => {
    const { wrapper, send, box, login, signIn } = await askDeletion(aUser(), 'pierrot')
    api.on(ERASE, failure(401))
    await send()
    expect(login().exists()).toBe(true)

    api.on(LOGIN, { accessToken: 'neuf', user: anAdmin() })
    await signIn()
    expect(box()!.get('[role="alert"]').text()).toContain("La session s'est fermée")
    expect(wrapper.text()).not.toContain('Compte supprimé.')

    // La première demande avait abouti.
    api.on(ERASE, failure(404, 'Compte introuvable'))
    await send()
    expect(api.to(ERASE)).toHaveLength(2)
    expect(wrapper.get('h1').text()).toBe("Ce compte n'existe plus.")
  })
})

describe('Quitter une saisie en cours', () => {
  async function typeThenLeave() {
    const admin = await mountUser()
    await admin.name().setValue('Pierrot')
    await admin.click('← Utilisateurs')
    return admin
  }

  it('ne demande rien sans changement', async () => {
    const { click, route } = await mountUser()
    await click('← Utilisateurs')
    expect(route().path).toBe('/utilisateurs')
  })

  it('garde l’adresse et la saisie par « Rester »', async () => {
    const { route, name, press, dialog } = await typeThenLeave()
    expect(dialog('Quitter sans enregistrer')).toBeDefined()
    expect(route().path).toBe('/utilisateurs/u1')
    await press('Quitter sans enregistrer', 'Rester')
    expect(dialog('Quitter sans enregistrer')).toBeUndefined()
    expect(route().path).toBe('/utilisateurs/u1')
    expect(name().element.value).toBe('Pierrot')
  })

  it('part par « Quitter »', async () => {
    const { route, press } = await typeThenLeave()
    await press('Quitter sans enregistrer', 'Quitter')
    expect(route().path).toBe('/utilisateurs')
  })

  it('part de lui-même si l’enregistrement aboutit entre-temps', async () => {
    const reply = deferred<unknown>()
    const { wrapper, name, submit, click, dialog, route } = await mountUser()
    api.on(SAVE, () => reply.promise)
    await name().setValue('Pierrot')
    await submit()
    await click('← Utilisateurs')
    expect(dialog('Quitter sans enregistrer')).toBeDefined()
    reply.resolve(aUser({ displayName: 'Pierrot' }))
    await flushPromises()
    expect(route().path).toBe('/utilisateurs')
    expect(wrapper.text()).toContain('Compte enregistré.')
  })

  it('le demande aussi pour une autre fiche, qui s’ouvre neuve', async () => {
    const { route, router, name, press, dialog } = await mountUser()
    api.on('GET /admin/users/u2', aUser({ id: 'u2', displayName: 'Camille' }))
    await name().setValue('Pierrot')
    void router.push('/utilisateurs/u2')
    await flushPromises()
    expect(dialog('Quitter sans enregistrer')).toBeDefined()
    await press('Quitter sans enregistrer', 'Quitter')
    expect(route().path).toBe('/utilisateurs/u2')
    expect(name().element.value).toBe('Camille')
  })

  it('le demande avant de fermer la session', async () => {
    const { wrapper, name, press, auth, login } = await mountUser()
    await name().setValue('Pierrot')
    const quit = () => wrapper.get('header button').trigger('click')
    await quit()
    await press('Quitter sans enregistrer', 'Rester')
    expect(auth.accessToken).toBe('jeton')
    expect(name().element.value).toBe('Pierrot')
    await quit()
    await press('Quitter sans enregistrer', 'Quitter')
    expect(auth.accessToken).toBeNull()
    expect(login().exists()).toBe(true)
    expect(wrapper.find('main').exists()).toBe(false)
  })

  it('n’ouvre rien sous l’écran de connexion', async () => {
    const { router, route, name, submit, dialog, signIn } = await mountUser()
    api.on(SAVE, failure(401))
    await name().setValue('Pierrot')
    await submit()
    await router.push('/utilisateurs')
    expect(route().path).toBe('/utilisateurs/u1')
    api.on(LOGIN, { accessToken: 'neuf', user: anAdmin() })
    await signIn()
    expect(dialog('Quitter sans enregistrer')).toBeUndefined()
    expect(name().element.value).toBe('Pierrot')
  })

  it('prévient à la fermeture de l’onglet, tant qu’il y a à perdre', async () => {
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    const { name, press, click } = await mountUser()
    expect(closing()).toBe(false)
    await name().setValue('Pierrot')
    expect(closing()).toBe(true)
    await click('← Utilisateurs')
    await press('Quitter sans enregistrer', 'Quitter')
    expect(closing()).toBe(false)
  })
})
