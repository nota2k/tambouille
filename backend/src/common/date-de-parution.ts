/** Avant, ce n'est plus une date de parution mais un champ mal rempli. */
const ANNEE_MINIMALE = 1900;

/**
 * La date de parution qu'une source annonce, ou `undefined` quand elle ne vaut
 * rien : absente, illisible, future. L'appelant prend alors la date de dépôt.
 *
 * Une date future épinglerait l'épisode en tête de sa playlist jusqu'à ce jour-là.
 */
export function dateDeParution(brute?: string | null): Date | undefined {
  if (!brute) return undefined;
  const date = new Date(brute);
  if (Number.isNaN(date.getTime())) return undefined;
  if (date.getUTCFullYear() < ANNEE_MINIMALE) return undefined;
  return date.getTime() > Date.now() ? undefined : date;
}
