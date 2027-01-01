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

/** « 4 », « 4 et 7 », « 2, 4 et 7 » ; vide sans numéro. */
export function listed(numbers: number[]): string {
  const last = numbers.at(-1)
  if (last === undefined) return ''
  return numbers.length > 1 ? `${numbers.slice(0, -1).join(', ')} et ${last}` : `${last}`
}

/** « la fournée n° 4 », « les fournées n° 4 et 7 » ; vide sans numéro. */
export function namedFournees(numbers: number[]): string {
  if (!numbers.length) return ''
  return `${numbers.length > 1 ? 'les fournées' : 'la fournée'} n° ${listed(numbers)}`
}
