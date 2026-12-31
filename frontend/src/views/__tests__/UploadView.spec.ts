import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  aMix,
  anAccount,
  api,
  type ApiCall,
  chooseFile,
  failure,
  render,
  useHarness,
} from '@/__tests__/harness'
import MixAudioPreview from '@/components/MixAudioPreview.vue'
import UploadView from '../UploadView.vue'

useHarness()

const RESOLVE = 'POST /imports/resolve'
const DUPLICATE = 'GET /mixes/by-source'
const IMPORT = {
  title: 'Émission 12',
  description: 'Deux heures de dub',
  tags: ['dub', 'roots'],
  artist: 'King Tubby',
  coverSourceUrl: 'https://src.test/c.jpg',
  durationSec: 7200,
  tracklist: [{ artist: 'A', title: 'Un', timecodeSec: 65 }],
  sourceType: 'mixcloud',
  sourceRef: '/dj/12/',
  sourceLabel: 'Mixcloud',
  sourcePageUrl: 'https://mixcloud.test/dj/12/',
}

let revoke: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  vi.spyOn(URL, 'createObjectURL').mockImplementation((file) => `blob:${(file as File).name}`)
  revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})

async function open() {
  const view = await render(UploadView, { as: anAccount(), at: '/upload' })
  const { wrapper } = view
  const title = () => wrapper.get<HTMLInputElement>('form input[maxlength="120"]').element.value
  const importFrom = async (address: string) => {
    await wrapper.get('input').setValue(address)
    await view.click('Go')
  }
  const audio = () => wrapper.get('input[type="file"][accept*="audio"], input[type="file"]')
  const cover = () => wrapper.findAll('input[type="file"]').at(-1)!
  const fields = () => Object.fromEntries(api.last('POST /mixes').body as FormData)
  return { ...view, title, importFrom, audio, cover, fields }
}

describe('UploadView, le dépôt d’un fichier', () => {
  it('exige un fichier audio, puis envoie le formulaire et ouvre le mix', async () => {
    const { wrapper, submit, audio, cover, fields, route } = await open()
    await wrapper.get('form input[maxlength="120"]').setValue('Mon mix')
    await submit()
    expect(wrapper.text()).toContain('Un fichier audio est requis')

    await chooseFile(audio(), new File(['1'], 'un.mp3'))
    await chooseFile(audio(), new File(['2'], 'deux.mp3'))
    expect(revoke).toHaveBeenCalledWith('blob:un.mp3')
    await chooseFile(cover(), new File(['c'], 'c.png'))

    // Un minutage capté pendant l'écoute devient une ligne de la tracklist.
    wrapper.getComponent(MixAudioPreview).vm.$emit('capture', 90)
    await flushPromises()
    await wrapper.findAll('input[placeholder="Artiste"]').at(-1)!.setValue('B')

    api.on('POST /mixes', ({ config }: ApiCall) => {
      config.onUploadProgress?.({ loaded: 50, total: 100, bytes: 50, lengthComputable: true })
      return aMix({ slug: 'mon-mix' })
    })
    await submit()
    expect(fields()).toMatchObject({
      title: 'Mon mix',
      audio: expect.objectContaining({ name: 'deux.mp3' }),
      cover: expect.objectContaining({ name: 'c.png' }),
      tracklist: JSON.stringify([{ artist: 'B', title: '', timecodeSec: 90 }]),
    })
    expect(fields()).not.toHaveProperty('sourceRef')
    expect(route().path).toBe('/mixes/nelly/mon-mix')

    wrapper.unmount()
    expect(revoke).toHaveBeenCalledWith('blob:deux.mp3')
  })

  it('arrête un minutage illisible, et montre le refus du serveur', async () => {
    const { wrapper, submit, audio } = await open()
    await chooseFile(audio(), new File(['1'], 'un.mp3'))
    await wrapper.get('input[placeholder="mm:ss"]').setValue('zz')
    await submit()
    expect(wrapper.text()).toContain('Timecode invalide')

    await wrapper.get('input[placeholder="mm:ss"]').setValue('')
    api.on('POST /mixes', failure(413, 'Fichier trop lourd'))
    await submit()
    expect(wrapper.text()).toContain('Fichier trop lourd')
  })
})

describe('UploadView, l’import', () => {
  it('préremplit le formulaire, et laisse l’audio à sa source sur demande', async () => {
    api.on('GET /playlists/me', [{ id: 'c1', title: 'Nuits blanches', slug: 'nuits-blanches' }])
    const { wrapper, importFrom, submit, title, audio, fields } = await open()
    const publishedAt = '2015-03-02T12:00:00.000Z'
    api.on(RESOLVE, { kind: 'mix', mix: { ...IMPORT, publishedAt } }).on(DUPLICATE, { mix: null })
    await wrapper.get('#mix-playlist').setValue('c1')
    await chooseFile(audio(), new File(['1'], 'un.mp3'))
    await importFrom('https://mixcloud.test/dj/12/')

    expect(title()).toBe('Émission 12')
    expect(api.last(DUPLICATE).params).toEqual({ ref: '/dj/12/', pageUrl: IMPORT.sourcePageUrl })
    expect(wrapper.get<HTMLInputElement>('input[placeholder="mm:ss"]').element.value).toBe('1:05')

    const [host, keep] = wrapper.findAll('input[type="radio"]')
    await keep!.trigger('change')
    expect(revoke).toHaveBeenCalledWith('blob:un.mp3')
    await host!.trigger('change')
    await submit()
    expect(wrapper.text()).toContain('Un fichier audio est requis')

    await keep!.trigger('change')
    api.on('POST /mixes', aMix())
    await submit()
    expect(fields()).toMatchObject({
      artist: 'King Tubby',
      tags: 'dub, roots',
      sourceType: 'mixcloud',
      sourceRef: '/dj/12/',
      sourcePageUrl: IMPORT.sourcePageUrl,
      durationSec: '7200',
      publishedAt,
      playlistId: 'c1',
      coverSourceUrl: IMPORT.coverSourceUrl,
    })
    expect(fields()).not.toHaveProperty('audio')
  })

  it('ne prend pas l’adresse d’un flux pour celle de l’épisode', async () => {
    const { importFrom } = await open()
    const episode = { ...IMPORT, sourceRef: 'https://f.test/2.mp3', sourcePageIsList: true }
    api.on(RESOLVE, { kind: 'mix', mix: episode }).on(DUPLICATE, { mix: null })
    await importFrom('https://f.test/rss')
    expect(api.last(DUPLICATE).params).toEqual({ ref: 'https://f.test/2.mp3', pageUrl: undefined })
  })

  it('fait choisir dans une liste, et montre un import impossible', async () => {
    const { wrapper, importFrom, title } = await open()
    const items = [
      { ref: 'r1', title: 'Un', durationSec: 3600, coverUrl: 'https://src.test/1.jpg' },
      { ref: 'r2', title: 'Deux' },
    ]
    api.on(RESOLVE, { kind: 'list', items })
    await importFrom('dj')
    expect(wrapper.text()).toContain('durée inconnue')

    const pick = async (index: number) => {
      await wrapper.findAll('li button')[index]!.trigger('click')
      await flushPromises()
    }
    api.on('POST /imports/item', failure(502, 'Source en panne'))
    await pick(1)
    expect(wrapper.text()).toContain('Source en panne')

    api.on('POST /imports/item', { ...IMPORT, tracklist: [], sourcePageUrl: undefined })
    await pick(0)
    expect(api.last('POST /imports/item').body).toEqual({ ref: 'r1' })
    expect(title()).toBe('Émission 12')
    expect(wrapper.find('li').exists()).toBe(false)
  })

  it('bloque la publication d’un mix déjà en ligne', async () => {
    const { wrapper, importFrom, submit } = await open()
    const { id, title, slug, coverUrl, user } = aMix({ title: 'Déjà là' })
    api.on(RESOLVE, { kind: 'mix', mix: IMPORT })
    api.on(DUPLICATE, { mix: { id, title, slug, coverUrl, user } })
    await importFrom('https://mixcloud.test/dj/12/')
    expect(wrapper.text()).toContain('Déjà là')
    await submit()
    expect(wrapper.text()).toContain('Ce mix est déjà en ligne. Voir le lien ci-dessous.')
    expect(api.to('POST /mixes')).toHaveLength(0)
  })

  it('dit quand l’adresse ne donne rien ou ne se lit pas', async () => {
    const { wrapper, importFrom } = await open()
    await wrapper.get('input').trigger('keyup.enter')
    expect(api.to(RESOLVE)).toHaveLength(0)
    api.on(RESOLVE, { kind: 'list', items: [] })
    await importFrom('x')
    expect(wrapper.text()).toContain('Rien à importer à cette adresse.')
    api.on(RESOLVE, failure(400, 'Adresse inconnue'))
    await importFrom('y')
    expect(wrapper.text()).toContain('Adresse inconnue')
  })
})
