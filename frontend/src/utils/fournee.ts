import type { AdminFournee } from '@/types'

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

/** Le jour de Paris, comme l'API pour la fournée en cours. */
export function parisToday(now: Date = new Date()): string {
  // `sv-SE` écrit les dates en AAAA-MM-JJ.
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(now)
}

/** « 12 déc. 2026 ». Lu et écrit en UTC : le fuseau du lecteur ne décale pas le jour. */
export function formatDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** L'état affiché. Une fournée publiée dit en plus où elle en est de ses dates. */
export function statusLabel(
  { status, startsOn, endsOn }: Pick<AdminFournee, 'status' | 'startsOn' | 'endsOn'>,
  today: string,
): string {
  if (status === 'draft') return 'Brouillon'
  if (status === 'paused') return 'En veille'
  if (startsOn && startsOn > today) return 'Publiée · programmée'
  // Le dernier jour est compris.
  if (endsOn && endsOn < today) return 'Publiée · terminée'
  return 'Publiée · en ligne'
}
