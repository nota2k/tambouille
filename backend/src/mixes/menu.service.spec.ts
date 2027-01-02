import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../common/upload.utils', () => ({ deleteFromR2: vi.fn() }));

import type { PrismaService } from '../prisma/prisma.service';
import { parisDay } from '../common/paris-day';
import { MenuService } from './menu.service';

describe('parisDay', () => {
  it.each([
    ['2026-12-31T22:59:59Z', '2026-12-31'],
    ['2026-12-31T23:00:00Z', '2027-01-01'],
    // L'été, Paris a deux heures d'avance.
    ['2026-07-14T21:59:59Z', '2026-07-14'],
    ['2026-07-14T22:00:00Z', '2026-07-15'],
  ])('à %s, il est le %s', (now, day) => {
    expect(parisDay(new Date(now)).toISOString()).toBe(`${day}T00:00:00.000Z`);
  });
});

/** Le reste se prouve sur une vraie base, dans `test/menu.e2e-spec.ts`. */
describe('MenuService', () => {
  const row = { mix: { id: 'm1', _count: { favorites: 2, comments: 0 } } };
  const prisma = {
    menuItem: { findMany: vi.fn(), createMany: vi.fn() },
    mix: { findMany: vi.fn(), findUnique: vi.fn() },
    playHistory: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
  };
  const service = new MenuService(prisma as unknown as PrismaService);
  const candidate = { id: 'm1', userId: 'u', showId: null, playsCount: 4 };

  beforeEach(() => {
    prisma.menuItem.findMany.mockReset().mockResolvedValue([row]);
    prisma.menuItem.createMany.mockReset().mockResolvedValue({});
    prisma.mix.findMany.mockReset();
    prisma.mix.findUnique.mockReset().mockResolvedValue(row.mix);
    prisma.$queryRaw.mockReset().mockResolvedValue([candidate]);
  });

  it('relit le menu déjà tiré, sans rien écrire', async () => {
    const { items } = await service.findToday();
    expect(items).toMatchObject([{ id: 'm1', favoritesCount: 2 }]);
    expect(prisma.menuItem.createMany).not.toHaveBeenCalled();
  });

  it('retient les écoutes au moment du tirage', async () => {
    prisma.menuItem.findMany.mockResolvedValueOnce([]);
    await service.findToday(undefined, new Date('2026-12-31T23:30:00Z'));
    expect(prisma.menuItem.createMany).toHaveBeenCalledWith({
      data: [
        {
          day: new Date('2027-01-01T00:00:00Z'),
          position: 0,
          mixId: 'm1',
          playsBefore: 4,
        },
      ],
    });
  });

  it('se range au menu d’un autre visiteur, mais pas à une panne', async () => {
    prisma.menuItem.findMany.mockResolvedValueOnce([]);
    prisma.menuItem.createMany.mockRejectedValueOnce({ code: 'P2002' });
    expect((await service.findToday()).items).toHaveLength(1);

    prisma.menuItem.findMany.mockResolvedValueOnce([]);
    prisma.menuItem.createMany.mockRejectedValueOnce(new Error('base'));
    await expect(service.findToday()).rejects.toThrow('base');
  });

  it('sert un mix au hasard sans rien enregistrer, ou rien d’un site vide', async () => {
    expect((await service.findRandom()).mix).toMatchObject({ id: 'm1' });
    prisma.$queryRaw.mockResolvedValue([]);
    expect(await service.findRandom()).toEqual({ mix: null });
    expect(prisma.menuItem.createMany).not.toHaveBeenCalled();
  });

  it('écarte du hasard les mix écoutés, sauf s’il ne reste qu’eux', async () => {
    prisma.$queryRaw.mockResolvedValue([candidate, { ...candidate, id: 'm2' }]);
    const drawn = () =>
      (prisma.mix.findUnique.mock.lastCall as [{ where: { id: string } }])[0]
        .where.id;
    prisma.playHistory.findMany.mockResolvedValue([{ mixId: 'm1' }]);
    await service.findRandom('u1');
    expect(drawn()).toBe('m2');

    prisma.playHistory.findMany.mockResolvedValue([
      { mixId: 'm1' },
      { mixId: 'm2' },
    ]);
    expect((await service.findRandom('u1')).mix).not.toBeNull();
  });

  it('tait un dépôt supprimé entre les deux requêtes', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { mixId: 'parti', count: 1 },
      { mixId: 'm1', count: 34 },
    ]);
    prisma.mix.findMany.mockResolvedValue([row.mix]);
    expect((await service.listArrivals()).items).toMatchObject([
      { count: 34, mix: { id: 'm1' } },
    ]);
  });
});
