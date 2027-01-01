import { parisDay } from '../common/paris-day';

/**
 * Les `count` derniers mois à Paris, mois en cours compris, en `AAAA-MM`, du
 * plus ancien au plus récent.
 */
export function parisMonths(now: Date, count: number): string[] {
  const today = parisDay(now);
  return Array.from({ length: count }, (_, index) => {
    // Le premier du mois : reculer d'un mois depuis un 31 en sauterait un.
    const first = Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth() - (count - 1 - index),
      1,
    );
    return new Date(first).toISOString().slice(0, 7);
  });
}
