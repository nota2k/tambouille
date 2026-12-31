import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `upload.utils` construit son client R2 au chargement du module et exige les
 * variables R2_* ; aucun test unitaire ne doit en dépendre, et ces tests
 * n'écrivent rien pour de vrai (`importFromUrl` est simulée à chaque fois).
 */
vi.mock('../common/upload.utils', () => ({
  putBufferToR2: vi.fn(),
  ecrireLesVariantes: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../common/cover-source', () => ({ fetchCover: vi.fn() }));
vi.mock('../common/image', () => ({ toWebp: vi.fn() }));

import { fetchCover } from '../common/cover-source';
import { toWebp } from '../common/image';
import { ecrireLesVariantes, putBufferToR2 } from '../common/upload.utils';
import { CoverImportService } from './cover-import.service';

describe('resolveCoverUrl', () => {
  it('préfère toujours le fichier envoyé à la pochette distante', async () => {
    const service = new CoverImportService();
    const importFromUrl = vi.spyOn(service, 'importFromUrl');

    await expect(
      service.resolveCoverUrl('covers/envoyee.webp', 'https://x.test/c.jpg'),
    ).resolves.toBe('covers/envoyee.webp');
    expect(importFromUrl).not.toHaveBeenCalled();
  });

  it('rend undefined plutôt que null quand rien ne peut être récupéré', async () => {
    const service = new CoverImportService();
    vi.spyOn(service, 'importFromUrl').mockResolvedValue(null);

    await expect(
      service.resolveCoverUrl(undefined, 'https://x.test/c.jpg'),
    ).resolves.toBeUndefined();
  });

  it('rend undefined quand il n’y a ni fichier ni source', async () => {
    await expect(
      new CoverImportService().resolveCoverUrl(undefined, undefined),
    ).resolves.toBeUndefined();
  });
});

describe('importFromUrl', () => {
  const ORIGINALE = Buffer.from('originale');
  const CONVERTIE = Buffer.from('convertie');

  beforeEach(() => {
    vi.mocked(fetchCover).mockResolvedValue({ buffer: ORIGINALE } as never);
    vi.mocked(toWebp).mockResolvedValue({
      buffer: CONVERTIE,
      contentType: 'image/webp',
      extension: '.webp',
    });
    vi.mocked(putBufferToR2).mockResolvedValue('covers/neuve.webp');
  });

  it('stocke l’image convertie, et tire les variantes de l’originale', async () => {
    await expect(
      new CoverImportService().importFromUrl('https://x.test/c.jpg'),
    ).resolves.toBe('covers/neuve.webp');

    expect(putBufferToR2).toHaveBeenCalledWith(
      'covers',
      CONVERTIE,
      'image/webp',
      '.webp',
    );
    expect(ecrireLesVariantes).toHaveBeenCalledWith(
      'covers/neuve.webp',
      ORIGINALE,
    );
  });

  it('rend null plutôt que de faire échouer la création du mix', async () => {
    vi.mocked(fetchCover).mockRejectedValue(new Error('404'));
    await expect(
      new CoverImportService().importFromUrl('https://x.test/c.jpg'),
    ).resolves.toBeNull();
  });
});
