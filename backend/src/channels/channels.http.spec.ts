jest.mock('../common/upload.utils', () => ({
  IMAGE_MIME_TYPES: [],
  COVER_MAX_BYTES: 1000,
  r2StorageFor: () => undefined,
  fileFilterFor: () => undefined,
  deleteFromR2: jest.fn(),
}));

import { XMLParser } from 'fast-xml-parser';
import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';
import { FeedsService } from '../feeds/feeds.service';
import { PrismaService } from '../prisma/prisma.service';
import { ChannelSourceService } from './channel-source.service';
import { ChannelSyncService } from './channel-sync.service';
import {
  ChannelsController,
  UserChannelsController,
} from './channels.controller';
import { ChannelsService } from './channels.service';

describe('ChannelsController, par ses routes', () => {
  let client: Client;
  const channels = {
    create: jest.fn(),
    findBySlug: jest.fn(),
    listMixes: jest.fn(),
    listMine: jest.fn(),
    listByUsername: jest.fn(),
    listFollowedBy: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    follow: jest.fn(),
    unfollow: jest.fn(),
  };
  const sources = { link: jest.fn(), unlink: jest.fn() };
  const sync = { refreshChannel: jest.fn() };
  const prisma = {
    channel: { findUnique: jest.fn() },
    mix: { findMany: jest.fn() },
  };
  const avant = {
    r2: process.env.R2_PUBLIC_URL,
    front: process.env.FRONTEND_URL,
  };

  beforeAll(async () => {
    process.env.R2_PUBLIC_URL = 'https://cdn.example';
    process.env.FRONTEND_URL = 'https://tambouille.example';
    client = await monterControleurs(
      [ChannelsController, UserChannelsController],
      [
        FeedsService,
        { provide: ChannelsService, useValue: channels },
        { provide: ChannelSourceService, useValue: sources },
        { provide: ChannelSyncService, useValue: sync },
        { provide: PrismaService, useValue: prisma },
      ],
    );
  });
  afterAll(async () => {
    await client.fermer();
    if (avant.r2 === undefined) delete process.env.R2_PUBLIC_URL;
    else process.env.R2_PUBLIC_URL = avant.r2;
    if (avant.front === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = avant.front;
  });
  beforeEach(() => {
    for (const double of [
      ...Object.values(channels),
      ...Object.values(sources),
    ])
      double.mockReset().mockResolvedValue({ id: 'c1' });
    // Une source qui ne répond jamais : aucune réponse ne doit l'attendre.
    sync.refreshChannel.mockReset().mockReturnValue(new Promise(() => {}));
  });

  it('se lit sans compte, et relit la source sans l’attendre', async () => {
    await client.anonyme('get', '/channels/by-slug/nota/mixes').expect(200);
    expect(channels.findBySlug).toHaveBeenCalledWith(
      'nota',
      'mixes',
      undefined,
    );
    expect(sync.refreshChannel).toHaveBeenCalledWith('c1');
    await client.anonyme('get', '/channels/c1/mixes?page=2').expect(200);
    await client.anonyme('get', '/users/nota/channels').expect(200);
    await client.anonyme('get', '/users/nota/followed-channels').expect(200);
    expect(channels.listMixes).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ page: 2 }),
      undefined,
    );
  });

  it.each([
    ['get', '/channels/me'],
    ['post', '/channels'],
    ['patch', '/channels/c1'],
    ['delete', '/channels/c1'],
    ['post', '/channels/c1/follow'],
    ['delete', '/channels/c1/follow'],
    ['put', '/channels/c1/source'],
    ['delete', '/channels/c1/source'],
  ] as const)('%s %s demande une session', async (methode, url) => {
    await client.anonyme(methode, url).expect(401);
  });

  it('agit au nom de la session', async () => {
    await client.connecte('get', '/channels/me').expect(200);
    await client
      .connecte('post', '/channels')
      .field('title', ' Nuits ')
      .expect(201);
    expect(channels.create).toHaveBeenCalledWith(
      USER_ID,
      { title: 'Nuits' },
      undefined,
    );
    await client.connecte('patch', '/channels/c1').send({}).expect(200);
    await client.connecte('delete', '/channels/c1').expect(204);
    await client.connecte('post', '/channels/c1/follow').expect(204);
    await client.connecte('delete', '/channels/c1/follow').expect(204);
    await client
      .connecte('put', '/channels/c1/source')
      .send({ url: 'https://radio.test/rss' })
      .expect(204);
    expect(sources.link).toHaveBeenCalledWith(
      'c1',
      USER_ID,
      'https://radio.test/rss',
    );
    await client.connecte('delete', '/channels/c1/source').expect(204);
  });

  it('refuse un titre vide et une source qui n’est pas en https', async () => {
    await client.connecte('post', '/channels').send({ title: ' ' }).expect(400);
    for (const url of ['http://radio.test/rss', 'javascript:alert(1)', '']) {
      await client
        .connecte('put', '/channels/c1/source')
        .send({ url })
        .expect(400);
    }
    expect(sources.link).not.toHaveBeenCalled();
  });

  describe('le flux', () => {
    it('sort du plus récemment paru, daté de sa parution', async () => {
      prisma.channel.findUnique.mockResolvedValue({
        title: 'Nuits blanches',
        slug: 'nuits-blanches',
        description: null,
        coverUrl: 'covers/c.webp',
        mixes: [],
        user: { username: 'pierrot', displayName: 'Pierrot' },
      });
      prisma.mix.findMany.mockResolvedValue([
        {
          id: 'm51',
          title: '51',
          description: null,
          coverUrl: null,
          durationSec: null,
          createdAt: new Date('2026-12-31T00:00:00Z'),
          publishedAt: new Date('2015-03-01T00:00:00Z'),
          audioUrl: 'audio/a.mp3',
          sourceType: null,
          sourceRef: null,
        },
      ]);
      const { text } = await client
        .anonyme('get', '/channels/c1/rss')
        .expect(200);
      expect(prisma.mix.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { channelId: 'c1' },
          orderBy: { publishedAt: 'desc' },
          take: 50,
        }),
      );
      const { channel } = (
        new XMLParser().parse(text) as {
          rss: { channel: Record<string, unknown> & { item: object } };
        }
      ).rss;
      expect(channel).toMatchObject({
        title: 'Nuits blanches',
        link: 'https://tambouille.example/chaines/pierrot/nuits-blanches',
        item: { pubDate: 'Sun, 01 Mar 2015 00:00:00 GMT' },
      });
      expect(text).toContain('https://cdn.example/covers/c.webp');
      expect(sync.refreshChannel).toHaveBeenCalledWith('c1');
    });

    it('répond 404 pour une chaîne inconnue', async () => {
      prisma.channel.findUnique.mockResolvedValue(null);
      await client.anonyme('get', '/channels/x/rss').expect(404);
      expect(sync.refreshChannel).not.toHaveBeenCalled();
    });
  });
});
