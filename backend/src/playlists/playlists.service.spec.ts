import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

vi.mock('../common/upload.utils', () => ({ deleteFromR2: vi.fn() }));

import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { deleteFromR2 } from '../common/upload.utils';
import { PlaylistsService } from './playlists.service';

// Ce qui se joue en SQL (ordres, positions, pochettes) se prouve sur une vraie
// base, dans `test/playlists.e2e-spec.ts`. Ici, les règles du service.
const OWNER = 'pierrot-id';
const OTHER = 'nelly-id';

function ligne(over: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    title: 'Nuits blanches',
    slug: 'nuits-blanches',
    description: null,
    coverUrl: null,
    order: 'manual',
    userId: OWNER,
    user: { id: OWNER, username: 'pierrot' },
    _count: { items: 3, follows: 2 },
    follows: [],
    source: null,
    ...over,
  };
}

function harnais() {
  const ecrire = ({ data }: { data: object }) =>
    Promise.resolve(ligne(data as never));
  const prisma = {
    playlist: {
      create: vi.fn(ecrire),
      update: vi.fn(ecrire),
      findUnique: vi.fn().mockResolvedValue(null),
      findUniqueOrThrow: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([ligne()]),
      count: vi.fn().mockResolvedValue(1),
      delete: vi.fn(),
    },
    playlistItem: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    playlistFollow: { upsert: vi.fn(), deleteMany: vi.fn() },
    mix: { findUnique: vi.fn() },
    user: { findUnique: vi.fn().mockResolvedValue({ id: OWNER }) },
    $queryRaw: vi.fn().mockResolvedValue([]),
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation((travail: (tx: unknown) => unknown) =>
    travail(prisma),
  );
  /** La playlist existe et appartient à `OWNER`. */
  const sienne = (coverUrl: string | null = null) =>
    prisma.playlist.findUnique.mockResolvedValue({ userId: OWNER, coverUrl });
  /** Les positions écrites par le dernier renumérotage. */
  const range = () =>
    (prisma.$executeRaw.mock.calls.at(-1) as unknown[] | undefined)?.[1];
  return {
    prisma,
    sienne,
    range,
    service: new PlaylistsService(prisma as never),
  };
}

describe('PlaylistsService', () => {
  beforeEach(() => (deleteFromR2 as Mock).mockClear());

  describe('créer', () => {
    it('tire l’adresse du titre, parmi celles du compte seulement', async () => {
      const { service, prisma } = harnais();
      prisma.playlist.findUnique.mockResolvedValueOnce({ id: 'deja' });
      await service.create(
        OWNER,
        { title: 'Nuits blanches', order: 'date' },
        'covers/a',
      );
      expect(prisma.playlist.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_slug: { userId: OWNER, slug: 'nuits-blanches' } },
        }),
      );
      expect(prisma.playlist.create.mock.calls[0][0].data).toMatchObject({
        slug: 'nuits-blanches-2',
        coverUrl: 'covers/a',
        description: null,
        order: 'date',
      });
    });

    it('nomme « playlist » un titre fait de symboles', async () => {
      const { service, prisma } = harnais();
      await service.create(OWNER, { title: 'ϟϟϟ' });
      expect(prisma.playlist.create.mock.calls[0][0].data).toMatchObject({
        slug: 'playlist',
      });
    });
  });

  describe('consulter', () => {
    const SOURCE = {
      label: 'La radio',
      url: 'https://radio.test/rss',
      fetchedAt: new Date(),
      lastError: 'en panne',
    };

    it('cite la source à tous, et ne dit sa panne qu’au titulaire', async () => {
      const { service, prisma } = harnais();
      prisma.playlist.findFirst.mockResolvedValue(ligne({ source: SOURCE }));
      for (const lecteur of [undefined, OTHER]) {
        const vue = await service.findBySlug('pierrot', 'x', lecteur);
        expect(vue.source).toEqual({ label: SOURCE.label, url: SOURCE.url });
      }
      const sienne = await service.findOne('p1', OWNER);
      expect(sienne.source).toEqual(SOURCE);
      expect(sienne).toMatchObject({ mixesCount: 3, followersCount: 2 });
      expect(sienne).not.toHaveProperty('_count');
    });

    it('dit si l’on suit, et compose une mosaïque à défaut de pochette', async () => {
      const { service, prisma } = harnais();
      prisma.playlist.findFirst.mockResolvedValue(
        ligne({ follows: [{ userId: OTHER }] }),
      );
      prisma.$queryRaw.mockResolvedValue([
        { playlistId: 'p1', coverUrl: 'covers/1' },
        { playlistId: 'p1', coverUrl: 'covers/2' },
      ]);
      expect(await service.findBySlug('pierrot', 'x', OTHER)).toMatchObject({
        isFollowing: true,
        coverUrl: null,
        coverUrls: ['covers/1', 'covers/2'],
      });
    });

    it('ne cherche aucune mosaïque pour une playlist qui a sa pochette', async () => {
      const { service, prisma } = harnais();
      prisma.playlist.findFirst.mockResolvedValue(
        ligne({ coverUrl: 'covers/a' }),
      );
      expect((await service.findOne('p1')).coverUrls).toEqual(['covers/a']);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });

    it.each([
      ['date', [{ mix: { publishedAt: 'desc' } }, { mixId: 'desc' }]],
      ['manual', [{ position: 'asc' }, { addedAt: 'asc' }, { id: 'asc' }]],
    ])('pagine ses mix dans son ordre (%s)', async (order, orderBy) => {
      const { service, prisma } = harnais();
      prisma.playlist.findUnique.mockResolvedValue({
        order,
        _count: { items: 41 },
      });
      prisma.playlistItem.findMany.mockResolvedValue([{ mix: { id: 'm1' } }]);
      const page = await service.listMixes('p1', { page: 2, limit: 20 });
      expect(page).toMatchObject({
        items: [{ id: 'm1' }],
        total: 41,
        totalPages: 3,
      });
      expect(prisma.playlistItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy, skip: 20, take: 20 }),
      );
    });

    it('répond 404 à l’inconnu', async () => {
      const { service, prisma } = harnais();
      prisma.user.findUnique.mockResolvedValue(null);
      for (const essai of [
        service.findOne('x'),
        service.findBySlug('a', 'b'),
        service.listMixes('x', {}),
        service.follow('x', OTHER),
        service.remove('x', OWNER),
        service.listByUsername('x', {}),
      ]) {
        await expect(essai).rejects.toBeInstanceOf(NotFoundException);
      }
    });

    it('liste les siennes, celles d’un compte et celles qu’il suit', async () => {
      const { service, prisma } = harnais();
      expect((await service.listMine(OWNER))[0]).not.toHaveProperty(
        'containsMix',
      );
      prisma.playlist.findMany.mockResolvedValue([
        ligne({ follows: [{ userId: 'u2' }] }),
      ]);
      const page = await service.listByUsername('pierrot', {}, 'u2');
      expect(page.items[0]).toMatchObject({ isFollowing: true });
      expect(page.items[0]).not.toHaveProperty('follows');
      await service.listFollowedBy('pierrot', {});
      expect(
        prisma.playlist.findMany.mock.calls.map(
          ([{ where }]: [{ where: unknown }]) => where,
        ),
      ).toEqual([
        { userId: OWNER },
        { userId: OWNER },
        { follows: { some: { userId: OWNER } } },
      ]);
    });

    it('dit lesquelles des siennes contiennent un mix', async () => {
      const { service, prisma } = harnais();
      prisma.playlist.findMany.mockResolvedValue([
        ligne(),
        ligne({ id: 'p2' }),
      ]);
      prisma.playlistItem.findMany.mockResolvedValue([{ playlistId: 'p2' }]);
      const miennes = await service.listMine(OWNER, 'm1');
      expect(miennes).toEqual([
        expect.objectContaining({ id: 'p1', containsMix: false }),
        expect.objectContaining({ id: 'p2', containsMix: true }),
      ]);
      expect(prisma.playlistItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { mixId: 'm1', playlist: { userId: OWNER } },
        }),
      );
    });
  });

  it('refuse tout changement à un autre compte', async () => {
    const { service, prisma, sienne } = harnais();
    sienne();
    for (const essai of [
      service.update('p1', OTHER, { title: 'x' }, 'covers/intrus'),
      service.remove('p1', OTHER),
      service.addMix('p1', OTHER, 'm1'),
      service.removeMix('p1', OTHER, 'm1'),
      service.moveMix('p1', OTHER, 'm1', null),
    ]) {
      await expect(essai).rejects.toBeInstanceOf(ForbiddenException);
    }
    // Le fichier envoyé était déjà sur R2.
    expect(deleteFromR2).toHaveBeenCalledWith(['covers/intrus']);
    expect(prisma.playlist.update).not.toHaveBeenCalled();
    expect(prisma.playlist.delete).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  describe('modifier et supprimer', () => {
    it('garde l’adresse quand le titre change, et efface l’ancienne pochette', async () => {
      const { service, prisma, sienne } = harnais();
      sienne('covers/vieille');
      await service.update(
        'p1',
        OWNER,
        { title: 'Aubes', description: ' ' },
        'covers/neuve',
      );
      expect(prisma.playlist.update.mock.calls[0][0].data).toEqual({
        title: 'Aubes',
        description: null,
        coverUrl: 'covers/neuve',
      });
      expect(deleteFromR2).toHaveBeenCalledWith(['covers/vieille']);
    });

    it('ne touche pas à la pochette quand aucune n’est envoyée', async () => {
      const { service, sienne } = harnais();
      sienne('covers/a');
      await service.update('p1', OWNER, { title: 'Aubes' });
      expect(deleteFromR2).not.toHaveBeenCalled();
    });

    it('supprime la playlist puis sa pochette', async () => {
      const { service, prisma, sienne } = harnais();
      sienne('covers/a');
      await service.remove('p1', OWNER);
      expect(prisma.playlist.delete).toHaveBeenCalledWith({
        where: { id: 'p1' },
      });
      expect(deleteFromR2).toHaveBeenCalledWith(['covers/a']);
    });
  });

  describe('changer d’ordre', () => {
    it('fige l’ordre affiché en passant au manuel', async () => {
      const { service, prisma, sienne, range } = harnais();
      sienne();
      prisma.playlist.findUniqueOrThrow.mockResolvedValue({
        order: 'date',
        source: null,
      });
      prisma.playlistItem.findMany.mockResolvedValue([
        { mixId: 'recent' },
        { mixId: 'ancien' },
      ]);
      await service.update('p1', OWNER, { order: 'manual' });
      expect(range()).toEqual(['recent', 'ancien']);
      expect(prisma.playlist.update.mock.calls[0][0].data).toEqual({
        order: 'manual',
      });
    });

    it('ne renumérote rien en passant par date, ni sans changement', async () => {
      const { service, prisma, sienne, range } = harnais();
      sienne();
      prisma.playlist.findUniqueOrThrow.mockResolvedValue({
        order: 'manual',
        source: null,
      });
      await service.update('p1', OWNER, { order: 'manual' });
      expect(prisma.playlist.update).toHaveBeenCalledTimes(1);
      await service.update('p1', OWNER, { order: 'date' });
      expect(prisma.playlist.update).toHaveBeenCalledTimes(3);
      expect(range()).toBeUndefined();
    });

    it('reste par date tant qu’une source est reliée', async () => {
      const { service, prisma, sienne } = harnais();
      sienne();
      prisma.playlist.findUniqueOrThrow.mockResolvedValue({
        order: 'date',
        source: { id: 's1' },
      });
      await expect(
        service.update('p1', OWNER, { order: 'manual' }),
      ).rejects.toThrow('délie-la');
      expect(prisma.playlist.update).not.toHaveBeenCalled();
    });
  });

  describe('composer', () => {
    it.each([
      ['du titulaire', OWNER, true],
      ['d’un autre compte', OTHER, false],
    ])('ajoute à la fin un mix %s', async (_nom, userId, byOwner) => {
      const { service, prisma, sienne } = harnais();
      sienne();
      prisma.mix.findUnique.mockResolvedValue({ userId });
      prisma.playlistItem.findFirst.mockResolvedValue({ position: 7 });
      await service.addMix('p1', OWNER, 'm1');
      expect(prisma.playlistItem.upsert).toHaveBeenCalledWith({
        where: { playlistId_mixId: { playlistId: 'p1', mixId: 'm1' } },
        create: { playlistId: 'p1', mixId: 'm1', byOwner, position: 8 },
        // Déjà là, il ne bouge pas.
        update: {},
      });
    });

    it('commence à zéro, et refuse un mix inconnu', async () => {
      const { service, prisma, sienne } = harnais();
      sienne();
      prisma.mix.findUnique.mockResolvedValueOnce({ userId: OWNER });
      await service.addMix('p1', OWNER, 'm1');
      expect(prisma.playlistItem.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ position: 0 }) as unknown,
        }),
      );
      prisma.mix.findUnique.mockResolvedValueOnce(null);
      await expect(service.addMix('p1', OWNER, 'x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('retire sans se plaindre un mix absent', async () => {
      const { service, prisma, sienne } = harnais();
      sienne();
      await service.removeMix('p1', OWNER, 'm1');
      expect(prisma.playlistItem.deleteMany).toHaveBeenCalledWith({
        where: { playlistId: 'p1', mixId: 'm1' },
      });
    });
  });

  describe('déplacer', () => {
    const items = ['a', 'b', 'c', 'd'].map((mixId) => ({ mixId }));

    it.each([
      ['devant le premier', 'c', 'a', ['c', 'a', 'b', 'd']],
      ['vers le bas', 'a', 'd', ['b', 'c', 'a', 'd']],
      ['à la fin', 'a', null, ['b', 'c', 'd', 'a']],
      ['devant lui-même', 'b', 'b', undefined],
    ])('%s', async (_nom, mixId, before, attendu) => {
      const { service, prisma, sienne, range } = harnais();
      sienne();
      prisma.playlist.findUniqueOrThrow.mockResolvedValue({
        order: 'manual',
        items,
      });
      await service.moveMix('p1', OWNER, mixId, before);
      expect(range()).toEqual(attendu);
    });

    it('refuse un mix absent, et une playlist par date', async () => {
      const { service, prisma, sienne, range } = harnais();
      sienne();
      prisma.playlist.findUniqueOrThrow.mockResolvedValue({
        order: 'manual',
        items,
      });
      for (const [mixId, before] of [
        ['x', null],
        ['a', 'x'],
      ] as const) {
        await expect(
          service.moveMix('p1', OWNER, mixId, before),
        ).rejects.toBeInstanceOf(NotFoundException);
      }
      prisma.playlist.findUniqueOrThrow.mockResolvedValue({
        order: 'date',
        items,
      });
      await expect(
        service.moveMix('p1', OWNER, 'a', null),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(range()).toBeUndefined();
    });
  });

  it('se suit et se quitte, sauf par son titulaire', async () => {
    const { service, prisma, sienne } = harnais();
    sienne();
    await service.follow('p1', OTHER);
    expect(prisma.playlistFollow.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { userId: OTHER, playlistId: 'p1' } }),
    );
    await service.unfollow('p1', OTHER);
    expect(prisma.playlistFollow.deleteMany).toHaveBeenCalledWith({
      where: { userId: OTHER, playlistId: 'p1' },
    });
    await expect(service.follow('p1', OWNER)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
