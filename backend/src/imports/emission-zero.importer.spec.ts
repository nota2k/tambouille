import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockedFunction,
} from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EmissionZeroImporter,
  isSiteUrl,
  parseSitePage,
} from './emission-zero.importer';
import type { MixImport, SourceItem } from './source-importer';

vi.mock('../common/safe-fetch', () => ({ safeFetch: vi.fn() }));
import { safeFetch } from '../common/safe-fetch';

const safeFetchMock = safeFetch as MockedFunction<typeof safeFetch>;

// Figée depuis https://emissionzero.be/, tracklists raccourcies : une émission
// par forme que prend la page.
const page = readFileSync(
  join(__dirname, '__fixtures__', 'emission-zero.html'),
  'utf8',
);

describe('isSiteUrl', () => {
  it.each([
    'https://emissionzero.be/',
    'https://www.emissionzero.be/index.html#emission98',
  ])('reconnaît %s', (url) => expect(isSiteUrl(new URL(url))).toBe(true));

  it.each([
    'https://emissionzero.be/emissions/emissionzero98_05-12-2016.mp3',
    'https://example.com/#emission98',
  ])('laisse %s aux autres', (url) =>
    expect(isSiteUrl(new URL(url))).toBe(false),
  );
});

describe('parseSitePage', () => {
  const episodes = parseSitePage(page);
  const numero = (n: number) => episodes.find(({ number }) => number === n)!;

  it('écarte le bloc spécial, qui n’a pas de fichier', () => {
    expect(episodes.map(({ number }) => number)).toEqual([123, 111, 69, 7]);
  });

  it('sépare les morceaux, balises br fermantes comprises', () => {
    expect(numero(123).tracklist).toEqual([
      { artist: 'ALAIN BURO', title: 'La Chine', timecodeSec: 0 },
      {
        artist: 'BARBARA, THE GRAY WITCH',
        title: 'Domé',
        timecodeSec: 0,
      },
    ]);
    expect(numero(123).description).toBe('');
  });

  it('range une mention dans la description, même avec un tiret', () => {
    expect(numero(111).description).toBe('(SPECIALE REVES - AVEC GOGOLPLEX)');
    expect(numero(111).tracklist).toEqual([
      { artist: 'SUZANNE KRAFT', title: 'Renee Sleeping', timecodeSec: 0 },
      { artist: '', title: '+ MORT GARSON, IASOS...', timecodeSec: 0 },
    ]);
  });

  it('prend la date du fichier, et son adresse en https', () => {
    expect(numero(69)).toMatchObject({
      publishedAt: '2015-02-16',
      audioUrl:
        'https://emissionzero.be/emissions/emissionzero69_16-02-2015.mp3',
    });
  });
});

describe('EmissionZeroImporter', () => {
  const importer = new EmissionZeroImporter();

  beforeEach(() => {
    safeFetchMock.mockResolvedValue({
      body: Buffer.from(page),
    } as Awaited<ReturnType<typeof safeFetch>>);
  });

  it('liste les émissions depuis la page', async () => {
    const items = (await importer.resolve(
      new URL('https://emissionzero.be/'),
    )) as SourceItem[];
    expect(items).toHaveLength(4);
    expect(items[3]).toEqual({
      ref: 'emission-zero:7',
      title: 'Emission Zéro n°7',
      publishedAt: '2011-05-09',
      pageUrl: 'https://emissionzero.be/#emission07',
      collectionLabel: 'Emission Zéro',
    });
  });

  it.each(['#emission07', '#emission7'])(
    'lit une émission par %s',
    async (h) => {
      const mix = (await importer.resolve(
        new URL(`https://www.emissionzero.be/${h}`),
      )) as MixImport;
      expect(mix).toMatchObject({
        title: 'Emission Zéro n°7',
        artist: 'Emission Zéro',
        sourceType: 'remote',
        sourcePageUrl: 'https://emissionzero.be/#emission07',
      });
    },
  );

  it('refuse une émission absente et une référence illisible', async () => {
    await expect(importer.importItem('999')).rejects.toThrow("n'est pas sur");
    await expect(importer.importItem('RLR')).rejects.toThrow('invalide');
  });

  it('le dit quand la page ne porte plus rien de lisible', async () => {
    safeFetchMock.mockResolvedValue({
      body: Buffer.from('<html></html>'),
    } as Awaited<ReturnType<typeof safeFetch>>);
    await expect(
      importer.resolve(new URL('https://emissionzero.be/')),
    ).rejects.toThrow('Aucune émission lisible');
  });
});
