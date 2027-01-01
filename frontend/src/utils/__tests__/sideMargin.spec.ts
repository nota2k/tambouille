import { describe, expect, it } from 'vitest'
import { fittedHeight, MIN_MARGIN, rotatedWidth, sideMargin } from '../sideMargin'

describe('la marge des traits décoratifs', () => {
  it('est la place à côté de la colonne', () => {
    expect(sideMargin(1456, 1456)).toBe(96)
    expect(sideMargin(2560, 2560)).toBe(338)
  })

  it('ne suffit pas quand la colonne remplit la fenêtre', () => {
    for (const width of [375, 900, 1280, 1600, 1920]) {
      expect(sideMargin(width, width)).toBeLessThan(MIN_MARGIN)
    }
  })

  it('retire la barre de défilement de la place, pas du palier', () => {
    expect(sideMargin(1600, 1585)).toBe(8)
    expect(sideMargin(1456, 1440)).toBe(88)
  })
})

describe('la taille des traits décoratifs', () => {
  it('tient dans la marge à tous les angles', () => {
    for (let angle = 0; angle <= 360; angle += 5) {
      const height = fittedHeight(250, 0.75, angle, 96)
      expect(rotatedWidth(height, 0.75, angle)).toBeLessThanOrEqual(96.001)
    }
  })

  it("ne change pas quand il y a la place, et n'agrandit jamais", () => {
    expect(fittedHeight(100, 0.6, 0, 300)).toBe(100)
  })
})
