import { describe, expect, it, vi } from 'vitest';

vi.mock('../common/cover-source', () => ({ fetchCover: vi.fn() }));

import { fetchCover } from '../common/cover-source';
import { MemoryFileStore, storedFilesOn } from '../../test/memory-file-store';
import { CoverImportService } from './cover-import.service';

describe('resolveCoverUrl', () => {
  it('préfère toujours le fichier envoyé à la pochette distante', async () => {
    const service = new CoverImportService(storedFilesOn({}));
    const importFromUrl = vi.spyOn(service, 'importFromUrl');

    await expect(
      service.resolveCoverUrl('covers/envoyee.webp', 'https://x.test/c.jpg'),
    ).resolves.toBe('covers/envoyee.webp');
    expect(importFromUrl).not.toHaveBeenCalled();
  });

  it('rend undefined plutôt que null quand rien ne peut être récupéré', async () => {
    const service = new CoverImportService(storedFilesOn({}));
    vi.spyOn(service, 'importFromUrl').mockResolvedValue(null);

    await expect(
      service.resolveCoverUrl(undefined, 'https://x.test/c.jpg'),
    ).resolves.toBeUndefined();
  });

  it('rend undefined quand il n’y a ni fichier ni source', async () => {
    await expect(
      new CoverImportService(storedFilesOn({})).resolveCoverUrl(
        undefined,
        undefined,
      ),
    ).resolves.toBeUndefined();
  });
});

describe('importFromUrl', () => {
  it('range la pochette de la source', async () => {
    vi.mocked(fetchCover).mockResolvedValue({
      buffer: Buffer.from('originale'),
    } as never);
    const store = new MemoryFileStore();
    const cle = await new CoverImportService(
      storedFilesOn({}, store),
    ).importFromUrl('https://x.test/c.jpg');
    expect(cle).toMatch(/^covers\//);
    expect(store.keys()).toContain(cle);
  });

  it('rend null plutôt que de faire échouer la création du mix', async () => {
    vi.mocked(fetchCover).mockRejectedValue(new Error('404'));
    await expect(
      new CoverImportService(storedFilesOn({})).importFromUrl(
        'https://x.test/c.jpg',
      ),
    ).resolves.toBeNull();
  });
});
