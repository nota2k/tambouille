/** Le jour qu'il est à Paris, à minuit en temps universel comme le rend une colonne `date`. */
export function parisDay(now: Date): Date {
  // `sv-SE` écrit les dates en AAAA-MM-JJ.
  const day = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Paris',
  }).format(now);
  return new Date(`${day}T00:00:00.000Z`);
}
