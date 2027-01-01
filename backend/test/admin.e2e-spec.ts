import { Logger } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import type { AdminUsersService as AdminUsers } from '../src/admin/admin-users.service';
import type {
  AdminStats,
  StatsService as Stats,
} from '../src/admin/stats.service';
import type { MixesService as Mixes } from '../src/mixes/mixes.service';
import type { PrismaService as Prisma } from '../src/prisma/prisma.service';

/**
 * Les comptes du backoffice et ses suppressions, sur une vraie base : le SQL des
 * mois et les cascades ne se voient nulle part ailleurs. Comme
 * `fournees.e2e-spec.ts`, la suite crée sa propre base.
 */
const MIGRATIONS = join(__dirname, '../prisma/migrations');
const BASE = `tambouille_admin_e2e_${process.pid}`;
const NOW = new Date('2027-02-15T12:00:00Z');
const OLD = '2025-01-10T12:00:00Z';
const DAYS_29 = '2027-01-17T12:00:00Z';
const DAYS_31 = '2027-01-15T12:00:00Z';
const PAGE = 'https://www.ouiedire.net/emission/x';

describe('Le backoffice, sur une vraie base (e2e)', () => {
  const origine = process.env.DATABASE_URL!;
  let admin: Client;
  let prisma: Prisma;
  let stats: Stats;
  let mixes: Mixes;
  let adminUsers: AdminUsers;

  const account = (id: string, createdAt = OLD) =>
    prisma.user.create({
      data: {
        id,
        email: `${id}@test`,
        username: id,
        displayName: id,
        createdAt: new Date(createdAt),
      },
    });
  const mix = (
    id: string,
    userId: string,
    {
      createdAt = OLD,
      ...rest
    }: {
      createdAt?: string;
      playsCount?: number;
      coverUrl?: string;
      sourcePageUrl?: string;
    } = {},
  ) =>
    prisma.mix.create({
      data: {
        id,
        title: id,
        slug: id,
        userId,
        createdAt: new Date(createdAt),
        ...rest,
      },
    });

  beforeAll(async () => {
    admin = new Client({ connectionString: origine });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${BASE}`);
    const url = new URL(origine);
    url.pathname = `/${BASE}`;
    const db = new Client({ connectionString: url.toString() });
    await db.connect();
    for (const name of readdirSync(MIGRATIONS)
      .filter((name) => /^\d/.test(name))
      .sort())
      await db.query(
        readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8'),
      );
    // La reprise des fournées en pose trois : la suite part d'une base vide.
    await db.query('DELETE FROM fournees');
    await db.end();

    process.env.DATABASE_URL = url.toString();
    for (const name of ['ACCOUNT_ID', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY'])
      process.env[`R2_${name}`] ??= 'test';
    process.env.R2_BUCKET_NAME ??= 'test';
    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    const { StatsService } = await import('../src/admin/stats.service.js');
    const { MixesService } = await import('../src/mixes/mixes.service.js');
    const { UsersService } = await import('../src/users/users.service.js');
    const { AdminUsersService } =
      await import('../src/admin/admin-users.service.js');
    const { storedFilesOn } = await import('./memory-file-store.js');
    prisma = new PrismaService();
    const storedFiles = storedFilesOn(prisma);
    stats = new StatsService(prisma);
    // Supprimer un mix ne relit aucune pochette.
    mixes = new MixesService(prisma, undefined as never, storedFiles);
    adminUsers = new AdminUsersService(
      prisma,
      new UsersService(prisma, storedFiles),
      storedFiles,
    );
  }, 60_000);

  afterAll(async () => {
    process.env.DATABASE_URL = origine;
    await prisma?.$disconnect();
    await admin?.query(`DROP DATABASE IF EXISTS ${BASE}`);
    await admin?.end();
  });

  describe('les statistiques', () => {
    let result: AdminStats;

    beforeAll(async () => {
      await account('alice');
      await account('bruno', DAYS_29);
      await account('carla', DAYS_31);
      // `zoe` avant `yann` : à égalité, c'est `id` qui tranche, pas l'ordre
      // d'arrivée.
      await account('zoe');
      await account('yann');

      await mix('night', 'alice', {
        createdAt: '2027-01-31T23:30:00Z',
        playsCount: 5,
        coverUrl: 'covers/a.webp',
      });
      await mix('recent', 'alice', { createdAt: DAYS_29, playsCount: 2 });
      await mix('older', 'alice', { createdAt: DAYS_31 });
      await mix('tie-b', 'zoe', { playsCount: 2 });
      await mix('tie-a', 'yann', { playsCount: 2 });

      // `bruno` a écouté deux mix : il ne compte qu'une fois. `carla` n'a rien
      // écouté depuis 30 jours.
      for (const [userId, mixId, playedAt] of [
        ['bruno', 'night', DAYS_29],
        ['bruno', 'recent', DAYS_29],
        ['carla', 'night', DAYS_31],
      ])
        await prisma.playHistory.create({
          data: { userId, mixId, playedAt: new Date(playedAt) },
        });

      for (const createdAt of [DAYS_29, DAYS_31]) {
        const date = new Date(createdAt);
        await prisma.playlist.create({
          data: {
            userId: 'alice',
            title: 'p',
            slug: createdAt,
            createdAt: date,
          },
        });
        await prisma.comment.create({
          data: {
            userId: 'alice',
            mixId: 'night',
            body: 'c',
            createdAt: date,
          },
        });
      }
      await prisma.favorite.create({
        data: { userId: 'bruno', mixId: 'night', createdAt: new Date(DAYS_29) },
      });
      await prisma.favorite.create({
        data: { userId: 'carla', mixId: 'night', createdAt: new Date(DAYS_31) },
      });

      result = await stats.read(NOW);
    });

    it('compte les totaux et les ajouts des 30 derniers jours', () => {
      expect(result.asOf).toBe(NOW.toISOString());
      expect(result.totals).toEqual({
        users: { total: 5, recent: 1 },
        mixes: { total: 5, recent: 2 },
        playlists: { total: 2, recent: 1 },
        comments: { total: 2, recent: 1 },
        favorites: { total: 2, recent: 1 },
        plays: 11,
        recentListeners: 1,
        mixesWithoutCover: 4,
      });
    });

    it('range les ajouts par mois de Paris, mois sans ajout compris', () => {
      expect(result.months).toHaveLength(12);
      expect(result.months[0].month).toBe('2026-03');
      expect(result.months.slice(-3)).toEqual([
        { month: '2026-12', mixes: 0, users: 0 },
        { month: '2027-01', mixes: 2, users: 2 },
        // 31 janvier à 23 h 30 en temps universel : déjà février à Paris.
        { month: '2027-02', mixes: 1, users: 0 },
      ]);
    });

    it('classe les mix écoutés, et départage par identifiant', () => {
      expect(result.topMixes.map(({ id }) => id)).toEqual([
        'night',
        'recent',
        'tie-a',
        'tie-b',
      ]);
      expect(result.topMixes[0].user).toEqual({
        id: 'alice',
        username: 'alice',
        displayName: 'alice',
      });
    });

    it('classe les comptes qui ont des mix, avec leurs écoutes', () => {
      expect(result.topUsers).toEqual(
        [
          ['alice', 3, 7],
          ['yann', 1, 2],
          ['zoe', 1, 2],
        ].map(([id, mixesCount, plays]) => ({
          id,
          username: id,
          displayName: id,
          avatarUrl: null,
          mixesCount,
          plays,
        })),
      );
    });
  });

  describe('les suppressions', () => {
    it('ne laisse d’un compte ni mix, ni commentaire, ni place en fournée', async () => {
      await account('leaving');
      await account('staying');
      await mix('gone', 'leaving', { sourcePageUrl: PAGE });
      await mix('kept', 'staying');
      for (const [userId, mixId] of [
        ['leaving', 'gone'],
        ['staying', 'gone'],
        ['leaving', 'kept'],
      ])
        await prisma.comment.create({ data: { userId, mixId, body: 'c' } });
      await prisma.fournee.create({
        data: {
          id: 'f1',
          number: 1,
          mixes: {
            create: [
              { mixId: 'gone', position: 0 },
              { mixId: 'kept', position: 1 },
            ],
          },
        },
      });

      // La trace de suppression ne salit pas la sortie des tests.
      vi.spyOn(Logger.prototype, 'log').mockImplementationOnce(() => undefined);
      await adminUsers.remove('leaving', 'alice');

      expect(await prisma.mix.count({ where: { id: 'gone' } })).toBe(0);
      expect(
        await prisma.comment.count({
          where: { OR: [{ userId: 'leaving' }, { mixId: 'gone' }] },
        }),
      ).toBe(0);
      expect(
        await prisma.fourneeMix.findMany({
          where: { fourneeId: 'f1' },
          select: { mixId: true },
        }),
      ).toEqual([{ mixId: 'kept' }]);
    });

    it('retient la page source d’un mix au nom de son titulaire', async () => {
      await account('owner');
      await mix('sourced', 'owner', { sourcePageUrl: PAGE });

      await mixes.removeAsAdmin('sourced');

      expect(
        await prisma.deletedSource.findMany({
          where: { sourcePageUrl: PAGE },
          select: { userId: true },
        }),
      ).toEqual([{ userId: 'owner' }]);
    });
  });
});
