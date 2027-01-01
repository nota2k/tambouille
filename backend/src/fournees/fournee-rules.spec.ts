import { describe, expect, it } from 'vitest';
import {
  type FourneeContent,
  MIXES_BY_LAYOUT,
  publicationIssues,
} from './fournee-rules';

const complete: FourneeContent = {
  number: 21,
  layout: 'large',
  title: 'Sous la neige',
  period: 'Tout janvier',
  color: '#2D5FA8',
  inverted: false,
  curator: 'nelly',
  intro: 'Quatre mix pour janvier.',
  startsOn: '2027-01-04',
  endsOn: '2027-01-31',
  mixIds: ['a', 'b', 'c', 'd'],
};

describe('publicationIssues', () => {
  it('ne dit rien d’une fournée complète', () => {
    expect(publicationIssues(complete)).toEqual([]);
    expect(
      publicationIssues({
        ...complete,
        layout: 'tall',
        mixIds: ['a', 'b', 'c', 'd', 'e'],
      }),
    ).toEqual([]);
    expect(MIXES_BY_LAYOUT).toEqual({ large: 4, tall: 5 });
  });

  it('accepte une fournée d’un seul jour', () => {
    expect(
      publicationIssues({ ...complete, endsOn: complete.startsOn }),
    ).toEqual([]);
  });

  it.each<[string, Partial<FourneeContent>, string]>([
    [
      'trois mix en large',
      { mixIds: ['a', 'b', 'c'] },
      'mixIds : il faut quatre mix pour ce gabarit',
    ],
    [
      'quatre mix en tall',
      { layout: 'tall' },
      'mixIds : il faut cinq mix pour ce gabarit',
    ],
    ['un titre d’espaces', { title: '  ' }, 'title : à remplir'],
    ['une période d’espaces', { period: ' ' }, 'period : à remplir'],
    ['un nom d’espaces', { curator: '\n' }, 'curator : à remplir'],
    ['un texte d’espaces', { intro: '\t' }, 'intro : à remplir'],
    ['pas de début', { startsOn: null }, 'startsOn : à remplir'],
    ['pas de fin', { endsOn: null }, 'endsOn : à remplir'],
    [
      'une fin avant le début',
      { endsOn: '2027-01-03' },
      'endsOn : la fin tombe avant le début',
    ],
  ])('signale %s', (_defaut, changes, line) => {
    expect(publicationIssues({ ...complete, ...changes })).toEqual([line]);
  });
});
