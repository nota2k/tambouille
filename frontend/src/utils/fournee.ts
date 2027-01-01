import type { AdminFournee } from '@/types'

export type FourneeLayout = 'large' | 'tall'

/** Le gabarit fixe le nombre de mix. L'API l'exige à la publication. */
export const MIXES_BY_LAYOUT: Record<FourneeLayout, number> = { large: 4, tall: 5 }

const COUNT_IN_WORDS: Record<FourneeLayout, string> = { large: 'quatre', tall: 'cinq' }

/** Ce que l'éditeur compose. L'identifiant et l'état viennent de l'API. */
export type FourneeDraft = Omit<AdminFournee, 'id' | 'status'>

/** Les champs qui peuvent porter une erreur, sous le nom que leur donne l'API. */
export const FOURNEE_FIELDS = [
  'number',
  'title',
  'period',
  'color',
  'curator',
  'intro',
  'startsOn',
  'endsOn',
  'mixIds',
] as const
export type FourneeField = (typeof FOURNEE_FIELDS)[number]

export const isHexColor = (color: string) => /^#[0-9a-f]{6}$/i.test(color)

export const isFourneeNumber = (number: number) =>
  Number.isInteger(number) && number >= 1 && number <= 9999

/**
 * Ce qui manque à une fournée pour être publiée. Les règles et les phrases sont
 * celles de l'API, qui a le dernier mot.
 */
export function publicationErrors(d: FourneeDraft): Partial<Record<FourneeField, string>> {
  const errors: Partial<Record<FourneeField, string>> = {}
  if (!isFourneeNumber(d.number)) errors.number = 'un nombre entier, de 1 à 9999'
  for (const field of ['title', 'period', 'curator', 'intro'] as const) {
    if (!d[field].trim()) errors[field] = 'à remplir'
  }
  for (const field of ['startsOn', 'endsOn'] as const) {
    if (!d[field]) errors[field] = 'à remplir'
  }
  // Des jours au même format se comparent comme des textes.
  if (d.startsOn && d.endsOn && d.endsOn < d.startsOn) {
    errors.endsOn = 'la fin tombe avant le début'
  }
  if (!isHexColor(d.color)) errors.color = 'exemple : #2D5FA8'
  if (d.mixes.length !== MIXES_BY_LAYOUT[d.layout]) {
    errors.mixIds = `il faut ${COUNT_IN_WORDS[d.layout]} mix pour ce gabarit`
  }
  return errors
}

/** Les fournées publiées qui partagent au moins un jour avec celle-ci. */
export function overlapping(
  d: FourneeDraft,
  selfId: string | null,
  all: AdminFournee[],
): AdminFournee[] {
  const { startsOn, endsOn } = d
  if (!startsOn || !endsOn || endsOn < startsOn) return []
  return all.filter(
    (other) =>
      other.id !== selfId &&
      other.status === 'published' &&
      other.startsOn &&
      other.endsOn &&
      other.startsOn <= endsOn &&
      other.endsOn >= startsOn,
  )
}

type Dated = Pick<FourneeDraft, 'number' | 'startsOn'>

/** Celle que l'accueil montre les jours communs : la même règle que l'API. */
export function shownFirst<T extends Dated, U extends Dated>(a: T, b: U): T | U {
  const [startA, startB] = [a.startsOn ?? '', b.startsOn ?? '']
  if (startA !== startB) return startA > startB ? a : b
  return a.number > b.number ? a : b
}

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
