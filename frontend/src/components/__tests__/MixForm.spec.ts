import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { aMix, api, chooseFile, deferred, failure, render, useHarness } from '@/__tests__/harness'
import MixForm from '../MixForm.vue'

useHarness()

const PATCH = 'PATCH /admin/mixes/m1'
const SOURCE = 'POST /admin/mixes/m1/source'
const mix = aMix({
  tags: ['dub'],
  sourcePageUrl: 'https://src.test/12',
  tracklist: [{ id: 't1', artist: 'A', title: 'Un', timecodeSec: 65 }],
})
const fromSource = {
  title: 'Titre source',
  description: 'D',
  tags: ['ska'],
  tracklist: [],
  coverSourceUrl: 'https://src.test/c.jpg',
}

async function open() {
  const view = await render(MixForm, { props: { mix, endpoint: '/admin/mixes/m1' } })
  const dirty = () => view.wrapper.emitted('update:dirty')?.at(-1)?.[0]
  const title = () => view.wrapper.get<HTMLInputElement>('input')
  return { ...view, dirty, title }
}

describe('MixForm', () => {
  it('enregistre et relit la source à l’adresse qu’on lui donne', async () => {
    const { click, submit, dirty, wrapper } = await open()
    api.on(SOURCE, fromSource).on(PATCH, {})

    await click('Récupérer depuis la source')
    expect(api.to(SOURCE)).toHaveLength(1)
    expect(dirty()).toBe(true)

    await submit()
    expect(api.to(PATCH)).toHaveLength(1)
    expect(wrapper.emitted('saved')).toHaveLength(1)
    // Ce qui vient d'être enregistré devient l'origine, pochette comprise.
    expect(dirty()).toBe(false)
    expect(wrapper.get('img').attributes('src')).toBe('https://src.test/c.jpg')
  })

  it('dit quand la saisie s’écarte du mix', async () => {
    const { wrapper, dirty, title } = await open()
    expect(dirty()).toBe(false)

    await title().setValue('Autre')
    expect(dirty()).toBe(true)
    await title().setValue(mix.title)
    expect(dirty()).toBe(false)

    await wrapper.get('input[placeholder="mm:ss"]').setValue('2:00')
    expect(dirty()).toBe(true)
    await wrapper.get('input[placeholder="mm:ss"]').setValue('1:05')
    expect(dirty()).toBe(false)

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:c')
    await chooseFile(wrapper.get('input[type="file"]'), new File(['c'], 'c.png'))
    expect(dirty()).toBe(true)
  })

  it('n’a plus rien en attente après un fichier choisi par-dessus la source', async () => {
    const { wrapper, click, submit, dirty } = await open()
    api.on(SOURCE, fromSource).on(PATCH, {})
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:c')

    await click('Récupérer depuis la source')
    await chooseFile(wrapper.get('input[type="file"]'), new File(['c'], 'c.png'))
    await submit()
    expect(dirty()).toBe(false)
    expect(wrapper.get('img').attributes('src')).toBe('blob:c')
  })

  it('n’envoie qu’une requête pour deux envois de suite', async () => {
    const { wrapper, submit } = await open()
    const reply = deferred<object>()
    api.on(PATCH, () => reply.promise)

    await submit()
    await submit()
    expect(api.to(PATCH)).toHaveLength(1)
    expect(wrapper.emitted('update:saving')).toEqual([[true]])

    reply.resolve({})
    await flushPromises()
    expect(wrapper.emitted('update:saving')).toEqual([[true], [false]])
  })

  it('reste ouvert quand seule la pochette manque, sans rien de perdu à signaler', async () => {
    const { wrapper, click, submit, dirty } = await open()
    api.on(SOURCE, fromSource).on(PATCH, { pochetteNonImportee: true })

    await click('Récupérer depuis la source')
    await submit()
    expect(wrapper.text()).toContain('Enregistré, sauf la pochette')
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(dirty()).toBe(false)
  })

  it('garde la saisie comme non enregistrée après un échec', async () => {
    const { wrapper, submit, dirty, title } = await open()
    api.on(PATCH, failure(400, 'Titre vide'))

    await title().setValue('Autre')
    await submit()
    expect(wrapper.text()).toContain('Titre vide')
    expect(dirty()).toBe(true)
  })

  it('laisse l’écran dire l’échec avec ses mots, et le prévient', async () => {
    const { wrapper, submit } = await open()
    await wrapper.setProps({ describeError: () => 'Avec mes mots' })
    api.on(PATCH, failure(404, 'Mix not found'))
    await submit()
    expect(wrapper.text()).toContain('Avec mes mots')
    expect(wrapper.emitted('failed')).toMatchObject([['request', { response: { status: 404 } }]])

    await wrapper.get('input[placeholder="mm:ss"]').setValue('pas un temps')
    await submit()
    expect(wrapper.emitted('failed')![1]).toEqual(['tracklist'])
  })

  it('repart du mix relu tant que rien n’est en attente', async () => {
    const { wrapper, dirty, title } = await open()

    await title().setValue('Autre')
    await wrapper.setProps({ mix: { ...mix, playsCount: 12 } })
    expect(title().element.value).toBe('Autre')
    await wrapper.setProps({ mix: { ...mix, title: 'Relu' } })
    expect(title().element.value).toBe('Autre')

    await title().setValue(mix.title)
    await wrapper.setProps({ mix: { ...mix, title: 'Relu encore' } })
    expect(title().element.value).toBe('Relu encore')
    expect(dirty()).toBe(false)
  })

  it('repart toujours d’un autre mix', async () => {
    const { wrapper, dirty, title } = await open()
    await title().setValue('Autre')

    await wrapper.setProps({ mix: { ...mix, id: 'm2' } })
    expect(title().element.value).toBe(mix.title)
    expect(dirty()).toBe(false)
  })

  it('garde ce qui a été saisi pendant l’envoi quand la fiche est relue', async () => {
    const { wrapper, submit, dirty, title } = await open()
    const reply = deferred<object>()
    api.on(PATCH, () => reply.promise)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:c')

    await title().setValue('B')
    await submit()
    await title().setValue('BC')
    await chooseFile(wrapper.get('input[type="file"]'), new File(['c'], 'c.png'))
    reply.resolve({})
    await flushPromises()
    await wrapper.setProps({ mix: { ...mix, title: 'B', coverUrl: 'covers/b.jpg' } })

    expect(title().element.value).toBe('BC')
    expect(wrapper.get('img').attributes('src')).toBe('blob:c')
    expect(dirty()).toBe(true)
  })

  it('laisse en aperçu le fichier choisi pendant l’envoi de la pochette de la source', async () => {
    const { wrapper, click, submit, dirty } = await open()
    const reply = deferred<object>()
    api.on(SOURCE, fromSource).on(PATCH, () => reply.promise)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:c')

    await click('Récupérer depuis la source')
    await submit()
    await chooseFile(wrapper.get('input[type="file"]'), new File(['c'], 'c.png'))
    reply.resolve({})
    await flushPromises()

    expect(wrapper.get('img').attributes('src')).toBe('blob:c')
    expect(dirty()).toBe(true)
  })

  it('ne compte pas une ligne de tracklist laissée vide', async () => {
    const { wrapper, click, dirty } = await open()

    await click('+ Ajouter un morceau')
    expect(wrapper.findAll('input[placeholder="mm:ss"]')).toHaveLength(2)
    expect(dirty()).toBe(false)
  })

  it.each([
    ['réussit', {}],
    ['échoue', failure(400, 'Erreur du premier')],
  ])('ignore l’envoi d’un mix quitté entre-temps, qu’il %s', async (_, answer) => {
    const { wrapper, submit, dirty, title } = await open()
    const reply = deferred<unknown>()
    api.on(PATCH, () => reply.promise)

    await title().setValue('B')
    await submit()
    await wrapper.setProps({ mix: { ...mix, id: 'm2' }, endpoint: '/admin/mixes/m2' })
    reply.resolve(answer)
    await flushPromises()

    expect(wrapper.text()).not.toContain('Erreur du premier')
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(title().element.value).toBe(mix.title)
    expect(dirty()).toBe(false)
  })

  it.each([
    ['réussit', fromSource],
    ['échoue', failure(502, 'Erreur du premier')],
  ])('ignore la source d’un mix quitté entre-temps, qu’elle %s', async (_, answer) => {
    const { wrapper, click, dirty, title } = await open()
    const reply = deferred<unknown>()
    api.on(SOURCE, () => reply.promise)

    await click('Récupérer depuis la source')
    await wrapper.setProps({ mix: { ...mix, id: 'm2' }, endpoint: '/admin/mixes/m2' })
    reply.resolve(answer)
    await flushPromises()

    expect(wrapper.text()).not.toContain('Erreur du premier')
    expect(title().element.value).toBe(mix.title)
    expect(dirty()).toBe(false)
  })
})
