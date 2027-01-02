import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  aMix,
  anAccount,
  aPlaylist,
  api,
  aProfile,
  author,
  failure,
  render,
  useHarness,
} from '@/__tests__/harness'
import { reinitialiserPourTest } from '@/composables/useTransitionDePage'
import AvatarStack from '../AvatarStack.vue'
import CoverImage from '../CoverImage.vue'
import EcoutezAilleurs from '../EcoutezAilleurs.vue'
import FeedLink from '../FeedLink.vue'
import MixAudioPreview from '../MixAudioPreview.vue'
import MixGrid from '../MixGrid.vue'
import MixListItem from '../MixListItem.vue'
import MixMiniCard from '../MixMiniCard.vue'
import MixSlider from '../MixSlider.vue'
import PaginationBar from '../PaginationBar.vue'
import PlaylistCard from '../PlaylistCard.vue'
import TagsField from '../TagsField.vue'
import TagsOverlay from '../TagsOverlay.vue'
import TracklistEditor from '../TracklistEditor.vue'
import TraitsLateraux from '../TraitsLateraux.vue'
import UploaderCard from '../UploaderCard.vue'
import WatchedSourcesPanel from '../WatchedSourcesPanel.vue'
import { setMatchMedia } from '@/__tests__/harness'

useHarness()
beforeEach(() => reinitialiserPourTest())

const mix = aMix({ coverUrl: 'covers/m1.webp', tags: ['acid', 'dub', 'jungle'], playsCount: 12 })
const imported = aMix({ id: 'm2', artist: 'Ron Trent' })

describe('les cartes de mix', () => {
  it('MixListItem crédite la personne, et ne montre que deux tags', async () => {
    const { wrapper } = await render(MixListItem, { props: { mix } })
    expect(wrapper.text()).toContain('12 écoutes')
    expect(wrapper.text()).toContain('dub')
    expect(wrapper.text()).not.toContain('jungle')
    expect(wrapper.get('img').attributes('srcset')).toContain('covers/m1-400.webp 400w')
  })

  it('MixListItem distingue l’artiste de la personne qui a importé', async () => {
    const { wrapper } = await render(MixListItem, { props: { mix: imported } })
    expect(wrapper.text()).toMatch(/Ron Trent\s*— importé par\s*Nelly/)
  })

  it('MixListItem mène à la playlist, et la tait sur la page de celle-ci', async () => {
    const playlist = { id: 'c1', title: 'Nuits blanches', slug: 'nuits-blanches' }
    const { wrapper } = await render(MixListItem, { props: { mix: aMix({ playlist }) } })
    const link = wrapper.findAll('a').find((a) => a.text() === 'Nuits blanches')
    expect(link?.attributes('href')).toBe('/playlists/nelly/nuits-blanches')

    await wrapper.setProps({ showPublished: true })
    expect(wrapper.text()).not.toContain('Nuits blanches')
  })

  it('MixMiniCard, MixSlider et MixGrid lancent le mix choisi', async () => {
    const mini = await render(MixMiniCard, { props: { mix } })
    await mini.click('Lire ce mix')
    expect(mini.player.currentMix?.id).toBe('m1')

    const grid = await render(MixGrid, { props: { mixes: [imported] } })
    await grid.click('Lire ce mix')
    expect(grid.player.currentMix?.id).toBe('m2')

    const slider = await render(MixSlider, { props: { mixes: [mix, imported] } })
    const scrollBy = vi.fn()
    Element.prototype.scrollBy = scrollBy
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
    await slider.click('Suivant')
    await slider.click('Précédent')
    expect(scrollBy.mock.calls.map(([options]) => options.left)).toEqual([800, -800])
  })
})

describe('le statut « écouté »', () => {
  const MARK = '[data-test="ecoute"]'

  it.each([
    ['MixListItem', MixListItem, (mix: object) => ({ mix })],
    ['MixMiniCard', MixMiniCard, (mix: object) => ({ mix })],
    ['MixGrid', MixGrid, (mix: object) => ({ mixes: [mix] })],
    ['MixSlider', MixSlider, (mix: object) => ({ mixes: [mix] })],
  ])('%s ne marque que les mix écoutés', async (_, card, props) => {
    const { wrapper } = await render(card, { props: props(aMix()) })
    expect(wrapper.find(MARK).exists()).toBe(false)

    await wrapper.setProps(props(aMix({ isListened: true })))
    // Le mot, pour qui n'a pas la couleur ni la coche ; la coche n'est pas lue en plus.
    expect(wrapper.get(MARK).text()).toBe('Écouté')
    expect(wrapper.get(`${MARK} svg`).attributes('aria-hidden')).toBe('true')
  })
})

describe('CoverImage', () => {
  it('charge l’image tout de suite quand elle est prioritaire, et suit celle qui la remplace', async () => {
    const { wrapper } = await render(CoverImage, {
      props: { src: 'https://media.test/a.webp', priority: true },
    })
    const img = wrapper.get('img')
    expect(img.attributes('loading')).toBe('eager')
    await img.trigger('load')
    await img.trigger('error')
    await wrapper.setProps({ src: 'https://media.test/b.webp' })
    expect(img.attributes('src')).toBe('https://media.test/b.webp')
  })

  it('une carte sans pochette montre l’image de remplacement, sans srcset', async () => {
    const { wrapper } = await render(MixGrid, { props: { mixes: [aMix({ coverUrl: null })] } })
    const img = wrapper.get('img')
    expect(img.attributes('src')).toContain('placeholder')
    expect(img.attributes('srcset')).toBeUndefined()
  })
})

describe('les comptes et les playlists', () => {
  it('AvatarStack borne la pile et compte le reste', async () => {
    const users = ['a', 'b', 'c'].map((id) =>
      author({
        id,
        username: id,
        displayName: id,
        avatarUrl: id === 'a' ? 'avatars/a.webp' : null,
      }),
    )
    const props = { title: 'Abonnés', count: 9, users, seeAllTo: '/', max: 2 }
    const { wrapper } = await render(AvatarStack, { props })
    expect(wrapper.text()).toContain('+7')
    await wrapper.setProps({ count: 0, users: [] })
    expect(wrapper.text()).toContain('Personne pour l’instant.')
  })

  it('UploaderCard suit, revient en arrière si c’est refusé, et exige un compte', async () => {
    const profile = aProfile({ id: 'u5', username: 'nils', bio: 'Des disques' })
    const { wrapper, click } = await render(UploaderCard, { props: { profile }, as: anAccount() })
    api.on('POST /users/nils/follow', {})
    await click('Suivre')
    expect(wrapper.props()).toMatchObject({ profile: { isFollowing: true, followersCount: 1 } })
    api.on('DELETE /users/nils/follow', failure(500))
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.props()).toMatchObject({ profile: { isFollowing: true, followersCount: 1 } })

    const visitor = await render(UploaderCard, { props: { profile: aProfile() } })
    await visitor.click('Suivre')
    expect(visitor.route().name).toBe('login')
  })

  it('PlaylistCard montre ses pochettes', async () => {
    const { wrapper } = await render(PlaylistCard, {
      props: {
        playlist: aPlaylist({ mixesCount: 2, coverUrls: ['covers/a.webp', 'covers/b.webp'] }),
      },
    })
    expect(wrapper.findAll('img')).toHaveLength(2)
    expect(wrapper.text()).toContain('2 mix')
  })

  it('PaginationBar se tait sur une page unique, et reste dans les bornes', async () => {
    const { wrapper, click } = await render(PaginationBar, { props: { page: 1, totalPages: 1 } })
    expect(wrapper.find('nav').exists()).toBe(false)
    await wrapper.setProps({ page: 2, totalPages: 3 })
    await click('Suivant')
    await click('Précédent')
    expect(wrapper.emitted('update:page')).toEqual([[3], [1]])
  })
})

describe('WatchedSourcesPanel', () => {
  const ROUTE = 'GET /users/nelly/watched-sources'
  const broken = { id: 's1', label: 'Label', url: 'https://l.test', lastError: 'Flux cassé' }
  const open = (isOwnProfile: boolean) =>
    render(WatchedSourcesPanel, { props: { username: 'nelly', isOwnProfile } })

  it('liste les sorties avec leur date', async () => {
    api.on(ROUTE, {
      sources: [broken],
      items: [
        { title: 'Sortie', pageUrl: 'https://l.test/1', sourceLabel: 'Label' },
        {
          title: 'Datée',
          pageUrl: 'https://l.test/2',
          sourceLabel: 'Label',
          coverUrl: 'https://l.test/c.jpg',
          publishedAt: '2026-03-01T23:30:00.000Z',
        },
      ],
    })
    const { wrapper } = await open(false)
    expect(wrapper.text()).toContain('1 mars 2026')
  })

  it('ne montre les erreurs d’une source qu’à la personne qui la suit', async () => {
    api.on(ROUTE, { sources: [broken], items: [] })
    expect((await open(true)).wrapper.text()).toContain('Flux cassé')
    expect((await open(false)).wrapper.text()).not.toContain('Flux cassé')
  })

  it('invite à suivre quelque chose sur son propre profil, et se tait ailleurs', async () => {
    expect((await open(true)).wrapper.text()).toContain('Suis un label')
    expect((await open(false)).wrapper.text()).toBe('')
  })
})

describe('les champs du formulaire de dépôt', () => {
  it('TracklistEditor ajoute et retire des lignes', async () => {
    const modelValue = [{ timecode: '0:00', artist: 'A', title: 'Un' }]
    const { wrapper, click } = await render(TracklistEditor, { props: { modelValue } })
    await click('+ Ajouter un morceau')
    expect(modelValue).toHaveLength(2)
    await wrapper.get('button[title="Supprimer ce morceau"]').trigger('click')
    expect(modelValue).toEqual([{ timecode: '', artist: '', title: '' }])
  })

  it('TagsField complète le tag en cours de frappe, au clavier comme à la souris', async () => {
    api.on('GET /mixes/tags', ['deep-house', 'house', 'dub'])
    const { wrapper } = await render(TagsField, { props: { modelValue: '' } })
    const input = wrapper.get('input')
    await input.setValue('dub, hou')
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['dub, hou'])
    await wrapper.setProps({ modelValue: 'dub, hou' })

    const options = wrapper.findAll('[role="option"]')
    expect(options.length).toBeGreaterThan(1)
    const key = (name: string) => input.trigger('keydown', { key: name })
    const active = () =>
      wrapper.findAll('[role="option"]').findIndex((o) => o.attributes('aria-selected') === 'true')
    await key('ArrowUp')
    expect(active()).toBe(options.length - 1)
    await key('ArrowDown')
    expect(active()).toBe(0)
    await key('Enter')
    expect(wrapper.emitted('update:modelValue')!.at(-1)![0]).toContain(options[0]!.text())

    await options[1]!.trigger('mousedown')
    expect(wrapper.emitted('update:modelValue')!.at(-1)![0]).toContain(options[1]!.text())

    await key('Escape')
    expect(wrapper.find('ul').exists()).toBe(false)
    await key('ArrowDown')
    await input.trigger('focus')
    expect(wrapper.find('ul').exists()).toBe(true)
    await input.trigger('blur')
    expect(wrapper.find('ul').exists()).toBe(false)
  })

  it('TagsField reste un champ ordinaire si les tags connus manquent', async () => {
    const { wrapper } = await render(TagsField, { props: { modelValue: 'hou' } })
    await wrapper.get('input').trigger('focus')
    expect(wrapper.find('ul').exists()).toBe(false)
  })

  it('TagsOverlay bascule, efface et se ferme', async () => {
    api.on('GET /mixes/tags', ['dub', 'house'])
    const { wrapper, click } = await render(TagsOverlay, { props: { selected: ['dub'] } })
    await click('#house')
    await click('Tout effacer')
    expect(wrapper.emitted()).toMatchObject({ toggle: [['house']], reset: [[]] })
    await wrapper.trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('MixAudioPreview écoute, saute et capture un minutage', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const { wrapper, click } = await render(MixAudioPreview, { props: { src: 'blob:1' } })
    const audio = wrapper.get<HTMLAudioElement>('audio')
    Object.defineProperty(audio.element, 'duration', { value: 100 })
    await audio.trigger('loadedmetadata')

    const toggle = wrapper.get('button')
    await toggle.trigger('click')
    expect(play).toHaveBeenCalled()
    await audio.trigger('play')
    await toggle.trigger('click')
    expect(pause).toHaveBeenCalled()
    await audio.trigger('pause')

    await wrapper.get('input').setValue('95')
    await click('+10s')
    expect(audio.element.currentTime).toBe(100)
    await click('-10s')
    expect(audio.element.currentTime).toBe(90)
    audio.element.currentTime = 72.8
    await audio.trigger('timeupdate')
    await click('+ Ajouter un morceau ici')
    expect(wrapper.emitted('capture')).toEqual([[72]])

    await wrapper.setProps({ src: 'blob:2' })
    expect(wrapper.text()).toContain('0:00 / 0:00')
  })
})

/** jsdom ne met rien en page : la largeur utile y vaut toujours zéro. */
function setWindowWidth(width: number) {
  vi.stubGlobal('innerWidth', width)
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(width)
}

describe('le décor', () => {
  it('EcoutezAilleurs coupe la lecture avant de partir ailleurs', async () => {
    const { wrapper, player } = await render(EcoutezAilleurs)
    player.play(mix)
    const link = wrapper.get('li a')
    link.element.addEventListener('click', (event) => event.preventDefault())
    await link.trigger('click')
    expect(player.isPlaying).toBe(false)
  })

  it('FeedLink annonce le flux dans l’en-tête tant qu’il est monté', async () => {
    const tag = () => document.head.querySelector('link[type="application/rss+xml"]')
    const { wrapper } = await render(FeedLink, {
      props: { href: '/rss', title: 'T', headOnly: true },
    })
    expect(tag()?.getAttribute('href')).toBe('/rss')
    expect(wrapper.find('a').exists()).toBe(false)
    wrapper.unmount()
    expect(tag()).toBeNull()
  })

  it('TraitsLateraux suit le défilement, sauf si le mouvement est réduit', async () => {
    const media = setMatchMedia(false)
    setWindowWidth(1456)
    vi.stubGlobal('scrollY', 100)
    const { wrapper } = await render(TraitsLateraux)
    const shift = () => wrapper.get('img').element.parentElement!.parentElement!.style.transform
    expect(shift()).toContain('-35px')
    expect(wrapper.findAll('img')).toHaveLength(20)

    const onPreference = media.addEventListener.mock.calls[0]![1]
    onPreference({ matches: true })
    await flushPromises()
    expect(shift()).not.toContain('-35px')
  })

  it('TraitsLateraux s’efface quand la marge est trop étroite', async () => {
    setMatchMedia(false)
    setWindowWidth(1456)
    const { wrapper } = await render(TraitsLateraux)
    expect(wrapper.findAll('img')).toHaveLength(20)

    setWindowWidth(1300)
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    expect(wrapper.findAll('img')).toHaveLength(0)
  })
})
