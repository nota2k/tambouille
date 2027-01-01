import { describe, expect, it } from 'vitest';
import { parisMonths } from './paris-months';

describe('Les mois à l’heure de Paris', () => {
  it('prend le mois qu’il est à Paris, pas en temps universel', () => {
    expect(parisMonths(new Date('2027-01-31T23:30:00Z'), 2)).toEqual([
      '2027-01',
      '2027-02',
    ]);
  });

  it('remonte d’une année à l’autre, du plus ancien au mois en cours', () => {
    const months = parisMonths(new Date('2027-01-01T12:00:00Z'), 12);

    expect(months).toHaveLength(12);
    expect(months[0]).toBe('2026-02');
    expect(months[11]).toBe('2027-01');
  });
});
