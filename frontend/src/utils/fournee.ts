export type FourneeLayout = 'large' | 'tall'

/** Le gabarit fixe le nombre de mix. L'API l'exige à la publication. */
export const MIXES_BY_LAYOUT: Record<FourneeLayout, number> = { large: 4, tall: 5 }

/**
 * La bande de mix d'un bandeau.
 *
 * `emptySlots` : les mix encore à choisir, en aperçu seulement. `columns` : les
 * colonnes au plus large. Un mix supprimé en laisse une de moins, et non un trou
 * en bout de rangée. Trois au minimum, comme au palier d'en dessous.
 */
export function fourneeBand(layout: FourneeLayout, mixCount: number, preview = false) {
  const expected = MIXES_BY_LAYOUT[layout]
  const emptySlots = preview ? Math.max(0, expected - mixCount) : 0
  return { emptySlots, columns: Math.min(expected, Math.max(3, mixCount + emptySlots)) }
}
