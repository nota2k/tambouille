import { describe, expect, it } from 'vitest'
import { buildTracklist, toRows } from '../tracklist'

const track = (title: string, timecodeSec: number) => ({ artist: 'A', title, timecodeSec })

describe('toRows', () => {
  it('écrit les minutages, zéro compris', () => {
    expect(toRows([track('Un', 0), track('Deux', 65)]).map((row) => row.timecode)).toEqual([
      '0:00',
      '1:05',
    ])
  })

  it('laisse vides les minutages absents, et les rend tels quels', () => {
    const tracklist = [track('Un', 0), track('Deux', 0)]
    const rows = toRows(tracklist)
    expect(rows.map((row) => row.timecode)).toEqual(['', ''])
    expect(buildTracklist(rows)).toEqual({ ok: true, entries: tracklist })
  })

  it('propose une ligne vide sans tracklist', () => {
    expect(toRows([])).toEqual([{ timecode: '', artist: '', title: '' }])
  })
})
