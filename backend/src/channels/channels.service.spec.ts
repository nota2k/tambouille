jest.mock('../common/upload.utils', () => ({ deleteFromR2: jest.fn() }));

import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { deleteFromR2 } from '../common/upload.utils';
import { ChannelsService } from './channels.service';

const OWNER = 'pierrot-id';
const OTHER = 'nelly-id';

function ligne(over: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    title: 'Nuits blanches',
    slug: 'nuits-blanches',
    description: null,
    coverUrl: null,
    mixes: [],
    user: { id: OWNER, username: 'pierrot' },
    _count: { mixes: 3, follows: 2 },
    ...over,
  };
}

function harnais() {
  const prisma = {
    channel: {
      create: jest.fn(({ data }: { data: object }) =>
        Promise.resolve(ligne(data as never)),
      ),
      update: jest.fn(({ data }: { data: object }) =>
        Promise.resolve(ligne(data as never)),
      ),
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([ligne()]),
      count: jest.fn().mockResolvedValue(1),
      delete: jest.fn(),
    },
    channelFollow: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    mix: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findUnique: jest.fn().mockResolvedValue({ id: OWNER }) },
  };
  return { prisma, service: new ChannelsService(prisma as never) };
}

describe('ChannelsService', () => {
  beforeEach(() => (deleteFromR2 as jest.Mock).mockClear());

  describe('créer', () => {
    it('tire l’adresse du titre, parmi celles du compte seulement', async () => {
      const { service, prisma } = harnais();
      prisma.channel.findUnique.mockResolvedValueOnce({ id: 'deja' });
      await service.create(OWNER, { title: 'Nuits blanches' }, 'covers/a');
      expect(prisma.channel.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_slug: { userId: OWNER, slug: 'nuits-blanches' } },
        }),
      );
      expect(prisma.channel.create.mock.calls[0][0].data).toMatchObject({
        slug: 'nuits-blanches-2',
        coverUrl: 'covers/a',
        description: null,
      });
    });

    it('nomme « chaine » un titre fait de symboles', async () => {
      const { service, prisma } = harnais();
      await service.create(OWNER, { title: 'ϟϟϟ' });
      expect(prisma.channel.create.mock.calls[0][0].data).toMatchObject({
        slug: 'chaine',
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
      prisma.channel.findFirst.mockResolvedValue(ligne({ source: SOURCE }));

      for (const lecteur of [undefined, OTHER]) {
        const vue = await service.findBySlug('pierrot', 'x', lecteur);
        expect(vue.source).toEqual({ label: SOURCE.label, url: SOURCE.url });
      }
      const sienne = await service.findBySlug('pierrot', 'x', OWNER);
      expect(sienne.source).toEqual(SOURCE);
      expect(sienne).toMatchObject({ mixesCount: 3, followersCount: 2 });
    });

    it('dit si l’on suit, et se rabat sur la pochette du dernier mix', async () => {
      const { service, prisma } = harnais();
      prisma.channel.findFirst.mockResolvedValue(
        ligne({ source: null, mixes: [{ coverUrl: 'covers/mix' }] }),
      );
      prisma.channelFollow.findUnique.mockResolvedValue({ userId: OTHER });
      expect(await service.findBySlug('pierrot', 'x', OTHER)).toMatchObject({
        isFollowing: true,
        source: null,
        coverUrl: 'covers/mix',
      });
    });

    it('ordonne ses mix par parution', async () => {
      const { service, prisma } = harnais();
      prisma.channel.findUnique.mockResolvedValue({ _count: { mixes: 41 } });
      const page = await service.listMixes('c1', { page: 2, limit: 20 });
      expect(page).toMatchObject({ total: 41, totalPages: 3 });
      expect(prisma.mix.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { channelId: 'c1' },
          orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
          skip: 20,
        }),
      );
    });

    it('répond 404 à l’inconnu', async () => {
      const { service, prisma } = harnais();
      prisma.user.findUnique.mockResolvedValue(null);
      for (const essai of [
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
      await service.listMine(OWNER);
      prisma.channel.findMany.mockResolvedValue([
        ligne({ follows: [{ userId: 'u2' }] }),
      ]);
      expect(
        (await service.listByUsername('pierrot', {}, 'u2')).items[0],
      ).toMatchObject({ isFollowing: true });
      await service.listFollowedBy('pierrot', {});
      expect(
        prisma.channel.findMany.mock.calls.map(
          ([{ where }]: [{ where: unknown }]) => where,
        ),
      ).toEqual([
        { userId: OWNER },
        { userId: OWNER },
        { follows: { some: { userId: OWNER } } },
      ]);
    });
  });

  describe('modifier et supprimer', () => {
    it('garde l’adresse quand le titre change, et efface l’ancienne pochette', async () => {
      const { service, prisma } = harnais();
      prisma.channel.findUnique.mockResolvedValue({
        userId: OWNER,
        coverUrl: 'covers/vieille',
      });
      await service.update(
        'c1',
        OWNER,
        { title: 'Aubes', description: ' ' },
        'covers/neuve',
      );
      const { data } = prisma.channel.update.mock.calls[0][0];
      expect(data).toEqual({
        title: 'Aubes',
        description: null,
        coverUrl: 'covers/neuve',
      });
      expect(deleteFromR2).toHaveBeenCalledWith(['covers/vieille']);
    });

    it('ne touche pas à la pochette quand aucune n’est envoyée', async () => {
      const { service, prisma } = harnais();
      prisma.channel.findUnique.mockResolvedValue({
        userId: OWNER,
        coverUrl: 'covers/a',
      });
      await service.update('c1', OWNER, { title: 'Aubes' });
      expect(deleteFromR2).not.toHaveBeenCalled();
    });

    it('refuse un autre compte, et retire le fichier qu’il a envoyé', async () => {
      const { service, prisma } = harnais();
      prisma.channel.findUnique.mockResolvedValue({
        userId: OWNER,
        coverUrl: null,
      });
      await expect(
        service.update('c1', OTHER, { title: 'x' }, 'covers/intrus'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.remove('c1', OTHER)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(deleteFromR2).toHaveBeenCalledWith(['covers/intrus']);
      expect(prisma.channel.update).not.toHaveBeenCalled();
      expect(prisma.channel.delete).not.toHaveBeenCalled();
    });

    it('supprime la chaîne puis sa pochette', async () => {
      const { service, prisma } = harnais();
      prisma.channel.findUnique.mockResolvedValue({
        userId: OWNER,
        coverUrl: 'covers/a',
      });
      await service.remove('c1', OWNER);
      expect(prisma.channel.delete).toHaveBeenCalledWith({
        where: { id: 'c1' },
      });
      expect(deleteFromR2).toHaveBeenCalledWith(['covers/a']);
    });
  });

  it('se suit et se quitte, sauf par son titulaire', async () => {
    const { service, prisma } = harnais();
    prisma.channel.findUnique.mockResolvedValue({ userId: OWNER });
    await service.follow('c1', OTHER);
    expect(prisma.channelFollow.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { userId: OTHER, channelId: 'c1' } }),
    );
    await service.unfollow('c1', OTHER);
    expect(prisma.channelFollow.deleteMany).toHaveBeenCalledWith({
      where: { userId: OTHER, channelId: 'c1' },
    });
    await expect(service.follow('c1', OWNER)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
