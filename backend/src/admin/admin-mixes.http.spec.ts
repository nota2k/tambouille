import { Logger } from '@nestjs/common';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

/** Les fichiers que multer a rangés, pendant le test en cours. */
const stored = vi.hoisted(() => [] as string[]);

// Un rangement de fortune, sans R2 : il dit si un envoi a été gardé.
vi.mock('../common/upload.utils', () => ({
  IMAGE_MIME_TYPES: [],
  COVER_MAX_BYTES: 1024,
  fileFilterFor: () => undefined,
  r2StorageFor: () => ({
    _handleFile: (
      _req: unknown,
      file: { stream: NodeJS.ReadableStream },
      done: (error: null, info: { key: string }) => void,
    ) => {
      file.stream.resume();
      file.stream.on('end', () => {
        stored.push('covers/neuve.webp');
        done(null, { key: 'covers/neuve.webp' });
      });
    },
    _removeFile: (_req: unknown, _file: unknown, done: (e: null) => void) =>
      done(null),
  }),
  deleteFromR2: vi.fn(),
}));

import { storedFilesOn } from '../../test/memory-file-store';
import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';
import { ImportsService } from '../imports/imports.service';
import { CoverImportService } from '../mixes/cover-import.service';
import { MixSourceService } from '../mixes/mix-source.service';
import { MixesService } from '../mixes/mixes.service';
import { PrismaService } from '../prisma/prisma.service';
import { StoredFilesService } from '../stored-files/stored-files.service';
import { AdminMixesController } from './admin-mixes.controller';
import { ADMIN_MIX_SELECT, AdminMixesService } from './admin-mixes.service';

const routes = [
  ['get', '/admin/mixes'],
  ['get', '/admin/mixes/m1'],
  ['patch', '/admin/mixes/m1'],
  ['post', '/admin/mixes/m1/source'],
  ['delete', '/admin/mixes/m1'],
] as const;

const PAGE = 'https://www.ouiedire.net/emission/x';
const mix = (changes: Record<string, unknown> = {}) => ({
  id: 'm1',
  title: 'Sous la neige',
  userId: 'autre',
  user: { id: 'autre', username: 'pierrot' },
  audioUrl: null,
  coverUrl: null,
  sourceType: 'remote',
  sourceRef: 'https://example.org/a.mp3',
  sourcePageUrl: PAGE,
  tracklist: [],
  _count: { favorites: 2, comments: 0 },
  ...changes,
});

describe('Les mix, par les routes d’administration', () => {
  let client: Client;
  const prisma = {
    mix: {
      findMany: vi.fn(),
      count: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    fourneeMix: { findMany: vi.fn() },
    deletedSource: { upsert: vi.fn() },
    user: { findUnique: vi.fn(), findMany: vi.fn() },
    playlist: { findMany: vi.fn() },
  };
  const coverImport = { resolveCoverUrl: vi.fn() };
  const imports = { refetch: vi.fn() };
  const writes = [
    prisma.mix.update,
    prisma.mix.delete,
    prisma.deletedSource.upsert,
  ];
  let log: ReturnType<typeof vi.spyOn>;

  beforeAll(async () => {
    client = await monterControleurs(
      [AdminMixesController],
      [
        AdminMixesService,
        MixesService,
        MixSourceService,
        { provide: StoredFilesService, useValue: storedFilesOn(prisma) },
        { provide: CoverImportService, useValue: coverImport },
        { provide: ImportsService, useValue: imports },
        { provide: PrismaService, useValue: prisma },
      ],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    vi.resetAllMocks();
    stored.length = 0;
    log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    prisma.user.findUnique.mockResolvedValue({ isAdmin: true });
    prisma.mix.findMany.mockResolvedValue([]);
    prisma.mix.count.mockResolvedValue(0);
    prisma.mix.findUnique.mockResolvedValue(mix());
    prisma.mix.update.mockResolvedValue(mix());
    prisma.mix.delete.mockResolvedValue(mix());
    prisma.fourneeMix.findMany.mockResolvedValue([]);
    coverImport.resolveCoverUrl.mockImplementation((key?: string) =>
      Promise.resolve(key),
    );
  });

  it.each(routes)('%s %s répond 401 sans session', async (method, url) => {
    await client.anonyme(method, url).expect(401);
    for (const write of writes) expect(write).not.toHaveBeenCalled();
  });

  it.each(routes)('%s %s répond 403 sans le droit', async (method, url) => {
    prisma.user.findUnique.mockResolvedValue({ isAdmin: false });
    await client
      .connecte(method, url)
      .expect(403)
      .expect(({ body }) =>
        expect(body).toMatchObject({ code: 'admin_required' }),
      );
    for (const write of writes) expect(write).not.toHaveBeenCalled();
  });

  it('ne range aucun fichier pour un appel refusé', async () => {
    const send = (request: ReturnType<Client['anonyme']>) =>
      request.attach('cover', Buffer.from('image'), 'a.png');

    await send(client.anonyme('patch', '/admin/mixes/m1')).expect(401);
    prisma.user.findUnique.mockResolvedValue({ isAdmin: false });
    await send(client.connecte('patch', '/admin/mixes/m1')).expect(403);

    expect(stored).toEqual([]);
  });

  it('enregistre la pochette envoyée par un administrateur', async () => {
    await client
      .connecte('patch', '/admin/mixes/m1')
      .attach('cover', Buffer.from('image'), 'a.png')
      .expect(200);

    expect(stored).toEqual(['covers/neuve.webp']);
    expect(prisma.mix.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { coverUrl: 'covers/neuve.webp' } }),
    );
  });

  it('liste les mix, vingt-cinq par page, le plus récent en tête', async () => {
    prisma.mix.findMany.mockResolvedValue([{ id: 'm1' }]);
    prisma.mix.count.mockResolvedValue(26);

    await client.connecte('get', '/admin/mixes?page=2').expect(200, {
      items: [{ id: 'm1' }],
      total: 26,
      page: 2,
      limit: 25,
      totalPages: 2,
    });

    expect(prisma.mix.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
        select: ADMIN_MIX_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: 25,
        take: 25,
      }),
    );
  });

  it('cherche par titre ou artiste, et filtre titulaire et pochette', async () => {
    await client
      .connecte('get', '/admin/mixes?q=Neige&userId=autre&cover=none')
      .expect(200);

    const where = {
      OR: [
        { title: { contains: 'Neige', mode: 'insensitive' } },
        { artist: { contains: 'Neige', mode: 'insensitive' } },
      ],
      userId: 'autre',
      coverUrl: null,
    };
    expect(prisma.mix.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(prisma.mix.count).toHaveBeenCalledWith({ where });
  });

  it.each([
    ['recent', { createdAt: 'desc' }],
    ['title', { title: 'asc' }],
    ['plays', { playsCount: 'desc' }],
  ])('trie par %s, puis par identifiant', async (sort, first) => {
    await client.connecte('get', `/admin/mixes?sort=${sort}`).expect(200);
    expect(prisma.mix.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [first, { id: 'asc' }] }),
    );
  });

  it.each([
    'sort=hasard',
    'cover=all',
    'page=0',
    'limit=100',
    `q=${'a'.repeat(101)}`,
    'q=a%00b',
    `userId=${'a'.repeat(101)}`,
    'userId=a%00b',
  ])('refuse la liste avec ?%s', async (parameter) => {
    await client.connecte('get', `/admin/mixes?${parameter}`).expect(400);
    expect(prisma.mix.findMany).not.toHaveBeenCalled();
  });

  it('rend un mix avec ses fournées, brouillons compris, triées', async () => {
    prisma.fourneeMix.findMany.mockResolvedValue([
      { fournee: { number: 21 } },
      { fournee: { number: 3 } },
    ]);

    await client
      .connecte('get', '/admin/mixes/m1')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          id: 'm1',
          favoritesCount: 2,
          fournees: [3, 21],
        }),
      );
    // Aucun filtre sur l'état : un brouillon compte.
    expect(prisma.fourneeMix.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { mixId: 'm1' } }),
    );
  });

  it('répond 404 pour un mix absent', async () => {
    prisma.mix.findUnique.mockResolvedValue(null);
    await client.connecte('get', '/admin/mixes/m1').expect(404);
    await client.connecte('post', '/admin/mixes/m1/source').expect(404);
    await client.connecte('delete', '/admin/mixes/m1').expect(404);
    expect(log).not.toHaveBeenCalled();
  });

  it('répond 404 à une modification avant tout téléchargement', async () => {
    prisma.mix.findUnique.mockResolvedValue(null);
    await client
      .connecte('patch', '/admin/mixes/m1')
      .send({ coverSourceUrl: 'https://example.org/p.jpg' })
      .expect(404);
    expect(coverImport.resolveCoverUrl).not.toHaveBeenCalled();
  });

  it('modifie le mix d’un autre, et dit si la pochette manque', async () => {
    await client
      .connecte('patch', '/admin/mixes/m1')
      .send({
        title: 'Corrigé',
        coverSourceUrl: 'https://example.org/p.jpg',
      })
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          id: 'm1',
          fournees: [],
          pochetteNonImportee: true,
        }),
      );
    expect(prisma.mix.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { title: 'Corrigé' } }),
    );
  });

  it.each(['userId', 'slug'])('refuse de changer %s', async (field) => {
    await client
      .connecte('patch', '/admin/mixes/m1')
      .send({ [field]: 'x' })
      .expect(400);
    expect(prisma.mix.update).not.toHaveBeenCalled();
  });

  it('relit la source du mix d’un autre', async () => {
    imports.refetch.mockResolvedValue({
      sourceRef: 'https://example.org/b.mp3',
    });
    await client.connecte('post', '/admin/mixes/m1/source').expect(200, {
      sourceRef: 'https://example.org/b.mp3',
      autreFichier: true,
    });
    expect(imports.refetch).toHaveBeenCalledWith(
      PAGE,
      'https://example.org/a.mp3',
    );
  });

  it.each([
    ['son nom d’utilisateur', 'pierrot', 'pierrot'],
    ['son identifiant, sans nom', null, 'autre'],
  ])('journalise la suppression, titulaire : %s', async (_l, name, owner) => {
    prisma.mix.findUnique.mockResolvedValue(mix({ user: { username: name } }));

    await client.connecte('delete', '/admin/mixes/m1').expect(204);

    expect(log).toHaveBeenCalledWith(
      `suppression admin=${USER_ID} nature=mix id=m1 titulaire=${owner}`,
    );
    // Au nom du titulaire, sans quoi le forum recréerait le mix.
    expect(prisma.deletedSource.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { userId: 'autre', sourcePageUrl: PAGE },
      }),
    );
  });

  it('ne journalise rien quand la suppression échoue', async () => {
    prisma.mix.delete.mockRejectedValue(new Error('base'));
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await client.connecte('delete', '/admin/mixes/m1').expect(500);

    expect(log).not.toHaveBeenCalled();
  });
});
