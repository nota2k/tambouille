const prisma = {
  playlist: { findMany: jest.fn(), update: jest.fn() },
  $queryRaw: jest.fn(),
  $disconnect: jest.fn(),
};
jest.mock('../prisma/prisma.service', () => ({
  PrismaService: jest.fn(() => prisma),
}));

import { lancerScript } from '../../test/script-harness';
import { main as remplir } from './backfill-playlist-slugs';
import { main as comparer } from './compare-channels';

beforeEach(() => jest.clearAllMocks());

describe('backfill-playlist-slugs', () => {
  beforeEach(() => {
    prisma.playlist.findMany.mockResolvedValue([
      { id: 'p1', title: 'Nuits blanches', slug: null, userId: 'u1' },
      // L'ancienne chaîne : son adresse est déjà partagée.
      {
        id: 'c1',
        title: 'Nuits blanches',
        slug: 'nuits-blanches',
        userId: 'u1',
      },
      { id: 'p2', title: 'Nuits blanches', slug: null, userId: 'u2' },
    ]);
  });

  it('à blanc, annonce sans écrire', async () => {
    const { sortie } = await lancerScript(remplir, []);
    expect(sortie).toContain('nuits-blanches-2');
    expect(sortie).toContain('2 slugs posés, 1 déjà là');
    expect(prisma.playlist.update).not.toHaveBeenCalled();
  });

  it('laisse à la chaîne son adresse, et n’oppose pas deux comptes', async () => {
    await lancerScript(remplir, ['--apply']);
    expect(prisma.playlist.update.mock.calls).toEqual([
      [{ where: { id: 'p1' }, data: { slug: 'nuits-blanches-2' } }],
      [{ where: { id: 'p2' }, data: { slug: 'nuits-blanches' } }],
    ]);
  });

  it('dit son usage, et sort en 2 sur un argument inconnu', async () => {
    expect((await lancerScript(remplir, ['--help'])).sortie).toContain('Usage');
    expect((await lancerScript(remplir, ['--aply'])).code).toBe(2);
    expect(prisma.playlist.findMany).not.toHaveBeenCalled();
  });
});

describe('compare-channels', () => {
  it('ne sort en succès que sans écart', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([]);
    expect(await lancerScript(comparer, [])).toMatchObject({ code: 0 });
    prisma.$queryRaw.mockResolvedValueOnce([
      { quoi: 'chaîne absente', id: 'c1' },
    ]);
    const { sortie, code } = await lancerScript(comparer, []);
    expect(sortie).toContain('chaîne absente : c1');
    expect(code).toBe(1);
  });
});
