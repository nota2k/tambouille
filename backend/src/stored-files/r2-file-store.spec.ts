import { describe, expect, it, vi } from 'vitest';

const r2 = vi.hoisted(() => ({
  putImageToR2: vi.fn(),
  deleteFromR2: vi.fn(),
  listerObjetsR2: vi.fn(),
}));
vi.mock('../common/upload.utils', () => r2);

import { R2FileStore } from './r2-file-store';

describe('R2FileStore', () => {
  it('range et efface sur R2', async () => {
    r2.putImageToR2.mockResolvedValue('covers/a.webp');
    const store = new R2FileStore();
    await expect(store.putImage('covers', Buffer.from('x'))).resolves.toBe(
      'covers/a.webp',
    );
    await store.delete(['covers/a.webp']);
    expect(r2.deleteFromR2).toHaveBeenCalledWith(['covers/a.webp']);
  });

  it('ne liste que les répertoires du serveur', async () => {
    r2.listerObjetsR2.mockImplementation(async function* (directory: string) {
      yield await Promise.resolve({ key: `${directory}/a` });
    });
    const keys: string[] = [];
    for await (const { key } of new R2FileStore().list()) keys.push(key);
    expect(keys).toEqual(['audio/a', 'covers/a', 'avatars/a', 'banners/a']);
  });
});
