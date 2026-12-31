import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { aMix, render, useHarness } from '@/__tests__/harness'
import WaveformPlayer from '../WaveformPlayer.vue'

useHarness()

/** Un canvas qui note la couleur de chaque barre peinte. */
let bars: string[]
let frames: FrameRequestCallback[]
let resize: () => void

beforeEach(() => {
  bars = []
  frames = []
  const ctx = {
    fillStyle: '',
    setTransform: vi.fn(),
    clearRect: () => (bars = []),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    fill() {
      bars.push(this.fillStyle)
    },
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 100,
    width: 200,
    height: 40,
  } as DOMRect)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe() {}
      disconnect() {}
    },
  )
})

const mix = aMix({ durationSec: 1000 })
const played = () => bars.filter((color) => color === '#f97316').length

describe('WaveformPlayer', () => {
  it('peint toutes les barres en sourdine tant que le mix ne joue pas', async () => {
    await render(WaveformPlayer, { props: { mix, barCount: 20 } })
    expect(bars).toHaveLength(20)
    expect(played()).toBe(0)
  })

  it('déduit le nombre de barres de la largeur, et repeint au redimensionnement', async () => {
    await render(WaveformPlayer, { props: { mix } })
    expect(bars).toHaveLength(40)
    bars = []
    resize()
    expect(bars).toHaveLength(40)
  })

  it('avance la couleur avec la lecture, image par image, puis s’arrête à la pause', async () => {
    const { player, click } = await render(WaveformPlayer, { props: { mix, barCount: 20 } })
    await click('Lire ce mix')
    expect(player.currentMix?.id).toBe('m1')

    player.setCurrentTime(500)
    frames.shift()!(0)
    expect(played()).toBe(10)
    expect(frames).toHaveLength(1)

    await click('Mettre en pause')
    expect(player.isPlaying).toBe(false)
    expect(frames).toHaveLength(0)

    // La vraie durée, une fois connue, prime sur celle de la fiche.
    player.setDuration(2000)
    await flushPromises()
    expect(played()).toBe(5)
  })

  it('lance le mix à l’endroit cliqué', async () => {
    const { wrapper, player } = await render(WaveformPlayer, { props: { mix } })
    const track = wrapper.get('canvas')
    await track.trigger('click', { clientX: 150 })
    expect(player.pendingSeekSec).toBe(250)
    await track.trigger('click', { clientX: 9999 })
    expect(player.pendingSeekSec).toBe(1000)
  })

  it('ne saute nulle part quand la durée est inconnue', async () => {
    const { wrapper, player } = await render(WaveformPlayer, {
      props: { mix: aMix({ durationSec: null }) },
    })
    await wrapper.get('canvas').trigger('click', { clientX: 150 })
    expect(player.currentMix).toBeNull()
  })
})
