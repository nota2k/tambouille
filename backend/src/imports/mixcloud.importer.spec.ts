import { describe, expect, it, vi } from 'vitest';
import { MixcloudService } from '../mixcloud/mixcloud.service';
import { MixcloudImporter } from './mixcloud.importer';
import type { SourceItem } from './source-importer';

function importerWith(relay: Partial<MixcloudService>): MixcloudImporter {
  return new MixcloudImporter(relay as MixcloudService);
}

describe('MixcloudImporter.matches', () => {
  const importer = importerWith({});

  it.each([
    ['https://www.mixcloud.com/Notamusic/', true],
    ['https://mixcloud.com/Notamusic/', true],
    ['https://player-widget.mixcloud.com/x', true],
    // The suffix test is on the hostname, so a lookalike domain is refused.
    ['https://evilmixcloud.com/Notamusic/', false],
    ['https://evil.test/?x=.mixcloud.com', false],
    ['https://archive.org/details/x', false],
  ])('%s → %s', (raw, expected) => {
    expect(importer.matches(new URL(raw))).toBe(expected);
  });
});

describe('MixcloudImporter.resolve', () => {
  it('met l’artiste dans son champ et laisse les tags de la source intacts', async () => {
    const getCloudcast = vi.fn().mockResolvedValue({
      title: 'Antimythes',
      description: 'desc',
      tags: ['synth'],
      artist: { name: 'Nota', username: 'Notamusic' },
      coverSourceUrl: 'https://thumbnailer.mixcloud.com/x.jpg',
      tracklist: [],
      audioLengthSec: 2889,
      createdAt: '2022-05-26T01:41:02Z',
    });
    const importer = importerWith({ getCloudcast });

    const imported = await importer.importItem('/Notamusic/antimythes/');

    expect(imported).toEqual({
      title: 'Antimythes',
      description: 'desc',
      tags: ['synth'],
      artist: 'Nota',
      coverSourceUrl: 'https://thumbnailer.mixcloud.com/x.jpg',
      tracklist: [],
      sourceType: 'mixcloud',
      sourceRef: '/Notamusic/antimythes/',
      sourceLabel: 'Mixcloud',
      sourcePageUrl: 'https://www.mixcloud.com/Notamusic/antimythes/',
      publishedAt: '2022-05-26T01:41:02Z',
      durationSec: 2889,
    });
  });

  it('treats a one-segment path as an account and lists it', async () => {
    const listCloudcasts = vi.fn().mockResolvedValue([
      {
        key: '/Notamusic/antimythes/',
        name: 'Antimythes',
        tags: [],
        audioLengthSec: 3600,
        pictureUrl: 'https://thumbnailer.mixcloud.com/x.jpg',
        createdAt: '2026-01-01T00:00:00Z',
      },
    ]);
    const importer = importerWith({ listCloudcasts });

    const resolved = await importer.resolve(
      new URL('https://www.mixcloud.com/Notamusic/'),
    );

    expect(listCloudcasts).toHaveBeenCalledWith('Notamusic');
    expect(resolved).toEqual([
      {
        ref: 'mixcloud:/Notamusic/antimythes/',
        title: 'Antimythes',
        durationSec: 3600,
        coverUrl: 'https://thumbnailer.mixcloud.com/x.jpg',
        publishedAt: '2026-01-01T00:00:00Z',
        pageUrl: 'https://www.mixcloud.com/Notamusic/antimythes/',
      },
    ]);
  });

  it('donne à chaque item du compte l’adresse de sa page Mixcloud', async () => {
    const listCloudcasts = vi.fn().mockResolvedValue([
      {
        key: '/nota/un-mix/',
        name: 'Un mix',
        audioLengthSec: 3600,
        pictureUrl: 'https://img.test/a.jpg',
        createdAt: '2026-01-01T00:00:00Z',
      },
    ]);
    const importer = importerWith({ listCloudcasts });

    const items = (await importer.resolve(
      new URL('https://www.mixcloud.com/nota/'),
    )) as SourceItem[];

    expect(items[0].pageUrl).toBe('https://www.mixcloud.com/nota/un-mix/');
  });

  it('keeps a percent-encoded slug encoded, as the relay pattern expects', async () => {
    const getCloudcast = vi.fn().mockResolvedValue({
      title: 'x',
      description: '',
      tags: [],
      tracklist: [],
    });
    const importer = importerWith({ getCloudcast });

    await importer.resolve(
      new URL('https://www.mixcloud.com/goupilacneique/mix-for-ou%C3%AFedire/'),
    );

    expect(getCloudcast).toHaveBeenCalledWith(
      '/goupilacneique/mix-for-ou%C3%AFedire/',
    );
  });
});
