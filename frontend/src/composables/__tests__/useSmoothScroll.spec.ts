import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, setMatchMedia, useHarness } from '@/__tests__/harness'
import { ecouterLeDefilement, poserLaPage, useSmoothScroll } from '../useSmoothScroll'

const lenis = vi.hoisted(() => ({
  on: vi.fn(),
  raf: vi.fn(),
  resize: vi.fn(),
  scrollTo: vi.fn(),
  destroy: vi.fn(),
}))
vi.mock('lenis', () => ({
  default: class {
    constructor() {
      return lenis
    }
  },
}))

useHarness()

let frames: FrameRequestCallback[]
const frame = () => frames.splice(0).forEach((callback) => callback(0))

beforeEach(() => {
  vi.clearAllMocks()
  frames = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
})

const Page = { setup: useSmoothScroll, template: '<div />' }

describe('useSmoothScroll', () => {
  it('prévient les abonnés quand la page bouge, et seulement alors', async () => {
    setMatchMedia(false)
    vi.stubGlobal('scrollY', 0)
    const heard = vi.fn()
    const stop = ecouterLeDefilement(heard)
    await render(Page)
    frame()
    heard.mockClear()

    vi.stubGlobal('scrollY', 700)
    frame()
    frame()
    expect(heard.mock.calls).toEqual([[700]])

    stop()
    vi.stubGlobal('scrollY', 900)
    frame()
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('pose la page par Lenis, remesurée, deux fois de suite', async () => {
    setMatchMedia(false)
    const { wrapper } = await render(Page)
    poserLaPage(0)
    frame()
    expect(lenis.resize).toHaveBeenCalledTimes(2)
    expect(lenis.scrollTo).toHaveBeenLastCalledWith(0, { immediate: true, force: true })
    wrapper.unmount()
    expect(lenis.destroy).toHaveBeenCalled()
  })

  it('laisse le défilement natif quand le mouvement est réduit', async () => {
    setMatchMedia(true)
    await render(Page)
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    poserLaPage(120)
    expect(scrollTo).toHaveBeenCalledWith({ top: 120, left: 0, behavior: 'instant' })

    const target = document.body.appendChild(document.createElement('p'))
    target.id = 'ancre'
    target.scrollIntoView = vi.fn()
    poserLaPage('#ancre')
    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant' })
    expect(lenis.scrollTo).not.toHaveBeenCalled()
  })
})
