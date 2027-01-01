import { describe, expect, it, vi } from 'vitest';

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { MemoryFileStore, storedFilesOn } from '../../test/memory-file-store';
import { tagsLesPlusFrequents, UsersService } from './users.service';

// Le profil public est la frontière de fuite du dispositif de vérification :
// le jeton y paraîtrait sous le nom de son porteur, offert à qui le recopie,
// et le pseudo forum lié y serait exposé sans que personne l'ait demandé.
// Sans cette assertion NÉGATIVE, un `select` élargi un jour passerait sans
// qu'aucun test ne bouge.
describe('UsersService.getPublicProfile', () => {
  function harnais() {
    const prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u1',
          username: 'nota',
          displayName: 'Nota',
          bio: null,
          avatarUrl: null,
          coverUrl: null,
          createdAt: new Date(),
          email: 'nota@example.test',
          passwordHash: 'secret',
          incongruesUsername: 'nota',
          incongruesToken: 'tambouille-7f3a9c1b2d4e',
          incongruesTokenAt: new Date(),
          incongruesVerifiedAt: new Date(),
          _count: { mixes: 0, followedBy: 0, following: 0 },
        }),
      },
      mix: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { durationSec: null } }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      follow: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    return {
      sujet: new UsersService(prisma as never, storedFilesOn(prisma)),
      prisma,
    };
  }

  it('ne publie ni le jeton ni le pseudo Musiques Incongrues', async () => {
    const { sujet } = harnais();
    const profil = await sujet.getPublicProfile('nota');

    expect(profil).not.toHaveProperty('incongruesToken');
    expect(profil).not.toHaveProperty('incongruesUsername');
    // Le jeton ne doit pas non plus ressortir sous un autre nom de champ.
    expect(JSON.stringify(profil)).not.toContain('tambouille-');
  });

  it('rend bien les champs publics attendus', async () => {
    const { sujet } = harnais();
    const profil = await sujet.getPublicProfile('nota');

    expect(profil).toEqual(
      expect.objectContaining({ id: 'u1', username: 'nota' }),
    );
  });
});

describe('tagsLesPlusFrequents', () => {
  it('classe du plus fréquent au moins fréquent', () => {
    const mixes = [
      { tags: ['dub', 'house'] },
      { tags: ['dub'] },
      { tags: ['dub', 'house'] },
      { tags: ['ambient'] },
    ];

    expect(tagsLesPlusFrequents(mixes, 2)).toEqual(['dub', 'house']);
  });

  it('tranche les égalités par ordre alphabétique, pour que le profil ne bouge pas', () => {
    // Trois tags à une occurrence chacun. Sans départage, l'ordre suivrait
    // celui des lignes rendues par la base — et le bandeau d'un profil
    // changerait d'un rechargement à l'autre sans que rien n'ait bougé.
    const mixes = [
      { tags: ['zouk'] },
      { tags: ['ambient'] },
      { tags: ['dub'] },
    ];

    expect(tagsLesPlusFrequents(mixes, 2)).toEqual(['ambient', 'dub']);
    // Le même ensemble, présenté dans un autre ordre, donne le même résultat.
    expect(tagsLesPlusFrequents([...mixes].reverse(), 2)).toEqual([
      'ambient',
      'dub',
    ]);
  });

  it('rend moins que demandé plutôt que de combler', () => {
    expect(tagsLesPlusFrequents([{ tags: ['dub'] }], 2)).toEqual(['dub']);
  });

  it('rend une liste vide quand aucun mix ne porte de tag', () => {
    expect(tagsLesPlusFrequents([{ tags: [] }, { tags: [] }], 2)).toEqual([]);
  });
});

describe('UsersService', () => {
  const COMPTE = {
    id: 'u1',
    username: 'nota',
    avatarUrl: 'avatars/vieux.webp',
    coverUrl: 'banners/vieille.webp',
    _count: { mixes: 2, followedBy: 3, following: 4 },
  };

  function harnais() {
    const prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue(COMPTE),
        findFirst: vi.fn().mockResolvedValue(null),
        findUniqueOrThrow: vi.fn().mockResolvedValue(COMPTE),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn(),
        delete: vi.fn(),
      },
      mix: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { durationSec: 7200 } }),
        findMany: vi.fn().mockResolvedValue([{ tags: ['dub'] }]),
      },
      follow: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
        upsert: vi.fn(),
        deleteMany: vi.fn(),
      },
      playlist: {
        findMany: vi.fn().mockResolvedValue([{ coverUrl: 'covers/c.webp' }]),
      },
    };
    const store = new MemoryFileStore(
      'covers/c.webp',
      'avatars/vieux.webp',
      'banners/vieille.webp',
    );
    const sujet = new UsersService(
      prisma as never,
      storedFilesOn(prisma, store),
    );
    return { sujet, prisma, store };
  }

  it('écarte de la recherche les comptes Google sans pseudo', async () => {
    const { sujet, prisma } = harnais();
    await sujet.search({ q: ' nel ' });

    // Sans pseudo, le frontend construirait un lien de profil impossible et
    // la liste déroulante casserait pour tout le monde.
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 5,
        where: {
          username: { not: null },
          OR: [
            { username: { contains: 'nel', mode: 'insensitive' } },
            { displayName: { contains: 'nel', mode: 'insensitive' } },
          ],
        },
      }),
    );
  });

  describe('getPublicProfile', () => {
    it('calcule durée et tags sur tout le catalogue', async () => {
      const { sujet } = harnais();
      await expect(sujet.getPublicProfile('nota')).resolves.toMatchObject({
        mixesCount: 2,
        followersCount: 3,
        followingCount: 4,
        totalDurationSec: 7200,
        topTags: ['dub'],
        isFollowing: false,
      });
    });

    it('dit si le visiteur suit ce compte', async () => {
      const { sujet, prisma } = harnais();
      prisma.follow.findUnique.mockResolvedValue({ id: 'f1' });
      await expect(sujet.getPublicProfile('nota', 'u2')).resolves.toMatchObject(
        { isFollowing: true },
      );
    });

    it('ne se demande pas si l’on se suit soi-même', async () => {
      const { sujet, prisma } = harnais();
      await sujet.getPublicProfile('nota', 'u1');
      expect(prisma.follow.findUnique).not.toHaveBeenCalled();
    });

    it('signale un compte inconnu', async () => {
      const { sujet, prisma } = harnais();
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(sujet.getPublicProfile('x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('les modifications du profil', () => {
    const CAS = [
      [
        'updateProfile',
        (s: UsersService) => s.updateProfile('u1', { bio: 'b' }),
        { bio: 'b' },
      ],
      [
        'updateAvatar',
        (s: UsersService) => s.updateAvatar('u1', 'avatars/a.webp'),
        { avatarUrl: 'avatars/a.webp' },
      ],
      [
        'updateCover',
        (s: UsersService) => s.updateCover('u1', 'banners/b.webp'),
        { coverUrl: 'banners/b.webp' },
      ],
    ] as const;

    it.each(CAS)('%s écrit puis rend le profil', async (_nom, agir, data) => {
      const { sujet, prisma } = harnais();
      await expect(agir(sujet)).resolves.toMatchObject({ username: 'nota' });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data,
      });
    });

    it.each(CAS)('%s refuse AVANT d’écrire sans pseudo', async (_nom, agir) => {
      const { sujet, prisma } = harnais();
      prisma.user.findUniqueOrThrow.mockResolvedValue({ username: null });
      await expect(agir(sujet)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('follow et unfollow', () => {
    it('suit sans créer de doublon', async () => {
      const { sujet, prisma } = harnais();
      await sujet.follow('u2', 'nota');
      expect(prisma.follow.upsert).toHaveBeenCalledWith({
        where: {
          followerId_followingId: { followerId: 'u2', followingId: 'u1' },
        },
        create: { followerId: 'u2', followingId: 'u1' },
        update: {},
      });
    });

    it('interdit de se suivre soi-même', async () => {
      const { sujet, prisma } = harnais();
      await expect(sujet.follow('u1', 'nota')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.follow.upsert).not.toHaveBeenCalled();
    });

    it('cesse de suivre, sans erreur si le lien n’existait pas', async () => {
      const { sujet, prisma } = harnais();
      await sujet.unfollow('u2', 'nota');
      expect(prisma.follow.deleteMany).toHaveBeenCalledWith({
        where: { followerId: 'u2', followingId: 'u1' },
      });
    });
  });

  it.each([
    ['follow', (s: UsersService) => s.follow('u2', 'x')],
    ['unfollow', (s: UsersService) => s.unfollow('u2', 'x')],
    ['listFollowers', (s: UsersService) => s.listFollowers('x', {})],
    ['listFollowing', (s: UsersService) => s.listFollowing('x', {})],
  ])('%s signale un compte inconnu', async (_nom, agir) => {
    const { sujet, prisma } = harnais();
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(agir(sujet)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('liste les abonnés et les abonnements dans le bon sens', async () => {
    const { sujet, prisma } = harnais();
    prisma.follow.count.mockResolvedValue(41);
    prisma.follow.findMany.mockResolvedValue([
      { follower: { id: 'abonnee' }, following: { id: 'suivie' } },
    ]);

    await expect(sujet.listFollowers('nota', { page: 3 })).resolves.toEqual({
      items: [{ id: 'abonnee' }],
      total: 41,
      page: 3,
      limit: 20,
      totalPages: 3,
    });
    expect(prisma.follow.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { followingId: 'u1' },
        skip: 40,
        take: 20,
      }),
    );

    await expect(sujet.listFollowing('nota', {})).resolves.toMatchObject({
      items: [{ id: 'suivie' }],
      page: 1,
    });
    expect(prisma.follow.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { followerId: 'u1' } }),
    );
  });

  it('supprime le compte avec ses fichiers', async () => {
    const { sujet, prisma, store } = harnais();
    await sujet.deleteAccount('u1');
    expect(store.keys()).toEqual([]);
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'u1' } });
  });

  it('efface la photo et la bannière qu’il remplace', async () => {
    const { sujet, store } = harnais();
    await sujet.updateAvatar('u1', 'avatars/neuve.webp');
    expect(store.keys()).toEqual(['covers/c.webp', 'banners/vieille.webp']);
    await sujet.updateCover('u1', 'banners/neuve.webp');
    expect(store.keys()).toEqual(['covers/c.webp']);
  });
});
