import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { aMix, anAccount, api, chooseFile, failure, render, useHarness } from '@/__tests__/harness'
import MixAudioPreview from '@/components/MixAudioPreview.vue'
import EditMixView from '../EditMixView.vue'

useHarness()

const GET = 'GET /mixes/by-slug/nelly/fond-de-casserole'
const SOURCE = 'POST /mixes/m1/source'
const mix = aMix({
  tags: ['dub', 'roots'],
  sourcePageUrl: 'https://src.test/12',
  tracklist: [{ id: 't1', artist: 'A', title: 'Un', timecodeSec: 65 }],
})

async function open(over = {}, as = anAccount()) {
  api.on(GET, { ...mix, ...over })
  const view = await render(EditMixView, { as, at: '/mixes/nelly/fond-de-casserole/edit' })
  const fields = () => Object.fromEntries(api.last('PATCH /mixes/m1').body as FormData)
  return { ...view, fields }
}

describe('EditMixView', () => {
  it('reprend le mix, l’enregistre et y retourne', async () => {
    const { wrapper, submit, fields, route } = await open()
    await wrapper.get('input').setValue('Nouveau titre')
    wrapper.getComponent(MixAudioPreview).vm.$emit('capture', 120)
    await flushPromises()

    api.on('PATCH /mixes/m1', {})
    await submit()
    expect(fields()).toEqual({
      title: 'Nouveau titre',
      artist: '',
      description: '',
      tags: 'dub, roots',
      channelId: '',
      tracklist: JSON.stringify([
        { artist: 'A', title: 'Un', timecodeSec: 65 },
        { artist: '', title: '', timecodeSec: 120 },
      ]),
    })
    expect(route().path).toBe('/mixes/nelly/fond-de-casserole')
  })

  it('renvoie vers le mix qui n’en est pas propriétaire', async () => {
    const { route } = await open({}, anAccount({ id: 'u9' }))
    expect(route().name).toBe('mix-detail')
  })

  it('dit quand le mix n’existe pas', async () => {
    const { wrapper } = await render(EditMixView, { as: anAccount(), at: '/mixes/a/b/edit' })
    expect(wrapper.text()).toContain('Mix introuvable.')
  })

  it('garde le formulaire ouvert sur une erreur', async () => {
    const { wrapper, submit } = await open({ tracklist: [] })
    await wrapper.get('input[placeholder="mm:ss"]').setValue('zz')
    await submit()
    expect(wrapper.text()).toContain('Timecode invalide')
    await wrapper.get('input[placeholder="mm:ss"]').setValue('')
    api.on('PATCH /mixes/m1', failure(400, 'Titre vide'))
    await submit()
    expect(wrapper.text()).toContain('Titre vide')
  })

  it('reprend les infos de la source, et prévient si l’audio n’est pas le même', async () => {
    const { wrapper, click, submit, fields, route } = await open()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:c')
    await chooseFile(wrapper.get('input[type="file"]'), new File(['c'], 'c.png'))
    expect(wrapper.get('img').attributes('src')).toBe('blob:c')

    api.on(SOURCE, failure(502, 'Source muette'))
    await click('Récupérer depuis la source')
    expect(wrapper.text()).toContain('Source muette')

    api.on(SOURCE, {
      title: 'Titre source',
      description: 'D',
      tags: ['ska'],
      tracklist: [{ artist: 'B', title: 'Deux', timecodeSec: 0 }],
      coverSourceUrl: 'https://src.test/c.jpg',
      autreFichier: true,
    })
    await click('Récupérer depuis la source')
    expect(wrapper.text()).toContain('un autre fichier audio')
    expect(wrapper.text()).not.toContain('Source muette')
    // La pochette de la source remplace celle qui venait d'être choisie.
    expect(wrapper.get('img').attributes('src')).toBe('https://src.test/c.jpg')

    api.on('PATCH /mixes/m1', { pochetteNonImportee: true })
    await submit()
    expect(fields()).toMatchObject({
      title: 'Titre source',
      coverSourceUrl: 'https://src.test/c.jpg',
    })
    expect(wrapper.text()).toContain('Enregistré, sauf la pochette')
    expect(route().name).toBe('mix-edit')
  })

  it('envoie la pochette choisie à la main', async () => {
    const { wrapper, submit, fields } = await open()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:c')
    await chooseFile(wrapper.get('input[type="file"]'), new File(['c'], 'c.png'))
    api.on('PATCH /mixes/m1', {})
    await submit()
    expect(fields().cover).toMatchObject({ name: 'c.png' })
  })

  it('accepte encore l’ancienne adresse par identifiant', async () => {
    api.on('GET /mixes/m1', mix)
    // La route d'édition par identifiant n'existe plus : seul le paramètre `id` compte ici.
    const { wrapper } = await render(EditMixView, { as: anAccount(), at: '/mixes/m1' })
    expect(wrapper.get<HTMLInputElement>('input').element.value).toBe(mix.title)
  })
})
