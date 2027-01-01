/** « 4 déc. 2026 », à l'heure de Paris. */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  })
}

/** « 1 mix », « 12 mixs » : le nombre au format français, et son nom accordé. */
export function counted(n: number, noun: string): string {
  return `${n.toLocaleString('fr-FR')} ${noun}${n > 1 ? 's' : ''}`
}
