/** Ce que le tirage a besoin de savoir d'un mix. */
export interface Candidate {
  id: string;
  userId: string;
  /** La playlist par date de son auteur qui le contient : son émission. */
  showId: string | null;
  /** Son dernier passage au menu, le plus grand étant le plus récent. Null : jamais servi. */
  lastServed: number | null;
}

/** Un nombre de [0, 1[, comme `Math.random`. Passé en paramètre pour les tests. */
export type Random = () => number;

function shuffle<T>(items: T[], random: Random): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function groupBy<T>(items: T[], key: (item: T) => string | null): T[][] {
  const groups = new Map<string | null, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return [...groups.values()];
}

/** Les jamais servis d'abord, au hasard, puis du plus anciennement servi au plus récent. */
function byTurn(mixes: Candidate[], random: Random): Candidate[] {
  return shuffle(mixes, random).sort(
    (a, b) => (a.lastServed ?? -1) - (b.lastServed ?? -1),
  );
}

/**
 * Tire `size` mix, ou tous s'il y en a moins.
 *
 * Chacun parle à son tour : les contributeurs entre eux, puis les émissions
 * d'un même contributeur, ses mix isolés comptant pour une. Importer deux cents
 * mix ne donne donc pas une place de plus. Les écoutes, la date et la pochette
 * n'entrent pas ici, et c'est voulu.
 */
export function drawMixes(
  candidates: Candidate[],
  size: number,
  random: Random = Math.random,
): string[] {
  const contributors = shuffle(
    groupBy(candidates, (mix) => mix.userId).map((mixes) =>
      shuffle(
        groupBy(mixes, (mix) => mix.showId).map((show) => byTurn(show, random)),
        random,
      ),
    ),
    random,
  );

  const drawn: string[] = [];
  while (drawn.length < size && contributors.length > 0) {
    const shows = contributors.shift()!;
    const show = shows.shift()!;
    drawn.push(show.shift()!.id);
    // Servi, on repasse au bout de la file, tant qu'il reste de quoi servir.
    if (show.length > 0) shows.push(show);
    if (shows.length > 0) contributors.push(shows);
  }
  return drawn;
}
