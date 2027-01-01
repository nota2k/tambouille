import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

vi.mock('../common/upload.utils', () => ({
  IMAGE_MIME_TYPES: [],
  COVER_MAX_BYTES: 1000,
  r2StorageFor: () => undefined,
  fileFilterFor: () => undefined,
  deleteFromR2: vi.fn(),
}));

import { XMLParser } from 'fast-xml-parser';
import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';
import { FeedsService } from '../feeds/feeds.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlaylistSourceService } from './playlist-source.service';
import { PlaylistSyncService } from './playlist-sync.service';
import {
  PlaylistFeedController,
  PlaylistsController,
  UserPlaylistsController,
} from './playlists.controller';
import { PlaylistsService } from './playlists.service';

const MIX_ID = '7b0f2c1e-3a55-4d0e-9a61-0c5e8f0f4b11';

describe('Les playlists, par leurs routes', () => {
  let client: Client;
  const service = {
    listMine: vi.fn(),
    findOne: vi.fn(),
    findBySlug: vi.fn(),
    listMixes: vi.fn(),
    listByUsername: vi.fn(),
    listFollowedBy: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    addMix: vi.fn(),
    removeMix: vi.fn(),
    moveMix: vi.fn(),
    follow: vi.fn(),
    unfollow: vi.fn(),
  };
  const sources = { link: vi.fn(), unlink: vi.fn() };
  const sync = { refreshPlaylist: vi.fn() };
  const prisma = {
    playlist: { findUnique: vi.fn() },
    playlistItem: { findMany: vi.fn() },
    $queryRaw: vi.fn().mockResolvedValue([]),
  };
  const avant = {
    r2: process.env.R2_PUBLIC_URL,
    front: process.env.FRONTEND_URL,
  };

  beforeAll(async () => {
    process.env.R2_PUBLIC_URL = 'https://cdn.example';
    process.env.FRONTEND_URL = 'https://tambouille.example';
    client = await monterControleurs(
      [PlaylistsController, PlaylistFeedController, UserPlaylistsController],
      [
        FeedsService,
        { provide: PlaylistsService, useValue: service },
        { provide: PlaylistSourceService, useValue: sources },
        { provide: PlaylistSyncService, useValue: sync },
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
    for (const double of [...Object.values(service), ...Object.values(sources)])
      double.mockReset().mockResolvedValue({ id: 'p1' });
    // Une source qui ne répond jamais : aucune réponse ne doit l'attendre.
    sync.refreshPlaylist.mockReset().mockReturnValue(new Promise(() => {}));
  });

  it('se lisent sans compte, et relisent la source sans l’attendre', async () => {
    await client.anonyme('get', '/playlists/by-slug/nota/mixes').expect(200);
    expect(service.findBySlug).toHaveBeenCalledWith('nota', 'mixes', undefined);
    await client.connecte('get', '/playlists/p1').expect(200);
    expect(service.findOne).toHaveBeenCalledWith('p1', USER_ID);
    expect(sync.refreshPlaylist).toHaveBeenCalledTimes(2);

    await client.anonyme('get', '/playlists/p1/mixes?page=2').expect(200);
    expect(service.listMixes).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ page: 2 }),
      undefined,
    );
    await client.anonyme('get', '/users/nota/playlists').expect(200);
    await client.anonyme('get', '/users/nota/followed-playlists').expect(200);
    expect(service.listByUsername).toHaveBeenCalledTimes(1);
    expect(service.listFollowedBy).toHaveBeenCalledTimes(1);
  });

  it('ne prend pas « me » pour un identifiant de playlist', async () => {
    await client.connecte('get', `/playlists/me?mixId=${MIX_ID}`).expect(200);
    expect(service.listMine).toHaveBeenCalledWith(USER_ID, MIX_ID);
    expect(service.findOne).not.toHaveBeenCalled();
    await client.connecte('get', '/playlists/me?mixId=1').expect(400);
  });

  it.each([
    ['get', '/playlists/me'],
    ['post', '/playlists'],
    ['patch', '/playlists/p1'],
    ['delete', '/playlists/p1'],
    ['post', '/playlists/p1/mixes'],
    ['delete', '/playlists/p1/mixes/m1'],
    ['put', '/playlists/p1/mixes/m1/position'],
    ['post', '/playlists/p1/follow'],
    ['delete', '/playlists/p1/follow'],
    ['put', '/playlists/p1/source'],
    ['delete', '/playlists/p1/source'],
  ] as const)('%s %s demande une session', async (methode, url) => {
    await client.anonyme(methode, url).expect(401);
  });

  it('agissent au nom de la session', async () => {
    // Le menu « Ajouter à une playlist » envoie du JSON, le formulaire du
    // multipart.
    await client
      .connecte('post', '/playlists')
      .send({ title: ' Nuits ' })
      .expect(201);
    await client
      .connecte('post', '/playlists')
      .field('title', 'Nuits')
      .field('order', 'date')
      .expect(201);
    expect(service.create.mock.calls).toEqual([
      [USER_ID, { title: 'Nuits' }, undefined],
      [USER_ID, { title: 'Nuits', order: 'date' }, undefined],
    ]);
    await client.connecte('patch', '/playlists/p1').send({}).expect(200);
    await client.connecte('delete', '/playlists/p1').expect(204);
    await client
      .connecte('post', '/playlists/p1/mixes')
      .send({ mixId: MIX_ID })
      .expect(204);
    expect(service.addMix).toHaveBeenCalledWith('p1', USER_ID, MIX_ID);
    await client.connecte('delete', '/playlists/p1/mixes/m1').expect(204);
    for (const before of [MIX_ID, null]) {
      await client
        .connecte('put', '/playlists/p1/mixes/m1/position')
        .send({ before })
        .expect(204);
      expect(service.moveMix).toHaveBeenLastCalledWith(
        'p1',
        USER_ID,
        'm1',
        before,
      );
    }
    await client.connecte('post', '/playlists/p1/follow').expect(204);
    await client.connecte('delete', '/playlists/p1/follow').expect(204);
    await client
      .connecte('put', '/playlists/p1/source')
      .send({ url: 'https://radio.test/rss' })
      .expect(204);
    expect(sources.link).toHaveBeenCalledWith(
      'p1',
      USER_ID,
      'https://radio.test/rss',
    );
    await client.connecte('delete', '/playlists/p1/source').expect(204);
  });

  it.each([
    ['post', '/playlists', { title: ' ' }],
    ['patch', '/playlists/p1', { order: 'plays' }],
    ['put', '/playlists/p1/mixes/m1/position', {}],
    ['put', '/playlists/p1/source', { url: 'http://radio.test/rss' }],
    ['put', '/playlists/p1/source', { url: 'javascript:alert(1)' }],
  ] as const)('%s %s refuse %j', async (methode, url, corps) => {
    await client.connecte(methode, url).send(corps).expect(400);
  });

  describe('le flux', () => {
    const mix = (id: string, position: number) => ({
      position,
      mix: {
        id,
        slug: id,
        user: { username: 'pierrot' },
        title: id,
        description: null,
        coverUrl: null,
        durationSec: null,
        createdAt: new Date('2026-12-31T00:00:00Z'),
        publishedAt: new Date('2015-03-01T00:00:00Z'),
        audioUrl: 'audio/a.mp3',
        sourceType: null,
        sourceRef: null,
      },
    });
    const PLAYLIST = {
      id: 'p1',
      title: 'Nuits blanches',
      slug: 'nuits-blanches',
      description: null,
      coverUrl: 'covers/c.webp',
      user: { username: 'pierrot', displayName: 'Pierrot' },
    };
    const lire = async (url: string) => {
      const { text } = await client.anonyme('get', url).expect(200);
      const { channel } = (
        new XMLParser({ isArray: (nom) => nom === 'item' }).parse(text) as {
          rss: {
            channel: {
              title: string;
              link: string;
              item: { title: string; pubDate: string }[];
            };
          };
        }
      ).rss;
      return { text, channel };
    };

    // `/channels` : l'adresse qu'avaient les chaînes, et leurs abonnés.
    it.each(['/playlists/p1/rss', '/channels/p1/rss'])(
      'par date, %s est daté de la parution',
      async (url) => {
        prisma.playlist.findUnique.mockResolvedValue({
          ...PLAYLIST,
          order: 'date',
        });
        prisma.playlistItem.findMany.mockResolvedValue([mix('m51', 50)]);
        const { text, channel } = await lire(url);
        expect(prisma.playlistItem.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            orderBy: [{ mix: { publishedAt: 'desc' } }, { mixId: 'desc' }],
            take: 50,
          }),
        );
        expect(channel).toMatchObject({
          title: 'Nuits blanches',
          link: 'https://tambouille.example/playlists/pierrot/nuits-blanches',
          item: [{ pubDate: 'Sun, 01 Mar 2015 00:00:00 GMT' }],
        });
        expect(text).toContain('https://cdn.example/covers/c.webp');
        expect(sync.refreshPlaylist).toHaveBeenCalledWith('p1');
      },
    );

    it('à la main, garde les derniers ajouts, dans l’ordre de la playlist', async () => {
      prisma.playlist.findUnique.mockResolvedValue({
        ...PLAYLIST,
        order: 'manual',
      });
      prisma.playlistItem.findMany.mockResolvedValue([
        mix('ajouté-hier', 0),
        mix('ajouté-avant', 3),
        mix('le-premier', 1),
      ]);
      const { channel } = await lire('/playlists/p1/rss');
      expect(prisma.playlistItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ addedAt: 'desc' }, { position: 'desc' }],
        }),
      );
      expect(channel.item.map(({ title }) => title)).toEqual([
        'ajouté-hier',
        'le-premier',
        'ajouté-avant',
      ]);
      expect(channel.item[0].pubDate).toContain('31 Dec 2026');
    });

    it('répond 404 pour une playlist inconnue', async () => {
      prisma.playlist.findUnique.mockResolvedValue(null);
      await client.anonyme('get', '/playlists/x/rss').expect(404);
      expect(sync.refreshPlaylist).not.toHaveBeenCalled();
    });
  });
});
