import { describe, expect, it } from 'vitest';
import type { MixImport } from '../imports/source-importer';
import { CreateMixDto } from './dto/create-mix.dto';
import { assertPlayable, fromForm, fromImport } from './mix-entry';

const IMPORT: MixImport = {
  title: 'Un titre',
  description: 'Une description',
  tags: ['House', 'live'],
  artist: 'Richard Foe',
  durationSec: 3600,
  tracklist: [{ artist: 'A', title: 'B', timecodeSec: 12 }],
  sourceType: 'remote',
  sourceRef: 'https://radio.test/a.mp3',
  sourceLabel: 'Radio',
  sourcePageUrl: 'https://radio.test/rss',
};

describe('l’entrée des mix', () => {
  it('donne le même mix par le formulaire et par l’import', () => {
    const dto = CreateMixDto.schema.parse({
      title: IMPORT.title,
      description: IMPORT.description,
      tags: IMPORT.tags.join(','),
      artist: IMPORT.artist,
      durationSec: String(IMPORT.durationSec),
      tracklist: JSON.stringify(IMPORT.tracklist),
      sourceType: IMPORT.sourceType,
      sourceRef: IMPORT.sourceRef,
      sourcePageUrl: IMPORT.sourcePageUrl,
    });
    expect(fromForm(dto, {})).toEqual(fromImport(IMPORT));
  });

  // Chaque excès : le formulaire le refuse, l'import le ramène dans les bornes.
  it.each([
    ['title', 'a'.repeat(200), 'a'.repeat(120)],
    ['title', '', 'Sans titre'],
    ['description', 'a'.repeat(3000), 'a'.repeat(2000)],
    ['artist', 'a'.repeat(200), 'a'.repeat(120)],
    ['durationSec', 0, null],
    ['durationSec', 25 * 3600, null],
    ['sourcePageUrl', 'javascript:alert(1)', null],
    ['sourcePageUrl', `https://x.test/${'a'.repeat(2048)}`, null],
  ])('%s hors bornes', (champ, valeur, attendu) => {
    const saisie = { title: 'T', [champ]: valeur };
    expect(CreateMixDto.schema.safeParse(saisie).success).toBe(false);
    expect(fromImport({ ...IMPORT, [champ]: valeur })).toHaveProperty(
      champ,
      attendu,
    );
  });

  it('coupe les tags entre deux tags, jamais au milieu', () => {
    const tags = Array.from({ length: 10 }, (_, i) => `${i}`.repeat(60));
    expect(fromImport({ ...IMPORT, tags }).tags).toEqual(tags.slice(0, 4));
  });

  it.each([
    ['http://radio.test/a.mp3', 'remote'],
    ['https://192.0.2.1/a.mp3', 'remote'],
    [`https://radio.test/${'a'.repeat(2048)}`, 'remote'],
    ['javascript:alert(1)', 'soundcloud'],
    ['pas une clé', 'mixcloud'],
  ] as const)('refuse %s, d’où que le mix vienne', (sourceRef, sourceType) => {
    const saisie = { title: 'T', sourceType, sourceRef };
    expect(CreateMixDto.schema.safeParse(saisie).success).toBe(false);
    expect(() =>
      assertPlayable(fromImport({ ...IMPORT, sourceType, sourceRef })),
    ).toThrow('ne sait pas lire');
  });

  it('accepte un fichier déposé, sans source', () => {
    const entry = fromImport(
      { title: 'A', tags: [], tracklist: [] },
      'audio/a.mp3',
    );
    expect(entry).toMatchObject({ audioUrl: 'audio/a.mp3', sourceRef: null });
    expect(() => assertPlayable(entry)).not.toThrow();
  });
});
