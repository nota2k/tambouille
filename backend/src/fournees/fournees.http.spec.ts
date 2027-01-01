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

// `buildMixInclude` vient de `mixes.service`, qui tire les envois de fichiers.
vi.mock('../common/upload.utils', () => ({ deleteFromR2: vi.fn() }));

import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';
import { AdminGuard } from '../auth/guards/admin.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AdminFourneesController } from './admin-fournees.controller';
import { FourneesController } from './fournees.controller';
import { FourneesService } from './fournees.service';

const mixIds = ['a', 'b', 'c', 'd'];
const row = (changes: Record<string, unknown> = {}) => ({
  id: 'f1',
  number: 21,
  layout: 'large',
  title: 'Sous la neige',
  period: 'Tout janvier',
  color: '#2D5FA8',
  inverted: false,
  curator: 'nelly',
  intro: 'Quatre mix.',
  startsOn: new Date('2027-01-04T00:00:00Z'),
  endsOn: new Date('2027-01-31T00:00:00Z'),
  status: 'draft',
  createdAt: new Date(),
  updatedAt: new Date(),
  mixes: mixIds.map((id) => ({
    mix: { id, _count: { favorites: 1, comments: 0 } },
  })),
  ...changes,
});
const empty = { title: '', startsOn: null, mixes: [] };

const routes = [
  ['get', '/admin/fournees'],
  ['post', '/admin/fournees'],
  ['get', '/admin/fournees/f1'],
  ['patch', '/admin/fournees/f1'],
  ['delete', '/admin/fournees/f1'],
  ['post', '/admin/fournees/f1/publish'],
  ['post', '/admin/fournees/f1/pause'],
] as const;

describe('Fournées, par leurs routes', () => {
  let client: Client;
  const prisma = {
    fournee: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    fourneeMix: { deleteMany: vi.fn(), createMany: vi.fn() },
    mix: { count: vi.fn() },
    user: { findUnique: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  const writes = [
    prisma.fournee.create,
    prisma.fournee.update,
    prisma.fourneeMix.deleteMany,
    prisma.fourneeMix.createMany,
  ];
  const messages = (body: unknown) => (body as { message: unknown }).message;
  const stored = (changes: Record<string, unknown> = {}) =>
    prisma.fournee.findUnique.mockResolvedValue(row(changes));

  beforeAll(async () => {
    client = await monterControleurs(
      [FourneesController, AdminFourneesController],
      [
        FourneesService,
        AdminGuard,
        { provide: PrismaService, useValue: prisma },
      ],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.user.findUnique.mockResolvedValue({ isAdmin: true });
    prisma.$transaction.mockImplementation((work: (tx: unknown) => unknown) =>
      work(prisma),
    );
    // Le verrou des mix cités rend ceux qui existent.
    prisma.$queryRaw.mockImplementation((_sql: unknown, value: unknown) =>
      Array.isArray(value)
        ? (value as string[])
            .filter((id) => id !== 'parti')
            .map((id) => ({ id }))
        : [],
    );
    prisma.mix.count.mockImplementation(
      ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.filter((id) => id !== 'parti').length,
    );
    prisma.fournee.create.mockResolvedValue(row());
    prisma.fournee.update.mockResolvedValue(row());
    prisma.fournee.deleteMany.mockResolvedValue({ count: 1 });
    stored();
  });

  it.each(routes)('%s %s répond 401 sans session', async (method, url) => {
    await client.anonyme(method, url).expect(401);
  });

  it.each(routes)('%s %s répond 403 sans le droit', async (method, url) => {
    prisma.user.findUnique.mockResolvedValue({ isAdmin: false });
    await client.connecte(method, url).expect(403);
  });

  it('liste les fournées, la plus récente en tête, avec leurs mix', async () => {
    prisma.fournee.findMany.mockResolvedValue([row()]);
    const response = await client
      .connecte('get', '/admin/fournees')
      .expect(200);
    expect(prisma.fournee.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { number: 'desc' } }),
    );
    const [fournee] = (response.body as { items: Record<string, unknown>[] })
      .items;
    expect(Object.keys(fournee).sort()).toEqual([
      'color',
      'curator',
      'endsOn',
      'id',
      'intro',
      'inverted',
      'layout',
      'mixes',
      'number',
      'period',
      'startsOn',
      'status',
      'title',
    ]);
    expect(fournee).toMatchObject({
      startsOn: '2027-01-04',
      endsOn: '2027-01-31',
      mixes: [{ id: 'a', favoritesCount: 1 }, {}, {}, {}],
    });
  });

  it('crée un brouillon avec son seul numéro', async () => {
    await client
      .connecte('post', '/admin/fournees')
      .send({ number: 21 })
      .expect(201);
    expect(prisma.fournee.create.mock.calls[0][0]).toMatchObject({
      data: { number: 21, mixes: { create: [] } },
    });
  });

  it('écrit les jours sans décalage et les mix dans l’ordre', async () => {
    await client
      .connecte('post', '/admin/fournees')
      .send({ number: 21, startsOn: '2027-01-04', mixIds: ['b', 'a'] })
      .expect(201);
    expect(prisma.fournee.create.mock.calls[0][0]).toMatchObject({
      data: {
        startsOn: new Date('2027-01-04T00:00:00Z'),
        mixes: {
          create: [
            { mixId: 'b', position: 0 },
            { mixId: 'a', position: 1 },
          ],
        },
      },
    });
  });

  it.each<[string, object]>([
    ['sans numéro', {}],
    ['au numéro nul', { number: 0 }],
    ['au numéro trop grand', { number: 10000 }],
    ['au numéro à virgule', { number: 2.5 }],
    ['à la couleur nommée', { number: 21, color: 'rouge' }],
    ['au gabarit inconnu', { number: 21, layout: 'carousel' }],
    ['au jour qui n’existe pas', { number: 21, startsOn: '2027-02-31' }],
    ['au mix en double', { number: 21, mixIds: ['a', 'a'] }],
    ['au jour d’avant 2000', { number: 21, endsOn: '0000-01-01' }],
    ['à l’identifiant de mix piégé', { number: 21, mixIds: ['a\u0000'] }],
    [
      'aux onze mix',
      { number: 21, mixIds: Array.from({ length: 11 }, (_, i) => `m${i}`) },
    ],
    ['au titre trop long', { number: 21, title: 'x'.repeat(81) }],
    ['à la période trop longue', { number: 21, period: 'x'.repeat(61) }],
    ['au nom trop long', { number: 21, curator: 'x'.repeat(51) }],
    ['au texte trop long', { number: 21, intro: 'x'.repeat(601) }],
    ['au champ inconnu', { number: 21, status: 'published' }],
  ])('refuse une fournée %s', async (_cas, body) => {
    const response = await client
      .connecte('post', '/admin/fournees')
      .send(body)
      .expect(400);
    expect(messages(response.body)).toEqual(expect.any(Array));
    expect(prisma.fournee.create).not.toHaveBeenCalled();
  });

  it('nomme le champ d’une saisie mal formée', async () => {
    const response = await client
      .connecte('patch', '/admin/fournees/f1')
      .send({ color: 'rouge', mixIds: ['a', 'a'] })
      .expect(400);
    expect(messages(response.body)).toEqual([
      'color : une couleur #RRGGBB',
      "mixIds : un mix ne figure qu'une fois",
    ]);
  });

  it('enregistre un brouillon incomplet', async () => {
    stored(empty);
    await client
      .connecte('patch', '/admin/fournees/f1')
      .send({ title: '' })
      .expect(200);
    // Un champ omis ne change pas, et les mix restent.
    expect(prisma.fournee.update.mock.calls[0][0]).toMatchObject({
      data: { title: '' },
    });
    expect(prisma.fourneeMix.deleteMany).not.toHaveBeenCalled();
  });

  it('remplace les mix quand on les envoie', async () => {
    await client
      .connecte('patch', '/admin/fournees/f1')
      .send({ mixIds: ['d', 'c'], endsOn: null })
      .expect(200);
    expect(prisma.fourneeMix.deleteMany).toHaveBeenCalledWith({
      where: { fourneeId: 'f1' },
    });
    expect(prisma.fourneeMix.createMany).toHaveBeenCalledWith({
      data: [
        { fourneeId: 'f1', mixId: 'd', position: 0 },
        { fourneeId: 'f1', mixId: 'c', position: 1 },
      ],
    });
  });

  it.each(['published', 'paused'])(
    'refuse d’appauvrir une fournée %s, en disant pourquoi',
    async (status) => {
      stored({ status });
      const response = await client
        .connecte('patch', '/admin/fournees/f1')
        .send({ title: ' ', mixIds: ['a'] })
        .expect(400);
      expect(messages(response.body)).toEqual([
        'title : à remplir',
        'mixIds : il faut quatre mix pour ce gabarit',
      ]);
      for (const write of writes) expect(write).not.toHaveBeenCalled();
    },
  );

  it('fige le numéro après la première publication', async () => {
    stored({ status: 'paused' });
    const response = await client
      .connecte('patch', '/admin/fournees/f1')
      .send({ number: 22 })
      .expect(400);
    expect(messages(response.body)).toEqual([
      'number : figé depuis la première publication',
    ]);
    await client
      .connecte('patch', '/admin/fournees/f1')
      .send({ number: 21 })
      .expect(200);
  });

  it('répond 409 pour un numéro déjà pris', async () => {
    prisma.fournee.create.mockRejectedValue({ code: 'P2002' });
    prisma.fournee.update.mockRejectedValue({ code: 'P2002' });
    for (const response of [
      await client.connecte('post', '/admin/fournees').send({ number: 20 }),
      await client.connecte('patch', '/admin/fournees/f1').send({ number: 20 }),
    ]) {
      expect(response.status).toBe(409);
      expect(messages(response.body)).toBe('number : ce numéro est déjà pris');
    }
  });

  it('refuse un mix absent, même disparu pendant l’écriture', async () => {
    const expected = ["mixIds : un des mix n'existe plus"];
    const refused = async (method: 'post' | 'patch', mix: string) => {
      const url = `/admin/fournees${method === 'patch' ? '/f1' : ''}`;
      const response = await client
        .connecte(method, url)
        .send({ number: 21, mixIds: [mix] })
        .expect(400);
      expect(messages(response.body)).toEqual(expected);
    };
    await refused('post', 'parti');
    await refused('patch', 'parti');
    prisma.fournee.create.mockRejectedValue({ code: 'P2003' });
    prisma.fourneeMix.createMany.mockRejectedValue({ code: 'P2003' });
    await refused('post', 'a');
    await refused('patch', 'a');
  });

  it('ne maquille pas une panne', async () => {
    // Nest la journalise : inutile dans la sortie des tests.
    vi.spyOn(Logger.prototype, 'error').mockImplementationOnce(() => undefined);
    prisma.fournee.create.mockRejectedValue(new Error('base'));
    await client
      .connecte('post', '/admin/fournees')
      .send({ number: 21 })
      .expect(500);
  });

  it.each(['draft', 'paused', 'published'])(
    'publie une fournée complète (%s)',
    async (status) => {
      stored({ status });
      await client.connecte('post', '/admin/fournees/f1/publish').expect(200);
      expect(prisma.fournee.update.mock.calls[0][0]).toMatchObject({
        where: { id: 'f1' },
        data: { status: 'published' },
      });
    },
  );

  it('refuse de publier une fournée incomplète', async () => {
    stored(empty);
    const response = await client
      .connecte('post', '/admin/fournees/f1/publish')
      .expect(400);
    expect(messages(response.body)).toEqual([
      'title : à remplir',
      'startsOn : à remplir',
      'mixIds : il faut quatre mix pour ce gabarit',
    ]);
    expect(prisma.fournee.update).not.toHaveBeenCalled();
  });

  it('met en veille sans appliquer de règle', async () => {
    stored({ ...empty, status: 'published' });
    await client.connecte('post', '/admin/fournees/f1/pause').expect(200);
    expect(prisma.fournee.update.mock.calls[0][0]).toMatchObject({
      data: { status: 'paused' },
    });
  });

  it('laisse telle quelle une fournée déjà en veille', async () => {
    stored({ status: 'paused' });
    await client.connecte('post', '/admin/fournees/f1/pause').expect(200);
    expect(prisma.fournee.update).not.toHaveBeenCalled();
  });

  it('ne met pas un brouillon en veille', async () => {
    await client.connecte('post', '/admin/fournees/f1/pause').expect(409);
    expect(prisma.fournee.update).not.toHaveBeenCalled();
  });

  it('ne supprime qu’un brouillon', async () => {
    await client.connecte('delete', '/admin/fournees/f1').expect(204);
    expect(prisma.fournee.deleteMany).toHaveBeenCalledWith({
      where: { id: 'f1', status: 'draft' },
    });
    prisma.fournee.deleteMany.mockResolvedValue({ count: 0 });
    stored({ status: 'published' });
    await client.connecte('delete', '/admin/fournees/f1').expect(409);
  });

  it.each(routes.filter(([, url]) => url.includes('/f1')))(
    '%s %s répond 404 à un identifiant inconnu',
    async (method, url) => {
      prisma.fournee.findUnique.mockResolvedValue(null);
      prisma.fournee.deleteMany.mockResolvedValue({ count: 0 });
      await client.connecte(method, url).expect(404);
    },
  );

  it('sert la fournée du jour à tous, sans son état ni ses dates', async () => {
    prisma.fournee.findFirst.mockResolvedValue(row({ status: 'published' }));
    const response = await client
      .anonyme('get', '/fournees/current')
      .expect(200);
    const { fournee } = response.body as { fournee: Record<string, unknown> };
    expect(Object.keys(fournee).sort()).toEqual([
      'color',
      'curator',
      'intro',
      'inverted',
      'layout',
      'mixes',
      'number',
      'period',
      'title',
    ]);
  });

  it('dit qui regarde, et rend null quand il n’y a rien', async () => {
    prisma.fournee.findFirst.mockResolvedValue(null);
    await client
      .connecte('get', '/fournees/current')
      .expect(200, { fournee: null });
    expect(JSON.stringify(prisma.fournee.findFirst.mock.calls[0][0])).toContain(
      USER_ID,
    );
  });
});
