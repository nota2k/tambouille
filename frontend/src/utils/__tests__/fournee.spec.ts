import { describe, expect, it } from 'vitest'
import { aFournee, aMix } from '@/__tests__/harness'
import {
  formatDay,
  isHexColor,
  overlapping,
  parisToday,
  publicationErrors,
  shownFirst,
  statusLabel,
  type FourneeDraft,
} from '../fournee'

describe('parisToday', () => {
  it('rend le jour de Paris, qui devance le jour UTC en soirée', () => {
    expect(parisToday(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
    expect(parisToday(new Date('2027-06-30T21:30:00Z'))).toBe('2027-06-30')
  })
})

describe('formatDay', () => {
  it('écrit un jour en français, en court', () => {
    expect(formatDay('2026-12-12')).toBe('12 déc. 2026')
    expect(formatDay('2027-01-01')).toBe('1 janv. 2027')
  })
})

describe('statusLabel', () => {
  const dates = { startsOn: '2027-01-04', endsOn: '2027-01-31' }

  it.each([
    ['draft', '2027-01-10', 'Brouillon'],
    ['paused', '2027-01-10', 'En veille'],
    ['published', '2027-01-03', 'Publiée · programmée'],
    ['published', '2027-01-04', 'Publiée · en ligne'],
    ['published', '2027-01-31', 'Publiée · en ligne'],
    ['published', '2027-02-01', 'Publiée · terminée'],
  ] as const)('%s, le %s : %s', (status, today, label) => {
    expect(statusLabel({ status, ...dates }, today)).toBe(label)
  })
})

const mixes = (count: number) => Array.from({ length: count }, (_, i) => aMix({ id: `m${i}` }))

describe('publicationErrors', () => {
  const errors = (over: Partial<FourneeDraft>) => publicationErrors(aFournee(over))

  it('ne trouve rien à redire à une fournée complète', () => {
    expect(errors({})).toEqual({})
    expect(errors({ layout: 'large', mixes: mixes(4) })).toEqual({})
    expect(errors({ startsOn: '2027-01-04', endsOn: '2027-01-04' })).toEqual({})
  })

  it.each([
    [{ title: '  ' }, { title: 'à remplir' }],
    [{ period: '' }, { period: 'à remplir' }],
    [{ curator: '\n' }, { curator: 'à remplir' }],
    [{ intro: '' }, { intro: 'à remplir' }],
    [{ startsOn: null }, { startsOn: 'à remplir' }],
    [{ endsOn: null }, { endsOn: 'à remplir' }],
    [
      { startsOn: '', endsOn: '' },
      { startsOn: 'à remplir', endsOn: 'à remplir' },
    ],
    [{ endsOn: '2027-01-03' }, { endsOn: 'la fin tombe avant le début' }],
    [{ layout: 'large', mixes: mixes(3) }, { mixIds: 'il faut quatre mix pour ce gabarit' }],
    [{ layout: 'large', mixes: mixes(5) }, { mixIds: 'il faut quatre mix pour ce gabarit' }],
    [{ layout: 'tall', mixes: mixes(4) }, { mixIds: 'il faut cinq mix pour ce gabarit' }],
    [{ color: '#2D5' }, { color: 'exemple : #2D5FA8' }],
    [{ color: 'rouge' }, { color: 'exemple : #2D5FA8' }],
    [{ number: 0 }, { number: 'un nombre entier, de 1 à 9999' }],
    [{ number: NaN }, { number: 'un nombre entier, de 1 à 9999' }],
    [{ number: 1.5 }, { number: 'un nombre entier, de 1 à 9999' }],
    [{ number: 10000 }, { number: 'un nombre entier, de 1 à 9999' }],
  ] as [Partial<FourneeDraft>, object][])('%o', (over, expected) => {
    expect(errors(over)).toEqual(expected)
  })
})

describe('isHexColor', () => {
  it('ne connaît que six chiffres hexadécimaux', () => {
    expect(isHexColor('#2d5FA8')).toBe(true)
    expect(isHexColor('#2d5FA8f')).toBe(false)
    expect(isHexColor('2d5FA8')).toBe(false)
  })
})

describe('overlapping', () => {
  const other = (over = {}) =>
    aFournee({
      id: 'fo2',
      number: 20,
      status: 'published',
      startsOn: '2027-01-10',
      endsOn: '2027-01-20',
      ...over,
    })
  const draft = (startsOn: string | null, endsOn: string | null) => aFournee({ startsOn, endsOn })

  it('compte les bornes', () => {
    expect(overlapping(draft('2027-01-01', '2027-01-09'), 'fo1', [other()])).toEqual([])
    expect(overlapping(draft('2027-01-01', '2027-01-10'), 'fo1', [other()])).toHaveLength(1)
    expect(overlapping(draft('2027-01-20', '2027-01-31'), 'fo1', [other()])).toHaveLength(1)
    expect(overlapping(draft('2027-01-21', '2027-01-31'), 'fo1', [other()])).toEqual([])
  })

  it('écarte la fournée elle-même et celles qui ne sont pas publiées', () => {
    const all = [other({ id: 'a', status: 'draft' }), other({ id: 'b', status: 'paused' }), other()]
    expect(overlapping(draft('2027-01-10', '2027-01-20'), 'fo2', all)).toEqual([])
    expect(overlapping(draft('2027-01-10', '2027-01-20'), null, all).map(({ id }) => id)).toEqual([
      'fo2',
    ])
  })

  it('ne dit rien sans dates, ou avec des dates à l’envers', () => {
    expect(overlapping(draft(null, '2027-01-20'), null, [other()])).toEqual([])
    expect(overlapping(draft('2027-01-10', null), null, [other()])).toEqual([])
    expect(overlapping(draft('2027-01-15', '2027-01-12'), null, [other()])).toEqual([])
    expect(overlapping(draft('2027-01-10', '2027-01-20'), null, [other({ endsOn: null })])).toEqual(
      [],
    )
  })
})

describe('shownFirst', () => {
  it('préfère le début le plus récent, puis le plus grand numéro', () => {
    const a = { number: 20, startsOn: '2027-01-04' }
    const b = { number: 21, startsOn: '2027-01-02' }
    expect(shownFirst(a, b)).toBe(a)
    expect(shownFirst(b, a)).toBe(a)
    const c = { number: 21, startsOn: '2027-01-04' }
    expect(shownFirst(a, c)).toBe(c)
    expect(shownFirst(c, a)).toBe(c)
  })
})
