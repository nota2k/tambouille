import { describe, expect, it } from 'vitest';
import { type Candidate, drawMixes } from './draw';

/** Un hasard qui se rejoue : le même départ donne la même suite. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function shelf(
  userId: string,
  showId: string | null,
  size: number,
): Candidate[] {
  return Array.from({ length: size }, (_, n) => ({
    id: `${userId}/${showId ?? '-'}/${n}`,
    userId,
    showId,
    lastServed: null,
  }));
}

/** Combien de mix tirés portent ce préfixe. */
const share = (drawn: string[], prefix: string) =>
  drawn.filter((id) => id.startsWith(prefix)).length;

const SEEDS = Array.from({ length: 30 }, (_, n) => n + 1);

/** Le catalogue relevé en ligne le 31 décembre 2026. */
const catalogue = () => [
  ...shelf('tristan', 'secret', 191),
  ...shelf('tristan', 'trafic', 34),
  ...shelf('tristan', null, 12),
  ...shelf('nelly', null, 33),
];

describe('drawMixes', () => {
  it.each(SEEDS)('partage entre contributeurs, puis émissions (%i)', (seed) => {
    const drawn = drawMixes(catalogue(), 6, seeded(seed));
    expect(new Set(drawn).size).toBe(6);
    expect(share(drawn, 'nelly/')).toBe(3);
    expect(share(drawn, 'tristan/secret/')).toBe(1);
    expect(share(drawn, 'tristan/trafic/')).toBe(1);
    expect(share(drawn, 'tristan/-/')).toBe(1);
  });

  it('rend aux autres la place d’un contributeur à court', () => {
    const drawn = drawMixes(
      [...shelf('a', null, 1), ...shelf('b', null, 50)],
      6,
    );
    expect([share(drawn, 'a/'), share(drawn, 'b/')]).toEqual([1, 5]);
  });

  it('sert tout ce qu’il y a, quand il y a moins que demandé', () => {
    expect(drawMixes(shelf('a', null, 2), 6)).toHaveLength(2);
    expect(drawMixes([], 6)).toEqual([]);
  });

  it('donne à chacun la même chance quand ils sont plus nombreux que les places', () => {
    const many = 'abcdefghijkl'
      .split('')
      .flatMap((id, n) => shelf(id, null, 1 + n * 10));
    const random = seeded(7);
    const served = new Map<string, number>();
    for (let n = 0; n < 2000; n++)
      for (const id of drawMixes(many, 6, random))
        served.set(id[0], (served.get(id[0]) ?? 0) + 1);
    // Six places pour douze : mille chacun, à peu près.
    for (const count of served.values()) {
      expect(count).toBeGreaterThan(880);
      expect(count).toBeLessThan(1120);
    }
  });

  it('préfère les jamais servis, puis le plus anciennement servi', () => {
    const mixes = shelf('a', null, 3);
    mixes[0].lastServed = 200;
    mixes[1].lastServed = 100;
    expect(drawMixes(mixes, 3)).toEqual([
      mixes[2].id,
      mixes[1].id,
      mixes[0].id,
    ]);
  });

  it('tient ses parts sur soixante jours, sans retour prématuré', () => {
    const mixes = catalogue();
    const byId = new Map(mixes.map((mix) => [mix.id, mix]));
    const random = seeded(42);
    const passages = new Map<string, number[]>();
    let first = 0;
    for (let day = 1; day <= 60; day++) {
      const drawn = drawMixes(mixes, 6, random);
      expect(share(drawn, 'nelly/')).toBe(3);
      first += share(drawn.slice(0, 1), 'nelly/');
      drawn.forEach((id, position) => {
        byId.get(id)!.lastServed = day * 100 + position;
        passages.set(id, [...(passages.get(id) ?? []), day]);
      });
    }
    // 33 mix à trois par jour : chacun revient tous les onze jours, pas avant.
    for (const [id, days] of passages) {
      if (!id.startsWith('nelly/')) continue;
      days.slice(1).forEach((day, n) => expect(day - days[n]).toBe(11));
    }
    expect(share([...passages.keys()], 'tristan/secret/')).toBe(60);
    // La une change de mains.
    expect(first).toBeGreaterThan(18);
    expect(first).toBeLessThan(42);
  });
});
