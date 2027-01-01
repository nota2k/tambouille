import { Swiper } from 'swiper/vue'
import { describe, expect, it } from 'vitest'
import { aFournee, aMix, render, useHarness } from '@/__tests__/harness'
import type { Fournee } from '@/types'
import FourneeBanner from '../FourneeBanner.vue'

useHarness()

const mixes = (count: number) =>
  Array.from({ length: count }, (_, i) => aMix({ id: `m${i + 1}`, title: `Mix ${i + 1}` }))

const banner = (over: Partial<Fournee>, preview?: boolean) =>
  render(FourneeBanner, { props: { fournee: aFournee(over), preview } })

/** Les emplacements vides sont des cartes muettes : ni lien ni bouton. */
function slots(wrapper: Awaited<ReturnType<typeof banner>>['wrapper']) {
  const items = wrapper.findAll('li')
  const filled = items.filter((li) => li.find('button').exists()).length
  return { filled, empty: items.length - filled }
}

describe('FourneeBanner', () => {
  it('ne peint son fond que si elle est inversée, pour laisser voir les traits', async () => {
    const background = async (inverted: boolean) => {
      const { wrapper } = await banner({ layout: 'large', inverted })
      return wrapper.get<HTMLElement>('section').element.style.backgroundColor
    }
    expect(await background(false)).toBe('')
    expect(await background(true)).toBe('#000000')
  })

  it.each([{ layout: 'large' }, { layout: 'tall' }, { layout: 'tall', inverted: true }] as const)(
    'enfourne le premier mix (%o)',
    async (over) => {
      const { wrapper, player, click } = await banner({ ...over, mixes: mixes(2) })
      expect(wrapper.get('section').attributes('aria-label')).toContain('La fournée n°21')
      await click('Tout enfourner — 2 h')
      expect(player.currentMix?.id).toBe('m1')
      expect(player.nextMix?.id).toBe('m2')
      await click('Lire')
      expect(player.currentMix?.id).toBe('m2')
    },
  )

  it.each(['large', 'tall'] as const)(
    'se resserre sur les mix restants, sans emplacement vide (%s)',
    async (layout) => {
      const { wrapper } = await banner({ layout, mixes: mixes(3) })
      expect(slots(wrapper)).toEqual({ filled: 3, empty: 0 })
      expect(wrapper.get('.fournee-swiper').attributes('style')).toContain('--fournee-columns: 3')
    },
  )

  it.each([
    ['large', 0, 4],
    ['large', 3, 1],
    ['large', 4, 0],
    ['large', 5, 0],
    ['tall', 0, 5],
    ['tall', 3, 2],
    ['tall', 5, 0],
  ] as const)('en aperçu, %s de %i mix : %i emplacements vides', async (layout, count, empty) => {
    const { wrapper } = await banner({ layout, mixes: mixes(count) }, true)
    expect(slots(wrapper)).toEqual({ filled: count, empty })
    expect(wrapper.get('.fournee-swiper').attributes('style')).toContain(
      `--fournee-columns: ${layout === 'large' ? 4 : 5}`,
    )
  })

  it('en aperçu, montre toute la bande haute dès `lg`, où il est rendu à 1280 px', async () => {
    const columnsAt = async (preview: boolean) => {
      const { wrapper } = await banner({ layout: 'tall', mixes: mixes(5) }, preview)
      return wrapper.getComponent(Swiper).props('breakpoints') as object
    }
    expect(await columnsAt(true)).toMatchObject({ 1024: { slidesPerView: 5 } })
    expect(await columnsAt(false)).not.toHaveProperty('1024')
  })

  it.each(['large', 'tall'] as const)('ne lance rien sans mix (%s)', async (layout) => {
    const { player, click } = await banner({ layout, mixes: [] }, true)
    await click('Tout enfourner')
    expect(player.currentMix).toBeNull()
  })
})
