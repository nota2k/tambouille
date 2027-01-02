/** Passé ce délai, un mix écouté redevient non écouté. */
const LISTENED_FOR_MS = 24 * 60 * 60 * 1000;
/** Le seuil d'un mix dont la durée manque. */
const UNKNOWN_DURATION_THRESHOLD_SEC = 10 * 60;

/** Un mix est écouté si `listenedAt` est après cette date. Aucune tâche planifiée n'efface rien. */
export function listenedSince(): Date {
  return new Date(Date.now() - LISTENED_FOR_MS);
}

/** Les lignes d'historique qui rendent un mix écouté pour ce compte. */
export function listenedBy(userId: string) {
  return { userId, listenedAt: { gt: listenedSince() } };
}

/** Le temps joué, en secondes entières, à partir duquel plus de la moitié du mix a été entendue. */
export function listenedThreshold(durationSec: number | null): number {
  return durationSec
    ? Math.floor(durationSec / 2) + 1
    : UNKNOWN_DURATION_THRESHOLD_SEC;
}
