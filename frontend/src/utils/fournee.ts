export type FourneeLayout = 'large' | 'tall'

/** Le gabarit fixe le nombre de mix. L'API l'exige à la publication. */
export const MIXES_BY_LAYOUT: Record<FourneeLayout, number> = { large: 4, tall: 5 }
