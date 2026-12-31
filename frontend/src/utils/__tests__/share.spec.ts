import { describe, expect, it, vi } from 'vitest'
import { aMix, aPlaylist, useHarness } from '@/__tests__/harness'
import { mixcloudIframeSrc } from '../mixcloud'
import { copyLink, mixEmbedUrl, mixShareUrl, playlistEmbedUrl, playlistShareUrl } from '../share'
import { buildTracklist } from '../tracklist'

useHarness()

describe('les liens de partage', () => {
  it('sont absolus, lecteur intégré compris', () => {
    const { origin } = window.location
    expect(mixShareUrl(aMix())).toBe(`${origin}/mixes/nelly/fond-de-casserole`)
    expect(mixEmbedUrl(aMix())).toBe(`${origin}/embed/mixes/nelly/fond-de-casserole`)
    expect(playlistShareUrl(aPlaylist())).toBe(`${origin}/playlists/nelly/dimanche`)
    // Sans adresse lisible encore, l'identifiant.
    expect(playlistShareUrl(aPlaylist({ slug: null }))).toBe(`${origin}/playlists/p1`)
    expect(playlistEmbedUrl('p1')).toBe(`${origin}/embed/playlists/p1`)
  })

  it('se copient sans presse-papiers moderne, et l’échec se sait', async () => {
    vi.stubGlobal('navigator', {})
    let copied = ''
    document.execCommand = vi.fn(() => {
      copied = document.querySelector('textarea')!.value
      return true
    })
    await copyLink('https://x.test')
    expect(copied).toBe('https://x.test')
    expect(document.querySelector('textarea')).toBeNull()

    document.execCommand = vi.fn(() => false)
    await expect(copyLink('https://x.test')).rejects.toThrow('copy rejected')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('l’iframe Mixcloud porte la clé du mix', () => {
    expect(new URL(mixcloudIframeSrc('/dj/set/')).searchParams.get('feed')).toBe('/dj/set/')
  })
})

describe('buildTracklist', () => {
  it('saute les lignes vides, et place à zéro un morceau sans minutage', () => {
    const rows = [
      { timecode: '', artist: '', title: ' ' },
      { timecode: '', artist: ' A ', title: 'Un' },
      { timecode: '1:30', artist: '', title: 'Deux' },
    ]
    expect(buildTracklist(rows)).toEqual({
      ok: true,
      entries: [
        { artist: 'A', title: 'Un', timecodeSec: 0 },
        { artist: '', title: 'Deux', timecodeSec: 90 },
      ],
    })
  })

  it('nomme le minutage illisible', () => {
    expect(buildTracklist([{ timecode: '1:xx', artist: 'A', title: '' }])).toMatchObject({
      ok: false,
      error: expect.stringContaining('1:xx'),
    })
  })
})
