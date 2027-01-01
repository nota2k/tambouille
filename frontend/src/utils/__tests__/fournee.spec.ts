import { describe, expect, it } from 'vitest'
import { formatDay, parisToday, statusLabel } from '../fournee'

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
