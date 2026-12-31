jest.mock('../common/upload.utils', () => ({ deleteFromR2: jest.fn() }));

import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  ChannelSourceService,
  MAX_SOURCES_PER_USER,
  UN_SEUL_EPISODE,
} from './channel-source.service';

const URL_FLUX = 'https://www.radio.test/rss';

function harnais() {
  const prisma = {
    channelSource: {
      count: jest.fn().mockResolvedValue(0),
      deleteMany: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 's1' }),
    },
    channelSourceItem: { createMany: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((travail: (tx: unknown) => unknown) =>
    travail(prisma),
  );
  const imports = {
    resolve: jest.fn().mockResolvedValue({
      kind: 'list',
      items: [
        { ref: 'podcast:1', title: 'Un' },
        { ref: 'podcast:2', title: 'Deux', publishedAt: '2015-01-01' },
        { ref: 'podcast:3', title: 'Demain', publishedAt: '2999-01-01' },
        { ref: 'x'.repeat(3000), title: 'Trop long' },
      ],
    }),
  };
  const channels = { requireOwned: jest.fn().mockResolvedValue({}) };
  const service = new ChannelSourceService(
    prisma as never,
    imports as never,
    channels as never,
  );
  return { service, prisma, imports, channels };
}

describe('ChannelSourceService', () => {
  it('note tout ce qui est déjà paru, sans rien importer', async () => {
    const { service, prisma } = harnais();
    await service.link('c1', 'u1', URL_FLUX);
    // Relier ailleurs repart d'un registre neuf.
    expect(prisma.channelSource.deleteMany).toHaveBeenCalledWith({
      where: { channelId: 'c1' },
    });
    expect(prisma.channelSource.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { channelId: 'c1', url: URL_FLUX, label: 'radio.test' },
      }),
    );
    // « Demain » n'est pas paru : il devra arriver.
    expect(prisma.channelSourceItem.createMany).toHaveBeenCalledWith({
      data: ['podcast:1', 'podcast:2'].map((ref) => ({
        channelSourceId: 's1',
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
    expect(prisma.channelSource.create).toHaveBeenCalledWith(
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
    expect(prisma.channelSource.create).not.toHaveBeenCalled();
  });

  it('refuse la onzième source sans la lire', async () => {
    const { service, prisma, imports } = harnais();
    prisma.channelSource.count.mockResolvedValue(MAX_SOURCES_PER_USER);
    await expect(service.link('c1', 'u1', URL_FLUX)).rejects.toThrow('10');
    expect(imports.resolve).not.toHaveBeenCalled();
    // La chaîne elle-même ne compte pas : la relier ailleurs reste possible.
    expect(prisma.channelSource.count).toHaveBeenCalledWith({
      where: { channel: { userId: 'u1' }, channelId: { not: 'c1' } },
    });
  });

  it('refuse un autre compte, et délie pour le titulaire', async () => {
    const { service, prisma, channels } = harnais();
    channels.requireOwned.mockRejectedValue(new ForbiddenException());
    await expect(service.link('c1', 'x', URL_FLUX)).rejects.toThrow();
    await expect(service.unlink('c1', 'x')).rejects.toThrow();
    expect(prisma.channelSource.deleteMany).not.toHaveBeenCalled();
    channels.requireOwned.mockResolvedValue({});
    await service.unlink('c1', 'u1');
    expect(prisma.channelSource.deleteMany).toHaveBeenCalledTimes(1);
  });
});
