import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  aFournee,
  aMix,
  anAccount,
  api,
  ApiFailure,
  deferred,
  failure,
  render,
  setMatchMedia,
  useHarness,
} from '@/__tests__/harness'
import FourneePreview from '@/components/FourneePreview.vue'
import { useFournee } from '@/composables/useFournee'
import type { AdminFournee } from '@/types'
import {
  couvrirLaPage,
  reinitialiserPourTest,
  useTransitionDePage,
} from '@/composables/useTransitionDePage'
import { positionDeDefilement } from '@/router/scroll'
import FourneeEditView from '../FourneeEditView.vue'

useHarness()

const LIST = 'GET /admin/fournees'
const ONE = 'GET /admin/fournees/fo1'
const CREATE = 'POST /admin/fournees'
const SAVE = 'PATCH /admin/fournees/fo1'
const PUBLISH = 'POST /admin/fournees/fo1/publish'
const PAUSE = 'POST /admin/fournees/fo1/pause'
const DELETE = 'DELETE /admin/fournees/fo1'

const admin = anAccount({ isAdmin: true })
const mixes = (count: number) =>
  Array.from({ length: count }, (_, i) => aMix({ id: `f${i + 1}`, title: `Mix ${i + 1}` }))

/** Une autre fournée, qui ne croise pas les dates de celle qu'on édite. */
const n20 = (over: Partial<AdminFournee> = {}) =>
  aFournee({
    id: 'fo20',
    number: 20,
    title: 'I want WANT !',
    status: 'published',
    startsOn: '2026-11-14',
    endsOn: '2026-12-12',
    ...over,
  })

const confirm = vi.fn<(message: string) => boolean>()

beforeEach(() => {
  confirm.mockReset().mockReturnValue(true)
  vi.stubGlobal('confirm', confirm)
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T12:00:00Z') })
})

async function mountAt(at: string) {
  const view = await render(FourneeEditView, { as: admin, at, asPage: true })
  const { wrapper, router } = view
  // La même vue sert les deux adresses, comme dans l'application. L'autre seulement :
  // remplacer la route ouverte ferait prendre un changement de fournée pour une sortie.
  const isNew = at.endsWith('/nouvelle')
  router.addRoute({
    path: isNew ? '/settings/fournees/:id' : '/settings/fournees/nouvelle',
    name: isNew ? 'fournee-edit' : 'fournee-new',
    component: FourneeEditView,
  })
  const field = (name: string) =>
    wrapper.get<HTMLInputElement | HTMLTextAreaElement>(`#fournee-${name}`)
  const type = (name: string, value: string | number) => field(name).setValue(value)
  /** L'erreur affichée sous un champ, par le lien que lit un lecteur d'écran. */
  const errorOf = (name: string) => {
    const control = field(name)
    if (control.attributes('aria-invalid') !== 'true') return null
    const ids = control.attributes('aria-describedby')?.split(' ') ?? []
    const id = ids.find((candidate) => candidate.endsWith('-error'))
    return id ? wrapper.get(`#${id}`).text() : null
  }
  const preview = () => wrapper.getComponent(FourneePreview)
  const labels = () => wrapper.findAll('button').map((el) => el.text().trim())
  const chosen = () => wrapper.findAll('[data-mix]').map((el) => el.attributes('data-mix'))
  const writes = () => api.calls.filter(({ method }) => method !== 'GET')
  const search = async (q: string) => {
    // L'heure ne recule jamais : Vue écarterait les clics « d'avant » le rendu.
    vi.useFakeTimers({ now: Date.now() })
    await type('mixIds', q)
    await vi.advanceTimersByTimeAsync(300)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
    await flushPromises()
  }
  return { ...view, field, type, errorOf, preview, labels, chosen, writes, search }
}

/** Ouvre une fournée enregistrée, et fait répondre l'API à ses écritures. */
function open(over: Partial<AdminFournee> = {}, others: AdminFournee[] = [n20()]) {
  let stored = aFournee(over)
  const answer = (change: (body: Record<string, unknown>) => Partial<AdminFournee>) => {
    return ({ body }: { body: unknown }) => {
      const { mixIds: _, ...fields } = (body ?? {}) as Record<string, unknown>
      stored = { ...stored, ...fields, ...change(body as Record<string, unknown>) }
      return stored
    }
  }
  const known = [...stored.mixes, ...mixes(5), aMix({ id: 'm9', title: 'Aubes' })]
  api
    .on(LIST, { items: [stored, ...others] })
    .on(ONE, stored)
    .on(
      SAVE,
      answer(({ mixIds }) => ({
        mixes: (mixIds as string[]).map((id) => known.find((mix) => mix.id === id)!),
      })),
    )
    .on(
      PUBLISH,
      answer(() => ({ status: 'published' })),
    )
    .on(
      PAUSE,
      answer(() => ({ status: 'paused' })),
    )
    .on(DELETE, '')
  return mountAt('/settings/fournees/fo1')
}

function openNew(others: AdminFournee[] = [n20()]) {
  api.on(LIST, { items: others }).on(CREATE, ({ body }: { body: unknown }) => {
    const { mixIds: _, ...fields } = body as Record<string, unknown>
    return aFournee({ ...fields, mixes: [] })
  })
  return mountAt('/settings/fournees/nouvelle')
}

describe('FourneeEditView, une nouvelle fournée', () => {
  it('propose le numéro suivant et le nom du compte, sans rien créer', async () => {
    const { field, writes, labels } = await openNew([
      n20({ id: 'a', number: 7 }),
      n20({ id: 'b', number: 20 }),
    ])
    expect(field('number').element.value).toBe('21')
    expect(field('curator').element.value).toBe('Nelly')
    expect(labels()).not.toContain('Supprimer')
    expect(writes()).toEqual([])
  })

  it('commence à un quand il n’y en a aucune', async () => {
    const { field } = await openNew([])
    expect(field('number').element.value).toBe('1')
  })

  it('se crée à l’enregistrement, puis ouvre son adresse sans rien perdre ni demander', async () => {
    const { wrapper, route, type, field, click, writes, labels } = await openNew()
    const input = field('title').element
    await type('title', 'Sous la neige')
    await click('Enregistrer')

    expect(writes().map(({ method, url }) => `${method} ${url}`)).toEqual([CREATE])
    expect(api.last(CREATE).body).toEqual({
      number: 21,
      layout: 'large',
      title: 'Sous la neige',
      period: '',
      color: '#ff2d6f',
      inverted: false,
      curator: 'Nelly',
      intro: '',
      startsOn: null,
      endsOn: null,
      mixIds: [],
    })
    expect(route().fullPath).toBe('/settings/fournees/fo1')
    expect(confirm).not.toHaveBeenCalled()
    // Le même champ, et non un formulaire rouvert.
    expect(field('title').element).toBe(input)
    expect(input.value).toBe('Sous la neige')
    expect(wrapper.get('[role="status"]').text()).toBe('Brouillon enregistré')
    expect(labels()).toContain('Supprimer')

    // La suite enregistre la fournée créée, et la sortie reste gardée.
    api.on(SAVE, aFournee())
    await type('title', 'Autre')
    confirm.mockReturnValue(false)
    await click('← Réglages')
    expect(confirm).toHaveBeenCalledOnce()
    await click('Enregistrer')
    expect(api.to(CREATE)).toHaveLength(1)
    expect(api.to(SAVE)).toHaveLength(1)
  })

  it('ne se crée qu’une fois sur un double clic, le formulaire étant fermé entre-temps', async () => {
    const { wrapper, field, button } = await openNew()
    const answer = deferred<unknown>()
    api.on(CREATE, () => answer.promise)
    void button('Enregistrer').trigger('click')
    void button('Enregistrer').trigger('click')
    await flushPromises()
    expect(api.to(CREATE)).toHaveLength(1)
    const closed = () => field('title').element.closest('fieldset[disabled]') !== null
    expect(closed()).toBe(true)
    expect(button('Publier').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[role="status"]').text()).toBe('Enregistrement…')

    answer.resolve(aFournee())
    await flushPromises()
    expect(closed()).toBe(false)
  })

  it('ne ramène pas à la fournée qui l’a quittée pendant la création', async () => {
    const { route, click, button, type } = await openNew()
    const answer = deferred<unknown>()
    api.on(CREATE, () => answer.promise)
    await type('title', 'Partie')
    void button('Enregistrer').trigger('click')
    await flushPromises()
    await click('← Réglages')
    answer.resolve(aFournee())
    await flushPromises()
    expect(route().name).toBe('settings')
  })

  it('se publie d’un seul geste : créée, puis publiée', async () => {
    const { wrapper, type, click, writes, search, chosen } = await openNew()
    const [a, b, c, d] = mixes(4)
    api
      .on('GET /mixes', { items: [a, b, c, d] })
      .on(CREATE, aFournee({ layout: 'large', mixes: mixes(4) }))
      .on(PUBLISH, aFournee({ layout: 'large', mixes: mixes(4), status: 'published' }))
    for (const title of ['Mix 1', 'Mix 2', 'Mix 3', 'Mix 4']) {
      await search(title)
      await click(`Ajouter « ${title} »`)
    }
    expect(chosen()).toEqual(['f1', 'f2', 'f3', 'f4'])
    await type('title', 'Sous la neige')
    await type('period', 'Tout janvier')
    await type('intro', 'Une phrase.')
    await type('startsOn', '2027-01-04')
    await type('endsOn', '2027-01-31')
    await click('Programmer')
    expect(writes().map(({ method, url }) => `${method} ${url}`)).toEqual([CREATE, PUBLISH])
    expect(wrapper.get('[role="status"]').text()).toBe('Programmée pour le 4 janv. 2027')
  })
})

describe('FourneeEditView, l’aperçu', () => {
  it('suit la saisie sans rien enregistrer', async () => {
    const { preview, type, click, writes } = await open()
    await type('title', 'Danser tout droit')
    await type('color', '#aabbcc')
    expect(preview().get('h2').text()).toBe('Danser tout droit')
    expect(preview().get('section').attributes('style')).toMatch(/#aabbcc|rgb\(170, 187, 204\)/)

    await click('Descendre « Mix f1 »')
    const cards = preview()
      .findAll('li')
      .map((li) => li.text())
    expect(cards[0]).toContain('Mix f2')
    expect(cards[1]).toContain('Mix f1')

    await click('Noir')
    expect(preview().get('section').attributes('style')).toMatch(/#000000|rgb\(0, 0, 0\)|black/)
    expect(writes()).toEqual([])
  })

  it('laisse un texte d’attente aux champs vides, et n’offre rien à cliquer', async () => {
    const { preview } = await openNew()
    expect(preview().text()).toContain('Titre de la fournée')
    expect(preview().text()).toContain('Période')
    expect(preview().text()).toContain("Le texte d'intention.")
    expect(preview().find('[inert]').exists()).toBe(true)
  })

  it('garde la dernière couleur et le dernier numéro valides', async () => {
    const { preview, type, errorOf } = await open()
    const before = preview().get('section').attributes('style')
    await type('color', '#2D5')
    expect(errorOf('color')).toBe('exemple : #2D5FA8')
    expect(preview().get('section').attributes('style')).toBe(before)
    await type('number', '')
    expect(preview().text()).toContain('La fournée n°21')
  })

  it.each([
    [true, 'scale(0.5)'],
    [false, undefined],
  ])('se réduit à sa colonne à partir de `lg` seulement (%s)', async (wide, transform) => {
    setMatchMedia(wide)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(640)
    const { preview } = await open()
    const style = preview().get('[inert]').attributes('style') ?? ''
    if (transform) expect(style).toContain(transform)
    else expect(style).not.toContain('scale')
  })

  it('passe en grand, et revient', async () => {
    const { click, labels } = await open()
    await click('Voir en grand')
    expect(labels()).toContain('Réduire')
    await click('Réduire')
    expect(labels()).toContain('Voir en grand')
  })
})

describe('FourneeEditView, les mix', () => {
  it('cherche, n’offre plus un mix déjà choisi, et ajoute', async () => {
    const { wrapper, search, click, chosen, labels } = await open({ mixes: mixes(3) })
    expect(wrapper.text()).toContain('3 mix sur 5')
    api.on('GET /mixes', { items: [...mixes(1), aMix({ id: 'm9', title: 'Aubes' })] })
    await search(' aubes ')
    expect(api.last('GET /mixes').params).toMatchObject({ q: 'aubes' })
    const offers = () => wrapper.findAll('[data-offer]').map((el) => el.attributes('data-offer'))
    expect(offers()).toEqual(['m9'])

    await click('Ajouter « Aubes »')
    expect(chosen()).toEqual(['f1', 'f2', 'f3', 'm9'])
    expect(wrapper.text()).toContain('4 mix sur 5')
    expect(labels()).not.toContain('Ajouter « Aubes »')
    expect(document.activeElement?.id).toBe('fournee-mixIds')
  })

  it('attend la fin de la frappe, et ignore une réponse dépassée', async () => {
    const { wrapper, search, type } = await open({ mixes: [] })
    const slow = deferred<unknown>()
    api.on('GET /mixes', ({ params }: { params: { q: string } }) =>
      params.q === 'lent' ? slow.promise : { items: [aMix({ id: 'm9', title: 'Aubes' })] },
    )
    vi.useFakeTimers({ now: Date.now() })
    await type('mixIds', 'le')
    await vi.advanceTimersByTimeAsync(200)
    expect(api.to('GET /mixes')).toHaveLength(0)
    await search('lent')
    await search('aubes')
    slow.resolve({ items: [aMix({ id: 'm8', title: 'Trop tard' })] })
    await flushPromises()
    expect(wrapper.text()).toContain('Aubes')
    expect(wrapper.text()).not.toContain('Trop tard')
  })

  it('dit quand rien n’est trouvé, quand tout est déjà pris et quand la recherche échoue', async () => {
    const { wrapper, search } = await open({ mixes: mixes(2) })
    api.on('GET /mixes', { items: [] })
    await search('zzz')
    expect(wrapper.text()).toContain('Aucun mix trouvé')
    api.on('GET /mixes', { items: mixes(2) })
    await search('mix')
    expect(wrapper.text()).toContain('déjà dans la fournée')
    api.on('GET /mixes', failure(500, 'Internal server error'))
    await search('panne')
    expect(wrapper.text()).toContain('La recherche a échoué')
  })

  it('monte, descend et retire, en gardant le focus à portée', async () => {
    const { click, chosen, button } = await open({ mixes: mixes(3) })
    const focused = () => document.activeElement?.getAttribute('aria-label')
    expect(button('Monter « Mix 1 »').attributes('disabled')).toBeDefined()
    expect(button('Descendre « Mix 3 »').attributes('disabled')).toBeDefined()

    await click('Monter « Mix 3 »')
    expect(chosen()).toEqual(['f1', 'f3', 'f2'])
    expect(focused()).toBe('Monter « Mix 3 »')
    await click('Monter « Mix 3 »')
    expect(chosen()).toEqual(['f3', 'f1', 'f2'])
    // En tête, « Monter » est inactif : l'autre sens reprend le focus.
    expect(focused()).toBe('Descendre « Mix 3 »')
    await click('Descendre « Mix 3 »')
    expect(chosen()).toEqual(['f1', 'f3', 'f2'])

    await click('Retirer « Mix 3 »')
    expect(chosen()).toEqual(['f1', 'f2'])
    expect(focused()).toBe('Retirer « Mix 2 »')
    await click('Retirer « Mix 2 »')
    expect(focused()).toBe('Retirer « Mix 1 »')
    await click('Retirer « Mix 1 »')
    expect(document.activeElement?.id).toBe('fournee-mixIds')
  })

  it('garde cinq mix en passant à quatre, et demande d’en enlever un', async () => {
    const { wrapper, click, chosen } = await open()
    await click('Large · 4 mix')
    expect(chosen()).toHaveLength(5)
    expect(wrapper.text()).toContain('5 mix sur 4')
    expect(wrapper.text()).toContain('enlèves-en un')
  })

  it('s’arrête à dix, la limite de l’API', async () => {
    const { search, button } = await open({ mixes: mixes(10) })
    api.on('GET /mixes', { items: [aMix({ id: 'm9', title: 'Aubes' })] })
    await search('aubes')
    expect(button('Ajouter « Aubes »').attributes('disabled')).toBeDefined()
  })

  it('signale le mix qui manque à une fournée en ligne', async () => {
    const { wrapper } = await open({ status: 'published', layout: 'large', mixes: mixes(3) })
    expect(wrapper.text()).toContain('Il manque un mix')
    expect(wrapper.text()).toContain('3 mix sur 4')
  })

  it('dit quand il en reste trop peu pour l’accueil', async () => {
    const { wrapper } = await open({ status: 'published', layout: 'large', mixes: mixes(2) })
    expect(wrapper.text()).toContain('Il manque 2 mix')
    expect(wrapper.text()).toContain("n'apparaît plus sur l'accueil")
  })
})

describe('FourneeEditView, publier', () => {
  it('refuse un brouillon incomplet sous ses champs, sans appeler l’API', async () => {
    const { wrapper, click, errorOf, type, writes } = await open({
      title: '',
      intro: ' ',
      startsOn: null,
      mixes: mixes(3),
    })
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')
    await click('Publier')
    expect(errorOf('title')).toBe('à remplir')
    expect(errorOf('intro')).toBe('à remplir')
    expect(errorOf('startsOn')).toBe('à remplir')
    expect(errorOf('mixIds')).toBe('il faut cinq mix pour ce gabarit')
    expect(errorOf('period')).toBeNull()
    expect(wrapper.get('[role="alert"]').text()).toBe('4 points à compléter avant de publier')
    expect(document.activeElement?.id).toBe('fournee-title')
    expect(scrolled).toHaveBeenCalled()
    expect(writes()).toEqual([])

    // Corrigé, le champ se tait sans attendre un nouvel essai.
    await type('title', 'Sous la neige')
    expect(errorOf('title')).toBeNull()
    expect(wrapper.get('[role="alert"]').text()).toBe('3 points à compléter avant de publier')
  })

  it('enregistre la saisie, puis publie', async () => {
    const { wrapper, click, type, writes, labels } = await open({ startsOn: '2027-01-01' })
    await type('title', 'Autre titre')
    await click('Publier')
    expect(writes().map(({ method, url }) => `${method} ${url}`)).toEqual([SAVE, PUBLISH])
    expect(api.last(SAVE).body).toMatchObject({
      title: 'Autre titre',
      mixIds: ['f1', 'f2', 'f3', 'f4', 'f5'],
    })
    expect(api.last(SAVE).body).not.toHaveProperty('mixes')
    expect(wrapper.text()).toContain('Publiée · en ligne')
    expect(wrapper.get('[role="status"]').text()).toBe('Publiée')
    expect(labels()).toContain('Mettre en veille')
  })

  it('dit « Programmer » quand le début est à venir', async () => {
    const { labels, type } = await open({ startsOn: '2027-01-02' })
    expect(labels()).toContain('Programmer')
    await type('startsOn', '2027-01-01')
    expect(labels()).toContain('Publier')
  })

  it('dit que la saisie est enregistrée quand seule la publication échoue', async () => {
    const { wrapper, click, type, field, labels, errorOf } = await open()
    api.on(PUBLISH, failure(500, 'Internal server error'))
    await type('title', 'Autre titre')
    await click('Programmer')
    expect(wrapper.get('[role="alert"]').text()).toContain('enregistrée, mais')
    expect(wrapper.text()).not.toContain('Internal server error')
    expect(wrapper.text()).not.toContain('Modifications non enregistrées')
    expect(wrapper.text()).toContain('Brouillon')
    expect(field('title').element.value).toBe('Autre titre')
    expect(labels()).toContain('Programmer')

    api.on(
      PUBLISH,
      new ApiFailure(400, {
        message: ['mixIds : il faut cinq mix pour ce gabarit'],
      }),
    )
    await click('Programmer')
    expect(errorOf('mixIds')).toBe('il faut cinq mix pour ce gabarit')
    expect(wrapper.get('[role="alert"]').text()).toContain('enregistrée, mais')

    confirm.mockClear()
    await click('← Réglages')
    expect(confirm).not.toHaveBeenCalled()
  })
})

describe('FourneeEditView, une fournée déjà publiée', () => {
  it('garde son numéro, prévient qu’elle est en ligne et ne se supprime pas', async () => {
    const { wrapper, field, labels, type, click } = await open({
      status: 'published',
      startsOn: '2026-12-20',
    })
    expect(field('number').element.disabled).toBe(true)
    expect(labels()).toContain('Mettre en veille')
    expect(labels()).toContain('Enregistrer')
    expect(labels()).not.toContain('Supprimer')
    expect(wrapper.text()).toContain('part aussitôt en ligne')

    await type('title', 'Corrigé')
    await click('Enregistrer')
    expect(api.to(PUBLISH)).toHaveLength(0)
    expect(wrapper.get('[role="status"]').text()).toBe('Enregistré : le site est à jour')
  })

  it('tient toutes les règles à chaque enregistrement', async () => {
    const { click, type, errorOf, writes, wrapper } = await open({ status: 'published' })
    await type('period', '')
    await click('Enregistrer')
    expect(errorOf('period')).toBe('à remplir')
    expect(wrapper.get('[role="alert"]').text()).toBe("1 point à compléter avant d'enregistrer")
    expect(writes()).toEqual([])
  })

  it('se met en veille puis se republie', async () => {
    const { wrapper, click, labels } = await open({ status: 'published' })
    await click('Mettre en veille')
    expect(wrapper.text()).toContain('En veille')
    expect(labels()).not.toContain('Supprimer')
    await click('Republier')
    expect(api.to(SAVE)).toHaveLength(1)
    expect(wrapper.text()).toContain('Publiée · programmée')
  })

  it('garde la saisie en cours quand elle se met en veille', async () => {
    const { wrapper, click, type, field } = await open({ status: 'published' })
    await type('title', 'Pas fini')
    await click('Mettre en veille')
    expect(field('title').element.value).toBe('Pas fini')
    expect(wrapper.text()).toContain('Republier')
    expect(wrapper.text()).toContain('Modifications non enregistrées')
  })
})

describe('FourneeEditView, les dates', () => {
  it('prévient des jours communs et dit laquelle s’affichera, sans rien empêcher', async () => {
    const { wrapper, type, click } = await open({}, [n20({ endsOn: '2027-01-10' })])
    const warning = () => wrapper.get('[data-overlap]').text()
    expect(warning()).toContain('n°21')
    expect(warning()).toContain('n°20, « I want WANT ! »')
    expect(warning()).toMatch(/l'accueil montrera la n°21\.$/)
    await type('startsOn', '2026-11-01')
    expect(warning()).toMatch(/l'accueil montrera la n°20\.$/)
    await click('Publier')
    expect(api.to(PUBLISH)).toHaveLength(1)
  })

  it('envoie une date vidée comme absente', async () => {
    const { type, click } = await open()
    await type('startsOn', '')
    await type('endsOn', '')
    await click('Enregistrer')
    expect(api.last(SAVE).body).toMatchObject({ startsOn: null, endsOn: null })
  })
})

describe('FourneeEditView, les refus', () => {
  it('met un numéro déjà pris sous le numéro, jusqu’à ce qu’il change', async () => {
    const { type, click, errorOf, field } = await open()
    api.on(SAVE, failure(409, 'number : ce numéro est déjà pris'))
    await type('number', 20)
    await click('Enregistrer')
    expect(errorOf('number')).toBe('ce numéro est déjà pris')
    expect(document.activeElement?.id).toBe('fournee-number')
    expect(field('title').element.value).toBe('Sous la neige')
    await type('number', 22)
    expect(errorOf('number')).toBeNull()
  })

  it('refuse un brouillon sans numéro, mais l’accepte incomplet', async () => {
    const { type, click, errorOf } = await open({ title: '', mixes: [] })
    await type('number', '')
    await click('Enregistrer')
    expect(errorOf('number')).toBe('un nombre entier, de 1 à 9999')
    expect(api.to(SAVE)).toHaveLength(0)
    await type('number', 30)
    await click('Enregistrer')
    expect(api.last(SAVE).body).toMatchObject({ number: 30, title: '', mixIds: [] })
  })

  it.each([
    [failure(401, 'Unauthorized'), 'Ta session a expiré'],
    [failure(403, 'Forbidden'), "n'a plus le droit"],
    [failure(404, 'Fournée introuvable'), "n'existe plus"],
    [failure(500, 'Internal server error'), 'réessaie'],
    [failure(409, 'Seul un brouillon se supprime'), 'Seul un brouillon se supprime'],
  ])('garde la saisie et dit pourquoi : %o', async (refusal, text) => {
    const { wrapper, type, click, field } = await open()
    api.on(SAVE, refusal)
    await type('title', 'À ne pas perdre')
    await click('Enregistrer')
    expect(wrapper.get('[role="alert"]').text()).toContain(text)
    expect(field('title').element.value).toBe('À ne pas perdre')
    expect(wrapper.text()).toContain('Modifications non enregistrées')
  })

  it.each([403, 404])('montre la page introuvable sur un %i au chargement', async (status) => {
    api.on(LIST, { items: [] }).on(ONE, failure(status))
    const { wrapper } = await mountAt('/settings/fournees/fo1')
    expect(wrapper.text()).toContain("Il n'y a rien dans cette casserole")
  })

  it('propose de réessayer quand le chargement échoue', async () => {
    api.on(LIST, failure(500)).on(ONE, aFournee())
    const { wrapper, click, field } = await mountAt('/settings/fournees/fo1')
    expect(wrapper.text()).toContain('La cuisine ne répond pas')
    api.on(LIST, { items: [] })
    await click('Réessayer')
    expect(field('title').element.value).toBe('Sous la neige')
  })

  it('renvoie à la connexion quand la session a expiré avant l’ouverture', async () => {
    api.on(LIST, failure(401)).on(ONE, failure(401))
    const { route } = await mountAt('/settings/fournees/fo1')
    expect(route()).toMatchObject({
      name: 'login',
      query: { redirect: '/settings/fournees/fo1' },
    })
  })
})

describe('FourneeEditView, quitter', () => {
  const leavesFreely = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return !event.defaultPrevented
  }

  it('demande avant de perdre la saisie, et seulement là', async () => {
    const { type, click, route } = await open()
    expect(leavesFreely()).toBe(true)
    await type('title', 'Autre')
    expect(leavesFreely()).toBe(false)
    confirm.mockReturnValue(false)
    await click('← Réglages')
    expect(route().name).toBe('fournee-edit')

    await click('Enregistrer')
    expect(leavesFreely()).toBe(true)
    confirm.mockClear()
    await click('← Réglages')
    expect(confirm).not.toHaveBeenCalled()
    expect(route().fullPath).toBe('/settings#fournees')
  })

  it('ne demande rien quand la saisie est revenue à son point de départ', async () => {
    const { type, click } = await open()
    await type('title', 'Autre')
    await type('title', 'Sous la neige')
    await click('← Réglages')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('supprime un brouillon après confirmation, sans demander deux fois', async () => {
    const { type, click, route } = await open()
    await type('title', 'Autre')
    confirm.mockReturnValue(false)
    await click('Supprimer')
    expect(api.to(DELETE)).toHaveLength(0)
    confirm.mockClear().mockReturnValue(true)
    await click('Supprimer')
    expect(api.to(DELETE)).toHaveLength(1)
    expect(confirm).toHaveBeenCalledOnce()
    expect(route().fullPath).toBe('/settings#fournees')
  })

  it('reste sur la page quand la suppression est refusée', async () => {
    const { wrapper, click, route } = await open()
    api.on(DELETE, failure(409, 'Seul un brouillon se supprime'))
    await click('Supprimer')
    expect(wrapper.get('[role="alert"]').text()).toBe('Seul un brouillon se supprime')
    expect(route().name).toBe('fournee-edit')
  })
})

describe('FourneeEditView et l’accueil', () => {
  /** Le nombre de fois où l'accueil, ouvert maintenant, demande la fournée. */
  async function homeAsks() {
    const before = api.to('GET /fournees/current').length
    await render({ setup: () => useFournee(), template: '<i />' }, { as: admin })
    return api.to('GET /fournees/current').length - before
  }

  it('lui fait redemander la fournée après une écriture', async () => {
    api.on('GET /fournees/current', { fournee: null })
    await homeAsks()
    expect(await homeAsks()).toBe(0)
    const { click } = await open({ status: 'published' })
    await click('Mettre en veille')
    expect(await homeAsks()).toBe(1)
  })
})

describe('FourneeEditView, d’une fournée à l’autre dans l’historique', () => {
  const B = '/settings/fournees/fo2'
  const SAVE_B = 'PATCH /admin/fournees/fo2'

  async function openA() {
    const second = aFournee({ id: 'fo2', number: 22, title: 'La seconde' })
    const view = await open({}, [n20(), second])
    api.on('GET /admin/fournees/fo2', second).on(SAVE_B, second)
    const go = async (to: string) => {
      await view.router.push(to)
      await flushPromises()
    }
    return { ...view, go }
  }

  it('garde l’adresse et la saisie quand on refuse de la perdre', async () => {
    const { go, type, field, route } = await openA()
    await type('title', 'Pas fini')
    confirm.mockReturnValue(false)
    await go(B)
    expect(confirm).toHaveBeenCalledOnce()
    expect(route().params.id).toBe('fo1')
    expect(field('title').element.value).toBe('Pas fini')
  })

  it('charge l’autre une fois la perte acceptée, et n’enregistre plus qu’elle', async () => {
    const { go, type, field, route, click, wrapper } = await openA()
    await type('title', 'Abandonné')
    await go(B)
    expect(confirm).toHaveBeenCalledOnce()
    expect(route().params.id).toBe('fo2')
    expect(field('title').element.value).toBe('La seconde')
    expect(wrapper.text()).not.toContain('Modifications non enregistrées')

    await type('title', 'Corrigée')
    await click('Enregistrer')
    expect(api.to(SAVE)).toHaveLength(0)
    expect(api.last(SAVE_B).body).toMatchObject({ number: 22, title: 'Corrigée' })
  })

  it('ne demande rien sans saisie', async () => {
    const { go, field } = await openA()
    await go(B)
    expect(confirm).not.toHaveBeenCalled()
    expect(field('title').element.value).toBe('La seconde')
  })

  it('passe d’une fournée à une nouvelle, et retour', async () => {
    const { go, field, type, route } = await openA()
    await go('/settings/fournees/nouvelle')
    expect(field('title').element.value).toBe('')
    expect(field('number').element.value).toBe('23')
    await type('title', 'Nouvelle')
    confirm.mockReturnValue(false)
    await go(B)
    expect(route().name).toBe('fournee-new')
    confirm.mockReturnValue(true)
    await go(B)
    expect(field('title').element.value).toBe('La seconde')
  })

  it('quitte aussi, sans charger autre chose, une fournée tout juste créée', async () => {
    const { router, click, field } = await openNew()
    await click('Enregistrer')
    api.on('GET /admin/fournees/fo2', aFournee({ id: 'fo2', title: 'La seconde' }))
    await router.push(B)
    await flushPromises()
    expect(field('title').element.value).toBe('La seconde')
  })
})

describe('FourneeEditView, les reprises de relecture', () => {
  it('garde le dernier numéro valide dans l’avertissement de dates', async () => {
    const { wrapper, type } = await open({ startsOn: '2026-11-14' }, [n20()])
    await type('number', '')
    const text = wrapper.get('[data-overlap]').text()
    expect(text).not.toContain('NaN')
    expect(text).toContain('Les dates de la n°21')
    expect(text).toMatch(/montrera la n°21\.$/)
  })

  it('ne se dit pas nouvelle quand elle se charge, ou n’y arrive pas', async () => {
    const answer = deferred<unknown>()
    api.on(LIST, () => answer.promise).on(ONE, aFournee())
    await mountAt('/settings/fournees/fo1')
    expect(document.title).toBe('Fournée — Tambouille')
    answer.resolve(failure(500))
    await flushPromises()
    expect(document.title).toBe('Fournée — Tambouille')
  })

  it('dit son numéro une fois chargée, et « Nouvelle fournée » avant la création', async () => {
    await open()
    expect(document.title).toBe('Fournée n°21 — Tambouille')
    await openNew()
    expect(document.title).toBe('Nouvelle fournée — Tambouille')
  })

  it('ne ramène pas qui a accepté de partir, même avant la fin de la navigation', async () => {
    const { router, route, button, type } = await openNew()
    const answer = deferred<unknown>()
    const slow = deferred<void>()
    api.on(CREATE, () => answer.promise)
    await type('title', 'Partie')
    void button('Enregistrer').trigger('click')
    await flushPromises()
    // La page suivante se charge encore quand la création répond.
    router.beforeEach(async (to) => {
      if (to.name === 'settings') await slow.promise
    })
    const leaving = router.push('/settings')
    await flushPromises()
    answer.resolve(aFournee())
    await flushPromises()
    slow.resolve()
    await leaving
    expect(route().name).toBe('settings')
  })

  it('prend quand même son adresse si la sortie, acceptée, n’a pas abouti', async () => {
    const { router, route, button, type } = await openNew()
    const answer = deferred<unknown>()
    api.on(CREATE, () => answer.promise)
    await type('title', 'Restée')
    void button('Enregistrer').trigger('click')
    await flushPromises()
    const release = router.beforeEach(() => false)
    await router.push('/settings')
    release()
    answer.resolve(aFournee())
    await flushPromises()
    expect(route().fullPath).toBe('/settings/fournees/fo1')
  })

  it('ne tait que sa propre navigation, même quand elle échoue', async () => {
    const { router, click } = await openNew()
    const release = router.beforeEach(() => false)
    await click('Enregistrer')
    release()

    reinitialiserPourTest()
    couvrirLaPage()
    expect(useTransitionDePage().visible.value).toBe(true)
    reinitialiserPourTest()
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await positionDeDefilement({ hash: '' }, { hash: '' }, null)
    expect(scrollTo).toHaveBeenCalled()
  })

  it('cesse d’observer l’aperçu en partant', async () => {
    const observed: Element[][] = []
    const stopped: Element[][] = []
    class Observer {
      targets: Element[] = []
      observe(el: Element) {
        if (!this.targets.length) observed.push(this.targets)
        this.targets.push(el)
      }
      unobserve() {}
      disconnect() {
        stopped.push(this.targets)
      }
    }
    vi.stubGlobal('ResizeObserver', Observer)
    const { click, preview } = await open()
    const content = preview().get('[inert]').element
    const ours = observed.find((targets) => targets.includes(content))
    expect(ours).toBeDefined()
    expect(stopped).not.toContain(ours)
    await click('← Réglages')
    expect(stopped).toContain(ours)
  })
})
