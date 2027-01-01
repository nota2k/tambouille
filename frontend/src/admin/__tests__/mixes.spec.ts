import { flushPromises } from '@vue/test-utils'
import { AxiosError } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import { aMix, api, author, chooseFile, deferred, failure, type ApiCall } from '@/__tests__/harness'
import type { AdminMix, AdminMixRow } from '../types'
import { anAdmin, mountAdmin, useAdminHarness } from './harness'

useAdminHarness()

const LIST = 'GET /admin/mixes'
const OWNERS = 'GET /admin/users'
const READ = 'GET /admin/mixes/m1'
const SAVE = 'PATCH /admin/mixes/m1'
const SOURCE = 'POST /admin/mixes/m1/source'
const ERASE = 'DELETE /admin/mixes/m1'
const LOGIN = 'POST /auth/login'

const pierrot = author({ id: 'u1', username: 'pierrot', displayName: 'Pierrot la Lune' })

const aRow = (over: Partial<AdminMixRow> = {}): AdminMixRow => ({
  id: 'm1',
  title: 'Mon mix',
  slug: 'mon-mix',
  artist: 'Nota',
  coverUrl: 'covers/c.jpg',
  sourceType: null,
  playsCount: 1234,
  createdAt: '2026-12-04T12:00:00.000Z',
  user: { id: 'u1', username: 'pierrot', displayName: 'Pierrot la Lune' },
  ...over,
})

const aSheet = (over: Partial<AdminMix> = {}): AdminMix => ({
  ...aMix({
    title: 'Mon mix',
    slug: 'mon-mix',
    artist: 'Nota',
    playsCount: 1234,
    createdAt: '2026-12-04T12:00:00.000Z',
    user: pierrot,
  }),
  fournees: [],
  ...over,
})

const pageOf = (items: object[], over: object = {}) => ({
  items,
  total: items.length,
  page: 1,
  limit: 25,
  totalPages: 1,
  ...over,
})

const anOwner = (id: string, username: string | null, mixesCount = 1) => ({
  id,
  username,
  displayName: `Nom de ${id}`,
  mixesCount,
})

const reopen = () => api.on(LOGIN, { accessToken: 'neuf', user: anAdmin() })

async function mountList(path = '/mix', rows = [aRow()]) {
  api.on(LIST, pageOf(rows))
  const admin = await mountAdmin(path)
  const select = (label: string) => {
    const id = admin.wrapper
      .findAll('label')
      .find((el) => el.text() === label)!
      .attributes('for')
    return admin.wrapper.get<HTMLSelectElement>(`#${id}`)
  }
  const options = (label: string) =>
    select(label)
      .findAll('option')
      .map((el) => el.text())
  const choose = async (label: string, value: string) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await select(label).setValue(value)
    vi.advanceTimersByTime(300)
    vi.useRealTimers()
    await flushPromises()
  }
  return { ...admin, select, options, choose }
}

async function mountMix(mix: unknown = aSheet()) {
  api.on(READ, mix).on(LIST, pageOf([])).on(OWNERS, pageOf([])).on('GET /mixes/tags', [])
  const admin = await mountAdmin('/mix/m1')
  const { wrapper } = admin
  const save = () => wrapper.get<HTMLButtonElement>('button[type="submit"][form]')
  const title = () => wrapper.get<HTMLInputElement>('main form input[required]')
  const submit = async () => {
    await wrapper.get('main form').trigger('submit')
    await flushPromises()
  }
  /** La fenêtre ouverte dont le titre contient ce texte. */
  const dialog = (text: string) =>
    wrapper
      .findAll<HTMLDialogElement>('main dialog')
      .find((el) => el.element.open && el.get('h2').text().includes(text))
  const press = async (text: string, label: string) => {
    const found = dialog(text)!
      .findAll('button')
      .find((el) => el.text() === label)
    await found!.trigger('click')
    await flushPromises()
  }
  return { ...admin, save, title, submit, dialog, press }
}

async function askDeletion(mix?: AdminMix) {
  const admin = await mountMix(mix)
  await admin.click('Supprimer le mix…')
  const box = () => admin.dialog('Supprimer ce mix ?')
  const send = async () => {
    await box()!.get('form').trigger('submit')
    await flushPromises()
  }
  return { ...admin, box, send }
}

describe('La liste des mix', () => {
  it('montre chaque mix, et mène à sa fiche', async () => {
    const { wrapper } = await mountList('/mix', [
      aRow(),
      aRow({
        id: 'm2',
        title: 'Ailleurs',
        artist: null,
        coverUrl: null,
        sourceType: 'mixcloud',
        playsCount: 0,
        user: { id: 'u2', username: null, displayName: 'Camille' },
      }),
    ])
    const [first, second] = wrapper.findAll('tbody tr')
    for (const text of ['Mon mix', 'Nota', '@pierrot', '4 déc. 2026']) {
      expect(first!.text()).toContain(text)
    }
    expect(first!.get('[data-label="Écoutes"]').text()).toBe((1234).toLocaleString('fr-FR'))
    expect(first!.get('img').attributes('src')).toContain('covers/c.jpg')
    expect(first!.get('a').attributes('href')).toBe('/mix/m1')
    expect(first!.get('a[aria-label]').attributes('aria-label')).toBe('Modifier Mon mix')

    expect(second!.text()).toContain('Sans artiste')
    expect(second!.text()).toContain('Camille')
    expect(second!.text()).not.toContain('@')
    expect(second!.get('img').attributes('src')).toContain('placeholder')
    const plays = second!.get('[data-label="Écoutes"]')
    expect(plays.get('[aria-hidden="true"]').text()).toBe('–')
    expect(plays.get('.sr-only').text()).toBe('Lu depuis une autre plateforme')
    expect(wrapper.get('main').text()).toContain('2 mixs')
  })

  it('lit ses filtres dans l’adresse', async () => {
    api.on(OWNERS, pageOf([anOwner('u1', 'pierrot')]))
    const { select } = await mountList('/mix?q=dub&userId=u1&cover=none&sort=plays')
    expect(api.last(LIST).params).toEqual({ q: 'dub', userId: 'u1', cover: 'none', sort: 'plays' })
    expect(select('Titulaire').element.value).toBe('u1')
    expect(select('Pochette').element.value).toBe('none')
    expect(select('Trier par').element.value).toBe('plays')
  })

  it('écrit ses filtres dans l’adresse', async () => {
    api.on(OWNERS, pageOf([anOwner('u1', 'pierrot')]))
    const { choose, route } = await mountList()
    await choose('Titulaire', 'u1')
    await choose('Pochette', 'none')
    await choose('Trier par', 'title')
    expect(route().query).toEqual({ userId: 'u1', cover: 'none', sort: 'title' })
    await choose('Pochette', '')
    expect(api.last(LIST).params).toEqual({ userId: 'u1', sort: 'title' })
  })

  it('le dit quand rien ne correspond, ou quand l’API est en panne', async () => {
    const { wrapper, click } = await mountList('/mix?q=zzz', [])
    expect(wrapper.get('main').text()).toContain('Aucun mix ne correspond.')
    api.on(LIST, failure(500))
    await click('Utilisateurs')
    await click('Mixs')
    expect(wrapper.get('main [role="alert"]').text()).toContain("L'API ne répond pas")
    api.on(LIST, pageOf([aRow()]))
    await click('Réessayer')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('relit les mix sans pochette quand l’un d’eux vient d’en recevoir une', async () => {
    api.on(READ, aSheet()).on(OWNERS, pageOf([])).on('GET /mixes/tags', [])
    const { wrapper, click, route } = await mountList('/mix?cover=none')
    await click('Modifier Mon mix')
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:c')
    await chooseFile(wrapper.get('input[type="file"]'), new File(['c'], 'c.png'))
    api.on(SAVE, {}).on(READ, aSheet({ coverUrl: 'covers/c.jpg' }))
    await wrapper.get('main form').trigger('submit')
    await flushPromises()
    api.on(LIST, pageOf([]))
    await click('← Mixs')
    expect(route().fullPath).toBe('/mix?cover=none')
    expect(wrapper.get('main').text()).toContain('Aucun mix ne correspond.')
  })
})

describe('Le filtre « Titulaire »', () => {
  it('lit les comptes page après page, et ne garde que ceux qui ont un mix', async () => {
    api.on(OWNERS, ({ params }: ApiCall) =>
      params?.page === 2
        ? pageOf([anOwner('u3', 'agnes'), anOwner('u4', null)], { totalPages: 2 })
        : pageOf([anOwner('u1', 'pierrot'), anOwner('u2', 'muette', 0)], { totalPages: 2 }),
    )
    const { options } = await mountList()
    expect(api.to(OWNERS).map((call) => call.params)).toEqual([
      { sort: 'name', page: 1 },
      { sort: 'name', page: 2 },
    ])
    expect(options('Titulaire')).toEqual(['Tous', 'agnes', 'Nom de u4', 'pierrot'])
  })

  it('nomme le compte demandé, même sans mix ou inconnu', async () => {
    api.on(OWNERS, pageOf([anOwner('u2', 'muette', 0)]))
    const known = await mountList('/mix?userId=u2', [])
    expect(known.options('Titulaire')).toEqual(['Tous', 'muette'])
    expect(known.select('Titulaire').element.value).toBe('u2')
    const unknown = await mountList('/mix?userId=parti', [])
    expect(unknown.options('Titulaire')).toEqual(['Tous', 'Compte inconnu'])
    expect(unknown.select('Titulaire').element.value).toBe('parti')
  })

  it('ne dit pas inconnu un compte qui n’a pas pu être lu', async () => {
    api.on(OWNERS, failure(500))
    const { options } = await mountList('/mix?userId=u1')
    expect(options('Titulaire')).toEqual(['Tous', 'Compte non chargé'])
  })

  it('dit que la liste est incomplète, et la relit à la demande', async () => {
    api.on(OWNERS, failure(500))
    const { wrapper, options, click } = await mountList()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.get('[role="search"]').text()).toContain('Liste incomplète')
    api.on(OWNERS, pageOf([anOwner('u1', 'pierrot')]))
    await click('Relire les comptes')
    expect(options('Titulaire')).toEqual(['Tous', 'pierrot'])
    expect(wrapper.get('[role="search"]').text()).not.toContain('Liste incomplète')
  })

  it('se relit quand la session rouvre', async () => {
    api.on(OWNERS, failure(401))
    const { signIn, options } = await mountList()
    api.on(OWNERS, pageOf([anOwner('u1', 'pierrot')]))
    reopen()
    await signIn()
    expect(options('Titulaire')).toEqual(['Tous', 'pierrot'])
  })
})

describe('La fiche d’un mix', () => {
  it('montre ce qui ne se modifie pas, et mène au site', async () => {
    const { wrapper } = await mountMix(aSheet({ fournees: [4, 7] }))
    expect(wrapper.get('h1').text()).toBe('Mon mix')
    const facts = wrapper.get('dl')
    for (const text of [
      '@pierrot',
      '4 déc. 2026',
      (1234).toLocaleString('fr-FR'),
      'N° 4 et 7',
      '/mixes/pierrot/mon-mix',
    ]) {
      expect(facts.text()).toContain(text)
    }
    expect(facts.get('a').attributes('href')).toBe('/utilisateurs/u1')
    const link = wrapper.get('aside a[target="_blank"]')
    expect(link.attributes('href')).toBe('https://site.test/mixes/pierrot/mon-mix')
    expect(link.text()).toContain('Voir sur le site ↗')
  })

  it('montre un mix lu ailleurs, hors fournée, d’un titulaire sans nom', async () => {
    const { wrapper } = await mountMix(
      aSheet({
        audioUrl: null,
        sourceType: 'mixcloud',
        sourceRef: '/nota/mon-mix/',
        user: { ...pierrot, username: null },
      }),
    )
    const aside = wrapper.get('aside')
    expect(aside.text()).toContain('Non comptées, lu depuis Mixcloud')
    expect(aside.text()).toContain('Aucune')
    expect(aside.text()).toContain('Pierrot la Lune')
    expect(aside.text()).not.toContain('null')
    expect(aside.find('a[target="_blank"]').exists()).toBe(false)
  })

  it('enregistre, recharge la fiche et l’annonce', async () => {
    const { wrapper, save, title, submit } = await mountMix()
    expect(save().element.disabled).toBe(true)
    expect(save().attributes('form')).toBe(wrapper.get('main form').attributes('id'))
    await title().setValue('Mon mix corrigé')
    expect(save().element.disabled).toBe(false)

    api.on(SAVE, {}).on(READ, aSheet({ title: 'Mon mix corrigé', fournees: [9] }))
    await submit()
    expect((api.last(SAVE).body as FormData).get('title')).toBe('Mon mix corrigé')
    expect(api.to(READ)).toHaveLength(2)
    expect(wrapper.get('h1').text()).toBe('Mon mix corrigé')
    expect(wrapper.get('dl').text()).toContain('N° 9')
    expect(wrapper.text()).toContain('Mix enregistré.')
    expect(save().element.disabled).toBe(true)
  })

  it('n’envoie qu’une demande pour deux clics', async () => {
    const reply = deferred<unknown>()
    const { title, submit, save } = await mountMix()
    api.on(SAVE, () => reply.promise)
    await title().setValue('Autre')
    await submit()
    await submit()
    expect(api.to(SAVE)).toHaveLength(1)
    expect(save().text()).toBe('Enregistrement…')
    reply.resolve({})
    await flushPromises()
    expect(save().text()).toBe('Enregistrer')
  })

  it('ne change aucun champ quand la fiche relue trouve une saisie', async () => {
    const reading = deferred<unknown>()
    const { wrapper, title, submit, save } = await mountMix()
    api.on(SAVE, {}).on(READ, () => reading.promise)
    await title().setValue('Enregistré')
    await submit()
    await title().setValue('Tapé ensuite')
    reading.resolve(aSheet({ title: 'Enregistré', artist: 'Autre artiste' }))
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Enregistré')
    expect(title().element.value).toBe('Tapé ensuite')
    expect(wrapper.findAll<HTMLInputElement>('main form input')[1]!.element.value).toBe('Nota')
    expect(save().element.disabled).toBe(false)
  })

  it('suit la plus récente de deux relectures', async () => {
    const slow = deferred<unknown>()
    const { title, submit } = await mountMix()
    api.on(SAVE, {}).on(READ, () => slow.promise)
    await title().setValue('Un')
    await submit()
    api.on(READ, aSheet({ title: 'Deux' }))
    await title().setValue('Deux')
    await submit()
    slow.resolve(aSheet({ title: 'Un' }))
    await flushPromises()
    expect(title().element.value).toBe('Deux')
  })

  it('reste sur le message quand la pochette n’a pas pu être importée', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')
    const { wrapper, click, submit, save } = await mountMix(
      aSheet({ sourcePageUrl: 'https://src.test/12' }),
    )
    api.on(SOURCE, {
      title: 'Titre source',
      description: '',
      tags: [],
      tracklist: [],
      coverSourceUrl: 'https://src.test/c.jpg',
    })
    api.on(SAVE, { pochetteNonImportee: true })
    await click('Récupérer depuis la source')
    await submit()
    expect(wrapper.get('main form').text()).toContain('Enregistré, sauf la pochette')
    expect(wrapper.get('[role="status"]').text()).toBe('Mix enregistré, sauf la pochette.')
    expect(api.to(READ)).toHaveLength(1)
    expect(save().element.disabled).toBe(true)
    expect((scrolled.mock.contexts[0] as Element).textContent).toContain('sauf la pochette')
  })

  it.each([
    ['le refus de l’API', failure(400, 'titre : trop long'), 'titre : trop long'],
    ['une panne', () => Promise.reject(new AxiosError('Network Error')), 'Échec de la mise à jour'],
  ])('dit %s, et garde la saisie', async (_case, refusal, message) => {
    const { wrapper, title, submit } = await mountMix()
    api.on(SAVE, refusal)
    await title().setValue('Autre')
    await submit()
    expect(wrapper.get('main form').text()).toContain(message)
    expect(wrapper.get('[role="status"]').text()).toBe('')
    expect(title().element.value).toBe('Autre')
  })

  it.each([
    ['à l’ouverture', false],
    ['à l’enregistrement', true],
  ])('dit que le mix n’existe plus, %s', async (_case, later) => {
    const gone = failure(404, 'Mix not found')
    const { wrapper, title, submit, click, route } = await mountMix(later ? aSheet() : gone)
    if (later) {
      api.on(SAVE, gone)
      await title().setValue('Autre')
      await submit()
    }
    expect(wrapper.get('h1').text()).toBe("Ce mix n'existe plus.")
    await click('Retour à la liste')
    expect(route().path).toBe('/mix')
  })

  it('dit que le mix n’existe plus, à la relecture de sa source', async () => {
    const { wrapper, click } = await mountMix(aSheet({ sourcePageUrl: 'https://src.test/12' }))
    const gone = failure(404, 'Mix not found')
    api.on(SOURCE, gone).on(READ, gone)
    await click('Récupérer depuis la source')
    expect(wrapper.get('h1').text()).toBe("Ce mix n'existe plus.")
    expect(wrapper.text()).not.toContain('Mix not found')
  })

  it('garde la fiche et la saisie quand seul l’épisode a quitté sa source', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')
    const { wrapper, title, click } = await mountMix(
      aSheet({ sourcePageUrl: 'https://src.test/12' }),
    )
    await title().setValue('Autre')
    api.on(SOURCE, failure(404, "Cet épisode n'est plus dans le flux"))
    await click('Récupérer depuis la source')
    expect(wrapper.get('main form').text()).toContain("Cet épisode n'est plus dans le flux")
    expect(title().element.value).toBe('Autre')
    expect(scrolled).not.toHaveBeenCalled()
  })

  it('dit une panne au chargement, et réessaie', async () => {
    const { wrapper, click } = await mountMix(failure(500))
    expect(wrapper.get('main [role="alert"]').text()).toContain("L'API ne répond pas")
    api.on(READ, aSheet())
    await click('Réessayer')
    expect(wrapper.get('h1').text()).toBe('Mon mix')
  })

  it('demande avant de quitter une saisie en cours', async () => {
    const { title, click, press, route } = await mountMix()
    await title().setValue('Autre')
    await click('← Mixs')
    await press('Quitter sans enregistrer', 'Rester')
    expect(route().path).toBe('/mix/m1')
    expect(title().element.value).toBe('Autre')
    await click('← Mixs')
    await press('Quitter sans enregistrer', 'Quitter')
    expect(route().path).toBe('/mix')
  })

  it('dit que le mix n’existe plus, même quand on allait partir', async () => {
    const reply = deferred<unknown>()
    const { wrapper, title, submit, click, dialog, route } = await mountMix()
    api.on(SAVE, () => reply.promise)
    await title().setValue('Autre')
    await submit()
    await click('← Mixs')
    expect(dialog('Quitter sans enregistrer')).toBeDefined()
    reply.resolve(failure(404, 'Mix not found'))
    await flushPromises()
    expect(route().path).toBe('/mix/m1')
    expect(wrapper.get('h1').text()).toBe("Ce mix n'existe plus.")
    await click('Retour à la liste')
    expect(route().path).toBe('/mix')
  })

  it('garde la saisie quand la session se ferme, et laisse réessayer', async () => {
    const { wrapper, title, submit, signIn } = await mountMix()
    api.on(SAVE, failure(401, 'Unauthorized'))
    await title().setValue('Autre')
    await submit()
    reopen()
    await signIn()
    expect(title().element.value).toBe('Autre')
    expect(wrapper.get('main form').text()).toContain("La session s'est fermée avant la réponse.")
    api.on(SAVE, {}).on(READ, aSheet({ title: 'Autre' }))
    await submit()
    expect(wrapper.text()).toContain('Mix enregistré.')
  })
})

describe('La suppression d’un mix', () => {
  it('nomme le mix, son titulaire, et aucune fournée s’il n’y en a pas', async () => {
    const { box } = await askDeletion()
    expect(box()!.text()).toContain('Mon mix, de @pierrot.')
    expect(box()!.text()).toContain("C'est définitif")
    expect(box()!.text()).not.toContain('fournée')
  })

  it.each([
    [[4], 'Ce mix est dans la fournée n° 4, qui le perdra.'],
    [[2, 4, 7], 'Ce mix est dans les fournées n° 2, 4 et 7, qui le perdront.'],
  ])('nomme les fournées %j', async (fournees, text) => {
    const { box } = await askDeletion(aSheet({ fournees }))
    expect(box()!.text()).toContain(text)
  })

  it('part une seule fois, puis ramène à la liste sans rien demander', async () => {
    const reply = deferred<unknown>()
    const { wrapper, title, click, dialog, route, router } = await mountMix()
    await title().setValue('Saisie en cours')
    await click('Supprimer le mix…')
    api.on(ERASE, () => reply.promise)
    const form = dialog('Supprimer ce mix ?')!.get('form')
    await form.trigger('submit')
    await form.trigger('submit')
    await flushPromises()
    expect(api.to(ERASE)).toHaveLength(1)
    await router.push('/mix')
    expect(route().path).toBe('/mix/m1')

    reply.resolve('')
    await flushPromises()
    expect(route().path).toBe('/mix')
    expect(wrapper.text()).toContain('Mix supprimé.')
  })

  it('ne ramène pas à la liste une fois la fiche quittée', async () => {
    const saving = deferred<unknown>()
    const deleting = deferred<unknown>()
    const { title, submit, click, dialog, route, router } = await mountMix()
    api.on(SAVE, () => saving.promise).on(ERASE, () => deleting.promise)
    await title().setValue('Autre')
    await submit()
    await click('Supprimer le mix…')
    await dialog('Supprimer ce mix ?')!.get('form').trigger('submit')
    // L'enregistrement apprend le premier que le mix est parti : la fiche se libère.
    saving.resolve(failure(404, 'Mix not found'))
    await flushPromises()
    await router.push('/')
    deleting.resolve('')
    await flushPromises()
    expect(route().path).toBe('/')
  })

  it('dit le refus de l’API dans la fenêtre, puis que le mix est déjà parti', async () => {
    const { wrapper, box, send } = await askDeletion()
    api.on(ERASE, failure(500))
    await send()
    expect(box()!.get('[role="alert"]').text()).toBe('La suppression a échoué. Réessaie.')
    api.on(ERASE, failure(404, 'Mix not found'))
    await send()
    expect(wrapper.get('h1').text()).toBe("Ce mix n'existe plus.")
    expect(wrapper.find('main dialog[open]').exists()).toBe(false)
  })
})
