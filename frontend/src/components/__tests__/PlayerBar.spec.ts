import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  aMix,
  anAccount,
  api,
  author,
  deferred,
  failure,
  render,
  useHarness,
} from '@/__tests__/harness'
import { loadMixcloudWidgetApi } from '@/utils/mixcloud'
import { loadSoundcloudWidgetApi } from '@/utils/soundcloud'
import PlayerBar from '../PlayerBar.vue'

// Les deux scripts tiers sont la frontière : on remplace leur chargement, et
// tout le reste (adresses d'iframe, enveloppe SoundCloud) reste le vrai code.
vi.mock('@/utils/mixcloud', async (original) => ({
  ...(await original<typeof import('@/utils/mixcloud')>()),
  loadMixcloudWidgetApi: vi.fn(),
}))
vi.mock('@/utils/soundcloud', async (original) => ({
  ...(await original<typeof import('@/utils/soundcloud')>()),
  loadSoundcloudWidgetApi: vi.fn(),
}))

useHarness()

const HOSTED = aMix()
const MIXCLOUD = aMix({ id: 'mc', audioUrl: null, sourceType: 'mixcloud', sourceRef: '/dj/set/' })
const SOUNDCLOUD = aMix({
  id: 'sc',
  audioUrl: null,
  sourceType: 'soundcloud',
  sourceRef: 'https://soundcloud.com/dj/set',
})

let play: ReturnType<typeof vi.spyOn>
let pause: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  // Le clic qui lance la lecture : sans lui, un widget tiers n'a pas le droit de démarrer.
  Object.defineProperty(navigator, 'userActivation', {
    value: { isActive: true },
    configurable: true,
  })
  api.on('POST /mixes/m1/play', {}).on('POST /mixes/mc/play', {}).on('POST /mixes/sc/play', {})
})

/** Un widget Mixcloud dont le test déclenche lui-même les événements. */
function fakeMixcloud(over: Record<string, unknown> = {}) {
  const handlers: Record<string, ((...args: unknown[]) => void) | undefined> = {}
  const event = (name: string) => ({
    on: (handler: (...args: unknown[]) => void) => (handlers[name] = handler),
    off: () => (handlers[name] = undefined),
  })
  const widget = {
    ready: Promise.resolve(),
    play: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn().mockResolvedValue(undefined),
    seek: vi.fn().mockResolvedValue(true),
    getDuration: vi.fn().mockResolvedValue(1800),
    events: Object.fromEntries(
      ['progress', 'play', 'pause', 'ended', 'error'].map((name) => [name, event(name)]),
    ),
    ...over,
  }
  vi.mocked(loadMixcloudWidgetApi).mockResolvedValue({ PlayerWidget: () => widget } as never)
  const fire = async (name: string, ...args: unknown[]) => {
    handlers[name]?.(...args)
    await flushPromises()
  }
  return { widget, handlers, fire }
}

/** Le widget SoundCloud brut, tel que leur script l'expose. */
function fakeSoundcloud({ ready = true } = {}) {
  const handlers: Record<string, ((...args: unknown[]) => void) | undefined> = {}
  const raw = {
    bind: (name: string, handler: (...args: unknown[]) => void) => {
      handlers[name] = handler
      if (name === 'ready' && ready) handler()
    },
    unbind: vi.fn((name: string) => (handlers[name] = undefined)),
    play: vi.fn(),
    pause: vi.fn(),
    seekTo: vi.fn(),
    getPosition: (cb: (ms: number) => void) => cb(0),
    getDuration: (cb: (ms: number) => void) => cb(2_400_000),
  }
  const Widget = Object.assign(() => raw, {
    Events: {
      READY: 'ready',
      FINISH: 'finish',
      ERROR: 'error',
      PLAY_PROGRESS: 'progress',
      PLAY: 'play',
    },
  })
  vi.mocked(loadSoundcloudWidgetApi).mockResolvedValue({ Widget } as never)
  const fire = async (name: string, ...args: unknown[]) => {
    handlers[name]?.(...args)
    await flushPromises()
  }
  return { raw, fire }
}

describe('PlayerBar, un mix hébergé', () => {
  it('reste absent tant que rien n’est lancé', async () => {
    const { wrapper } = await render(PlayerBar)
    expect(wrapper.find('audio').exists()).toBe(false)
    expect(wrapper.find('input').exists()).toBe(false)
  })

  it('charge l’audio, compte l’écoute et suit la position', async () => {
    const { wrapper, player } = await render(PlayerBar)
    player.play(HOSTED)
    await flushPromises()

    const audio = wrapper.get<HTMLAudioElement>('audio')
    expect(audio.attributes('src')).toBe('https://media.test/audio/m1.mp3')
    expect(api.to('POST /mixes/m1/play')).toHaveLength(1)

    Object.defineProperty(audio.element, 'duration', { value: 600 })
    await audio.trigger('loadedmetadata')
    audio.element.currentTime = 65
    await audio.trigger('timeupdate')
    expect(player.currentTime).toBe(65)
    expect(wrapper.text()).toContain('1:05 / 10:00')

    await wrapper.get('input').setValue('120')
    expect(audio.element.currentTime).toBe(120)
    expect(player.currentTime).toBe(120)

    await audio.trigger('ended')
    await flushPromises()
    expect(player.isPlaying).toBe(false)
  })

  it('met en pause et relance l’élément audio', async () => {
    const { player, click } = await render(PlayerBar)
    player.play(HOSTED)
    await flushPromises()
    await click('Pause')
    expect(pause).toHaveBeenCalled()
    await click('Lecture')
    expect(play).toHaveBeenCalled()
  })

  it('attend les métadonnées pour sauter à un morceau, puis saute tout de suite', async () => {
    const { wrapper, player } = await render(PlayerBar)
    player.playAt(HOSTED, 300)
    await flushPromises()
    const audio = wrapper.get<HTMLAudioElement>('audio')
    expect(player.pendingSeekSec).toBe(300)

    await audio.trigger('loadedmetadata')
    expect(audio.element.currentTime).toBe(300)
    expect(player.pendingSeekSec).toBeNull()

    Object.defineProperty(audio.element, 'readyState', { value: 1 })
    player.playAt(HOSTED, 400)
    await flushPromises()
    expect(audio.element.currentTime).toBe(400)
  })

  it('ne nomme aucun morceau quand la tracklist n’a pas de minutage', async () => {
    const { wrapper, player } = await render(PlayerBar)
    player.play(
      aMix({
        tracklist: [
          { id: 't1', artist: 'A', title: 'Premier', timecodeSec: 0 },
          { id: 't2', artist: 'B', title: 'Dernier', timecodeSec: 0 },
        ],
      }),
    )
    player.setCurrentTime(70)
    await flushPromises()
    expect(wrapper.text()).not.toContain('Dernier')
  })

  it('nomme le morceau en cours', async () => {
    const { wrapper, player } = await render(PlayerBar)
    player.play(
      aMix({
        artist: 'Ron Trent',
        user: author(),
        tracklist: [
          { id: 't1', artist: 'A', title: 'Un', timecodeSec: 0 },
          { id: 't2', artist: '', title: 'Deux', timecodeSec: 60 },
          { id: 't3', artist: 'C', title: 'Trois', timecodeSec: 120 },
        ],
      }),
    )
    await flushPromises()
    expect(wrapper.text()).toContain('A – Un')
    player.setCurrentTime(70)
    await flushPromises()
    expect(wrapper.text()).toContain('Deux')
    expect(wrapper.text()).not.toContain('Trois')
  })

  it.each([
    [HOSTED, 'Ce fichier audio est illisible.'],
    [
      aMix({ id: 'r', audioUrl: null, sourceType: 'remote', sourceRef: 'https://x.test/a.mp3' }),
      'La source de ce mix ne répond plus',
    ],
  ])('dit pourquoi l’audio ne se lit pas', async (mix, message) => {
    const { wrapper, player } = await render(PlayerBar)
    player.play(mix)
    await flushPromises()
    await wrapper.get('audio').trigger('error')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain(message)
    expect(player.isPlaying).toBe(false)
  })

  it('refuse la lecture d’un mix sans source', async () => {
    const { wrapper, player } = await render(PlayerBar)
    player.play(aMix({ audioUrl: null }))
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain("n'a pas de source audio")
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })

  it('ouvre ses liens dans un nouvel onglet quand il est intégré ailleurs', async () => {
    const { wrapper, player } = await render(PlayerBar, { at: '/embed/mixes/nelly/x' })
    player.load(HOSTED)
    await flushPromises()
    expect(wrapper.get('a').attributes('target')).toBe('_blank')
  })
})

describe('PlayerBar, un mix Mixcloud', () => {
  it('démarre le widget une fois chargé, et suit ses événements', async () => {
    const { widget, fire, handlers } = fakeMixcloud()
    const { wrapper, player, click } = await render(PlayerBar)
    player.playAt(MIXCLOUD, 42)
    await expect.poll(() => widget.play.mock.calls.length).toBe(1)

    expect(wrapper.get('iframe').attributes('src')).toContain('feed=%2Fdj%2Fset%2F')
    expect(widget.seek).toHaveBeenCalledWith(42)
    expect(player.duration).toBe(1800)
    expect(wrapper.text()).toContain('Chargement…')

    await fire('play')
    await fire('progress', 50, 1900)
    expect(wrapper.text()).toContain('0:50 / 31:40')

    await wrapper.get('input').setValue('100')
    expect(widget.seek).toHaveBeenLastCalledWith(100)

    player.playAt(MIXCLOUD, 200)
    await flushPromises()
    expect(widget.seek).toHaveBeenLastCalledWith(200)

    await click('Pause')
    expect(widget.pause).toHaveBeenCalled()
    await click('Lecture')
    expect(widget.play).toHaveBeenCalledTimes(2)

    await fire('pause')
    expect(player.isPlaying).toBe(false)

    // Changer de mix débranche l'ancien widget.
    player.play(HOSTED)
    await flushPromises()
    expect(handlers.progress).toBeUndefined()
  })

  it('ignore une pause venue avant la première lecture', async () => {
    const { widget, fire } = fakeMixcloud()
    const { player } = await render(PlayerBar)
    player.play(MIXCLOUD)
    await expect.poll(() => widget.play.mock.calls.length).toBe(1)
    await fire('pause')
    expect(player.isPlaying).toBe(true)
    await fire('ended')
    expect(player.isPlaying).toBe(false)
  })

  it('ne lance rien tout seul sans geste de la personne', async () => {
    Object.defineProperty(navigator, 'userActivation', {
      value: { isActive: false },
      configurable: true,
    })
    const { widget } = fakeMixcloud()
    const { wrapper, player } = await render(PlayerBar)
    player.play(MIXCLOUD)
    await expect.poll(() => player.duration).toBe(1800)
    expect(widget.play).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('Chargement…')
  })

  it('montre l’échec annoncé par le widget', async () => {
    const { widget, fire } = fakeMixcloud()
    const { wrapper, player } = await render(PlayerBar)
    player.play(MIXCLOUD)
    await expect.poll(() => widget.play.mock.calls.length).toBe(1)
    await fire('error')
    expect(wrapper.get('[role="alert"]').text()).toContain('La lecture Mixcloud a échoué')
  })

  it('montre que le script Mixcloud n’a pas pu être chargé', async () => {
    vi.mocked(loadMixcloudWidgetApi).mockRejectedValue(new Error('bloqué'))
    const { wrapper, player } = await render(PlayerBar)
    player.play(MIXCLOUD)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Le lecteur Mixcloud')
    expect(player.isPlaying).toBe(false)
  })

  it('renonce après quinze secondes sans réponse', async () => {
    fakeMixcloud({ ready: new Promise(() => {}) })
    const { wrapper, player } = await render(PlayerBar)
    vi.useFakeTimers()
    player.play(MIXCLOUD)
    await vi.advanceTimersByTimeAsync(14_000)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(wrapper.get('[role="alert"]').text()).toContain('introuvable sur Mixcloud')
  })

  it('redemande la durée, puis conclut que le mix a été retiré', async () => {
    const { widget } = fakeMixcloud({ getDuration: vi.fn().mockResolvedValue(0) })
    const { wrapper, player } = await render(PlayerBar)
    vi.useFakeTimers()
    player.play(MIXCLOUD)
    await vi.advanceTimersByTimeAsync(8_000)
    expect(widget.getDuration).toHaveBeenCalledTimes(6)
    expect(wrapper.get('[role="alert"]').text()).toContain("n'a pas pu être chargé depuis Mixcloud")
  })

  it('abandonne le chargement si un autre mix est lancé entre-temps', async () => {
    const script = deferred<never>()
    vi.mocked(loadMixcloudWidgetApi).mockReturnValue(script.promise)
    const { wrapper, player } = await render(PlayerBar)
    player.play(MIXCLOUD)
    await flushPromises()
    player.play(HOSTED)
    await flushPromises()
    script.reject(new Error('trop tard'))
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(player.isPlaying).toBe(true)
  })
})

describe('PlayerBar, un mix SoundCloud', () => {
  it('joue, saute, suit la position et s’arrête à la fin', async () => {
    const { raw, fire } = fakeSoundcloud()
    const { wrapper, player, click } = await render(PlayerBar)
    player.playAt(SOUNDCLOUD, 30)
    await expect.poll(() => player.duration).toBe(2400)

    expect(raw.play).toHaveBeenCalled()
    expect(raw.seekTo).toHaveBeenCalledWith(30_000)

    await fire('play')
    await fire('progress', { currentPosition: 61_000 })
    expect(wrapper.text()).toContain('1:01 / 40:00')

    await click('Pause')
    expect(raw.pause).toHaveBeenCalled()

    player.play(SOUNDCLOUD)
    await fire('finish')
    expect(player.isPlaying).toBe(false)

    player.play(HOSTED)
    await flushPromises()
    expect(raw.unbind).toHaveBeenCalledWith('progress')
  })

  it('dit quand SoundCloud interdit l’intégration', async () => {
    const { fire } = fakeSoundcloud({ ready: false })
    const { wrapper, player } = await render(PlayerBar)
    player.play(SOUNDCLOUD)
    await flushPromises()
    await fire('error')
    expect(wrapper.get('[role="alert"]').text()).toContain('SoundCloud en interdit')
  })

  it('dit quand le script SoundCloud n’a pas pu être chargé', async () => {
    vi.mocked(loadSoundcloudWidgetApi).mockRejectedValue(new Error('bloqué'))
    const { wrapper, player } = await render(PlayerBar)
    player.play(SOUNDCLOUD)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Le lecteur SoundCloud')
  })
})

describe('PlayerBar, l’enchaînement', () => {
  const NEXT = aMix({ id: 'm2', title: 'Le suivant', audioUrl: 'audio/m2.mp3' })
  const noGesture = () =>
    Object.defineProperty(navigator, 'userActivation', {
      value: { isActive: false },
      configurable: true,
    })

  beforeEach(() => {
    api.on('POST /mixes/m2/play', {})
  })

  it('annonce le suivant et y passe d’un clic', async () => {
    const { wrapper, player } = await render(PlayerBar)
    player.play(HOSTED, { mixes: [HOSTED, NEXT] })
    await flushPromises()
    expect(wrapper.get('[data-test="a-suivre"]').text()).toBe('À suivre : Le suivant')

    await wrapper.get('[aria-label="Mix suivant : Le suivant"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('audio').attributes('src')).toContain('m2.mp3')
    expect(wrapper.find('[data-test="a-suivre"]').exists()).toBe(false)
  })

  it('tire la suite au hasard dès que le dernier mix connu commence', async () => {
    api.on('GET /mixes/random', { mix: NEXT })
    const { wrapper, player } = await render(PlayerBar)
    player.play(HOSTED)
    await flushPromises()
    expect(player.nextMix?.id).toBe('m2')
    await wrapper.get('audio').trigger('ended')
    await flushPromises()
    expect(player).toMatchObject({ currentMix: { id: 'm2' }, isPlaying: true })
  })

  it('passe de l’audio à Mixcloud puis à SoundCloud sans nouveau clic', async () => {
    const mixcloud = fakeMixcloud()
    const soundcloud = fakeSoundcloud()
    const { wrapper, player } = await render(PlayerBar)
    player.play(HOSTED, { mixes: [HOSTED, MIXCLOUD, SOUNDCLOUD, NEXT] })
    await flushPromises()
    noGesture()

    await wrapper.get('audio').trigger('ended')
    await flushPromises()
    expect(mixcloud.widget.play).toHaveBeenCalled()

    // Mixcloud annonce une pause juste avant la fin.
    await mixcloud.fire('play')
    await mixcloud.fire('pause')
    await mixcloud.fire('ended')
    expect(soundcloud.raw.play).toHaveBeenCalled()

    await soundcloud.fire('play')
    await soundcloud.fire('finish')
    expect(wrapper.get('audio').attributes('src')).toContain('m2.mp3')
    expect(player.isPlaying).toBe(true)
  })

  it('passe un mix illisible et le nomme', async () => {
    const { wrapper, player } = await render(PlayerBar)
    player.play(HOSTED, { mixes: [HOSTED, NEXT] })
    await flushPromises()
    await wrapper.get('audio').trigger('error')
    await flushPromises()
    expect(player).toMatchObject({ currentMix: { id: 'm2' }, isPlaying: true })
    expect(wrapper.get('[role="status"]').text()).toContain('Fond de casserole')
  })

  it('nomme tous les mix passés d’affilée, puis efface l’annonce', async () => {
    vi.useFakeTimers()
    try {
      const { wrapper, player } = await render(PlayerBar)
      const silent = aMix({ id: 'x', title: 'Muet', audioUrl: null })
      player.play(HOSTED, { mixes: [HOSTED, silent, NEXT] })
      await flushPromises()
      await wrapper.get('audio').trigger('error')
      await flushPromises()
      expect(wrapper.get('[role="status"]').text()).toMatch(/Fond de casserole.*Muet/)
      await vi.advanceTimersByTimeAsync(11_000)
      expect(wrapper.find('[role="status"]').exists()).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('passe un mix que SoundCloud refuse après s’être dit prêt', async () => {
    const soundcloud = fakeSoundcloud()
    const { wrapper, player } = await render(PlayerBar)
    player.play(SOUNDCLOUD, { mixes: [SOUNDCLOUD, NEXT] })
    await flushPromises()
    await soundcloud.fire('error')
    expect(player).toMatchObject({ currentMix: { id: 'm2' }, isPlaying: true })
    expect(wrapper.get('[role="status"]').text()).toContain(SOUNDCLOUD.title)
  })

  it('renonce après cinq mix illisibles de suite', async () => {
    const many = Array.from({ length: 8 }, (_, i) => aMix({ id: `x${i}`, audioUrl: null }))
    const { wrapper, player } = await render(PlayerBar)
    player.play(many[0]!, { mixes: many })
    await flushPromises()
    expect(player).toMatchObject({ currentMix: { id: 'x5' }, isPlaying: false })
    expect(wrapper.get('[role="alert"]').text()).toContain('pas de source audio')
  })

  it('se remet en pause quand le navigateur refuse un départ sans clic', async () => {
    vi.useFakeTimers()
    try {
      const { wrapper, player } = await render(PlayerBar)
      player.play(HOSTED, { mixes: [HOSTED, NEXT, MIXCLOUD] })
      await flushPromises()
      await wrapper.get('audio').trigger('ended')
      await flushPromises()
      await vi.advanceTimersByTimeAsync(29_000)
      expect(player.isPlaying).toBe(true)
      await vi.advanceTimersByTimeAsync(2_000)
      expect(player.isPlaying).toBe(false)
      await wrapper.get('[aria-label="Lecture"]').trigger('click')
      expect(player).toMatchObject({ currentMix: { id: 'm2' }, isPlaying: true })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('PlayerBar, le temps joué', () => {
  const LISTENING = 'POST /mixes/m1/listening'
  const sent = (route = LISTENING) =>
    api.to(route).map(({ body }) => (body as { seconds: number }).seconds)

  beforeEach(() => {
    vi.useFakeTimers()
    for (const id of ['m1', 'm2', 'mc', 'sc']) {
      api.on(`POST /mixes/${id}/play`, {}).on(`POST /mixes/${id}/listening`, {})
    }
  })

  type Player = Awaited<ReturnType<typeof render>>['player']
  /** `seconds` de lecture, le moteur donnant sa position toutes les `step` secondes. */
  async function listen(player: Player, seconds: number, step = 1) {
    for (let n = 0; n < seconds; n += step) {
      await vi.advanceTimersByTimeAsync(step * 1000)
      player.setCurrentTime(player.currentTime + step)
    }
    await flushPromises()
  }

  async function playing(options: Parameters<typeof render>[1] = { as: anAccount() }) {
    const rendered = await render(PlayerBar, options)
    rendered.player.play(HOSTED)
    await flushPromises()
    return rendered
  }

  it('l’envoie chaque minute, puis le reste à la pause', async () => {
    const { player } = await playing()
    await listen(player, 59)
    expect(sent()).toEqual([])
    await listen(player, 1)
    expect(sent()).toEqual([60])
    await listen(player, 30)
    player.pause()
    await flushPromises()
    expect(sent()).toEqual([60, 30])
  })

  it('ne compte ni un saut en avant, ni un retour en arrière', async () => {
    const { player } = await playing()
    await listen(player, 10)
    player.setCurrentTime(3000)
    await listen(player, 10)
    player.setCurrentTime(5)
    await listen(player, 10)
    player.pause()
    await flushPromises()
    expect(sent()).toEqual([30])
  })

  it('ne compte pas un saut fait pendant une pause', async () => {
    const { player } = await playing()
    player.pause()
    await vi.advanceTimersByTimeAsync(600_000)
    player.setCurrentTime(500)
    player.play(HOSTED)
    await listen(player, 10)
    player.pause()
    await flushPromises()
    expect(sent()).toEqual([10])
  })

  it('ne compte pas un chargement où la position reste immobile', async () => {
    const { player } = await playing()
    await vi.advanceTimersByTimeAsync(90_000)
    player.setCurrentTime(0.5)
    await listen(player, 10)
    player.pause()
    await flushPromises()
    expect(sent()).toEqual([10])
  })

  it('compte tout l’intervalle d’un onglet ralenti, sans dépasser deux minutes par envoi', async () => {
    const { player } = await playing()
    await listen(player, 300, 300)
    player.pause()
    await flushPromises()
    expect(sent()).toEqual([120, 120, 60])
  })

  it('rend le reste au mix que l’on quitte, pas au suivant', async () => {
    const { player } = await playing()
    await listen(player, 20)
    player.play(aMix({ id: 'm2' }))
    await flushPromises()
    await listen(player, 15)
    player.pause()
    await flushPromises()
    expect(sent()).toEqual([20])
    expect(sent('POST /mixes/m2/listening')).toEqual([15])
  })

  it.each([
    ['un visiteur', {}],
    ['un lecteur intégré', { as: anAccount(), at: '/embed/mixes/nelly/fond-de-casserole' }],
  ])('n’envoie rien pour %s', async (_, options) => {
    const { player } = await playing(options)
    await listen(player, 120)
    player.pause()
    await flushPromises()
    expect(sent()).toEqual([])
  })

  it('se tait quand l’envoi échoue, et continue', async () => {
    api.on(LISTENING, failure(500))
    const { player, auth } = await playing()
    await listen(player, 120)
    expect(sent()).toEqual([60, 60])
    expect(player.isPlaying).toBe(true)
    expect(auth.isAuthenticated).toBe(true)
  })

  it('suit l’élément audio', async () => {
    const { wrapper, player } = await playing()
    const audio = wrapper.get<HTMLAudioElement>('audio')
    for (let second = 0; second <= 60; second++) {
      audio.element.currentTime = second
      await audio.trigger('timeupdate')
      await vi.advanceTimersByTimeAsync(1000)
    }
    expect(player.currentTime).toBe(60)
    expect(sent()).toEqual([60])
  })

  it('suit le widget Mixcloud', async () => {
    const { fire } = fakeMixcloud()
    const { player } = await render(PlayerBar, { as: anAccount() })
    player.play(MIXCLOUD)
    await flushPromises()
    await fire('play')
    for (let second = 0; second <= 60; second++) {
      await fire('progress', second, 1800)
      await vi.advanceTimersByTimeAsync(1000)
    }
    expect(sent('POST /mixes/mc/listening')).toEqual([60])
  })

  it('suit le widget SoundCloud', async () => {
    const { fire } = fakeSoundcloud()
    const { player } = await render(PlayerBar, { as: anAccount() })
    player.play(SOUNDCLOUD)
    await flushPromises()
    await fire('play')
    for (let second = 0; second <= 60; second++) {
      await fire('progress', { currentPosition: second * 1000 })
      await vi.advanceTimersByTimeAsync(1000)
    }
    expect(sent('POST /mixes/sc/listening')).toEqual([60])
  })
})
