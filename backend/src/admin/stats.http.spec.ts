import { afterAll, beforeAll, beforeEach, describe, it, vi } from 'vitest';
import { monterControleurs, type Client } from '../../test/http-harness';
import { PrismaService } from '../prisma/prisma.service';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';

describe('Les statistiques, par la route d’administration', () => {
  let client: Client;
  const table = () => ({
    count: vi.fn(),
    findMany: vi.fn(),
    groupBy: vi.fn(),
    aggregate: vi.fn(),
  });
  const prisma = {
    user: { ...table(), findUnique: vi.fn() },
    mix: table(),
    playlist: table(),
    comment: table(),
    favorite: table(),
    playHistory: table(),
    $queryRaw: vi.fn(),
  };

  beforeAll(async () => {
    client = await monterControleurs(
      [StatsController],
      [StatsService, { provide: PrismaService, useValue: prisma }],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.user.findUnique.mockResolvedValue({ isAdmin: true });
    for (const each of [
      prisma.user,
      prisma.mix,
      prisma.playlist,
      prisma.comment,
      prisma.favorite,
      prisma.playHistory,
    ]) {
      each.count.mockResolvedValue(0);
      each.findMany.mockResolvedValue([]);
      each.groupBy.mockResolvedValue([]);
    }
    prisma.mix.aggregate.mockResolvedValue({ _sum: { playsCount: null } });
    prisma.$queryRaw.mockResolvedValue([]);
  });

  it('répond 401 sans session', async () => {
    await client.anonyme('get', '/admin/stats').expect(401);
  });

  it('répond 403 sans le droit', async () => {
    prisma.user.findUnique.mockResolvedValue({ isAdmin: false });

    await client.connecte('get', '/admin/stats').expect(403);
  });

  it('répond en entier sur une base vide, avec des zéros', async () => {
    // Seule la date est figée : le serveur garde ses vraies minuteries.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-02-15T12:00:00Z'));
    const none = { total: 0, recent: 0 };
    const months = [
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ];

    try {
      await client.connecte('get', '/admin/stats').expect(200, {
        asOf: '2027-02-15T12:00:00.000Z',
        totals: {
          users: none,
          mixes: none,
          playlists: none,
          comments: none,
          favorites: none,
          plays: 0,
          recentListeners: 0,
          mixesWithoutCover: 0,
        },
        months: months.map((month) => ({ month, mixes: 0, users: 0 })),
        topMixes: [],
        topUsers: [],
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
