import { describe, expect, it, vi } from 'vitest';

vi.mock('../common/upload.utils', () => ({ deleteFromR2: vi.fn() }));

import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  PlaylistSourceService,
  MAX_SOURCES_PER_USER,
  UN_SEUL_EPISODE,
} from './playlist-source.service';

const URL_FLUX = 'https://www.radio.test/rss';

function harnais() {
  const prisma = {
    playlistSource: {
      count: vi.fn().mockResolvedValue(0),
      deleteMany: vi.fn(),
      create: vi.fn().mockResolvedValue({ id: 's1' }),
    },
    playlistSourceItem: { createMany: vi.fn() },
    playlist: { update: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation((travail: (tx: unknown) => unknown) =>
    travail(prisma),
  );
  const imports = {
    resolve: vi.fn().mockResolvedValue({
      kind: 'list',
      items: [
        { ref: 'podcast:1', title: 'Un' },
        { ref: 'podcast:2', title: 'Deux', publishedAt: '2015-01-01' },
        { ref: 'podcast:3', title: 'Demain', publishedAt: '2999-01-01' },
        { ref: 'x'.repeat(3000), title: 'Trop long' },
      ],
    }),
  };
  const playlists = { requireOwned: vi.fn().mockResolvedValue({}) };
  const service = new PlaylistSourceService(
    prisma as never,
    imports as never,
    playlists as never,
  );
  return { service, prisma, imports, playlists };
}

describe('PlaylistSourceService', () => {
  it('note tout ce qui est déjà paru, sans rien importer', async () => {
    const { service, prisma } = harnais();
    await service.link('c1', 'u1', URL_FLUX);
    // Relier ailleurs repart d'un registre neuf.
    expect(prisma.playlistSource.deleteMany).toHaveBeenCalledWith({
      where: { playlistId: 'c1' },
    });
    expect(prisma.playlistSource.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { playlistId: 'c1', url: URL_FLUX, label: 'radio.test' },
      }),
    );
    // Un épisode qui arrive seul se range par date.
    expect(prisma.playlist.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { order: 'date' },
    });
    // « Demain » n'est pas paru : il devra arriver.
    expect(prisma.playlistSourceItem.createMany).toHaveBeenCalledWith({
      data: ['podcast:1', 'podcast:2'].map((ref) => ({
        playlistSourceId: 's1',
        ref,
        status: 'connu',
      })),
      skipDuplicates: true,
    });
  });

  it('prend le nom que la source se donne', async () => {
    const { service, prisma, imports } = harnais();
    imports.resolve.mockResolvedValue({
      kind: 'list',
      items: [{ ref: 'a:1', title: 'x', collectionLabel: 'La radio' }],
    });
    await service.link('c1', 'u1', URL_FLUX);
    expect(prisma.playlistSource.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ label: 'La radio' }) as unknown,
      }),
    );
  });

  it('refuse un seul épisode, une source illisible, une adresse à identifiants', async () => {
    const { service, prisma, imports } = harnais();
    imports.resolve.mockResolvedValueOnce({ kind: 'mix', mix: {} });
    await expect(service.link('c1', 'u1', URL_FLUX)).rejects.toThrow(
      new BadRequestException(UN_SEUL_EPISODE),
    );
    imports.resolve.mockRejectedValueOnce(new BadGatewayException('Muette'));
    await expect(service.link('c1', 'u1', URL_FLUX)).rejects.toThrow(
      new BadRequestException('Muette'),
    );
    imports.resolve.mockRejectedValueOnce(new Error('détail interne'));
    await expect(service.link('c1', 'u1', URL_FLUX)).rejects.toThrow(
      'Cette source ne se lit pas',
    );
    await expect(
      service.link('c1', 'u1', 'https://moi:secret@radio.test/rss'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.playlistSource.create).not.toHaveBeenCalled();
  });

  it('refuse la onzième source sans la lire', async () => {
    const { service, prisma, imports } = harnais();
    prisma.playlistSource.count.mockResolvedValue(MAX_SOURCES_PER_USER);
    await expect(service.link('c1', 'u1', URL_FLUX)).rejects.toThrow('10');
    expect(imports.resolve).not.toHaveBeenCalled();
    // La playlist elle-même ne compte pas : la relier ailleurs reste possible.
    expect(prisma.playlistSource.count).toHaveBeenCalledWith({
      where: { playlist: { userId: 'u1' }, playlistId: { not: 'c1' } },
    });
  });

  it('refuse un autre compte, et délie pour le titulaire', async () => {
    const { service, prisma, playlists } = harnais();
    playlists.requireOwned.mockRejectedValue(new ForbiddenException());
    await expect(service.link('c1', 'x', URL_FLUX)).rejects.toThrow();
    await expect(service.unlink('c1', 'x')).rejects.toThrow();
    expect(prisma.playlistSource.deleteMany).not.toHaveBeenCalled();
    playlists.requireOwned.mockResolvedValue({});
    await service.unlink('c1', 'u1');
    expect(prisma.playlistSource.deleteMany).toHaveBeenCalledTimes(1);
  });
});
