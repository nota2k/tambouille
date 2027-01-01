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
import { MemoryFileStore, storedFilesOn } from '../../test/memory-file-store';
import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';
import { PrismaService } from '../prisma/prisma.service';
import { StoredFilesService } from '../stored-files/stored-files.service';
import { UsersService } from '../users/users.service';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';

const routes = [
  ['get', '/admin/users'],
  ['get', '/admin/users/u2'],
  ['patch', '/admin/users/u2'],
  ['delete', '/admin/users/u2'],
] as const;

const SECRETS = {
  password: 'hash-secret',
  googleId: 'google-secret',
  keycloakId: 'keycloak-secret',
  incongruesToken: 'jeton-secret',
};

const createdAt = '2026-05-01T10:00:00.000Z';

/** La ligne entière, secrets compris : au code de choisir ce qui sort. */
const account = (changes: Record<string, unknown> = {}) => ({
  id: 'u2',
  username: 'pierrot',
  displayName: 'Pierrot',
  email: 'pierrot@example.org',
  avatarUrl: 'avatars/a.webp',
  coverUrl: 'banners/b.webp',
  bio: 'Des mix.',
  isAdmin: false,
  createdAt: new Date(createdAt),
  _count: { mixes: 3, playlists: 2, comments: 5 },
  ...SECRETS,
  ...changes,
});

const row = {
  id: 'u2',
  username: 'pierrot',
  displayName: 'Pierrot',
  email: 'pierrot@example.org',
  avatarUrl: 'avatars/a.webp',
  isAdmin: false,
  createdAt,
  mixesCount: 3,
};

const ROW_SELECT = {
  id: true,
  username: true,
  displayName: true,
  email: true,
  avatarUrl: true,
  isAdmin: true,
  createdAt: true,
};

describe('Les comptes, par les routes d’administration', () => {
  let client: Client;
  const prisma = {
    user: {
      findMany: vi.fn(),
      count: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    mix: { findMany: vi.fn() },
    playlist: { findMany: vi.fn() },
    comment: { count: vi.fn() },
    fourneeMix: { findMany: vi.fn() },
  };
  const users = { deleteAccount: vi.fn() };
  const store = new MemoryFileStore();
  let log: ReturnType<typeof vi.spyOn>;

  /** La garde et le service lisent la même table : `u1` administre. */
  const accounts = (target: ReturnType<typeof account> | null) =>
    prisma.user.findUnique.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        Promise.resolve(
          where.id === USER_ID
            ? account({ id: USER_ID, isAdmin: true })
            : target,
        ),
    );

  beforeAll(async () => {
    client = await monterControleurs(
      [AdminUsersController],
      [
        AdminUsersService,
        { provide: UsersService, useValue: users },
        {
          provide: StoredFilesService,
          useValue: storedFilesOn(prisma, store),
        },
        { provide: PrismaService, useValue: prisma },
      ],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    vi.resetAllMocks();
    store.put('avatars/a.webp');
    store.put('banners/b.webp');
    log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    accounts(account());
    prisma.user.findMany.mockResolvedValue([account()]);
    prisma.user.count.mockResolvedValue(1);
    prisma.user.update.mockResolvedValue(account());
    prisma.comment.count.mockResolvedValue(9);
    prisma.fourneeMix.findMany.mockResolvedValue([]);
  });

  const expectNoWrite = () => {
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(users.deleteAccount).not.toHaveBeenCalled();
    expect(store.keys()).toEqual(['avatars/a.webp', 'banners/b.webp']);
  };

  it.each(routes)('%s %s répond 401 sans session', async (method, url) => {
    await client.anonyme(method, url).expect(401);
    expectNoWrite();
  });

  it.each(routes)('%s %s répond 403 sans le droit', async (method, url) => {
    prisma.user.findUnique.mockResolvedValue({ isAdmin: false });
    await client
      .connecte(method, url)
      .expect(403)
      .expect(({ body }) =>
        expect(body).toMatchObject({ code: 'admin_required' }),
      );
    expectNoWrite();
  });

  it('liste les comptes, vingt-cinq par page, le plus récent en tête', async () => {
    prisma.user.count.mockResolvedValue(26);

    await client.connecte('get', '/admin/users?page=2').expect(200, {
      items: [row],
      total: 26,
      page: 2,
      limit: 25,
      totalPages: 2,
    });

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: {},
      select: { ...ROW_SELECT, _count: { select: { mixes: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 25,
      take: 25,
    });
  });

  it('cherche par nom d’utilisateur, nom affiché ou adresse', async () => {
    await client.connecte('get', '/admin/users?q=Pier').expect(200);

    const contains = { contains: 'Pier', mode: 'insensitive' };
    const where = {
      OR: [
        { username: contains },
        { displayName: contains },
        { email: contains },
      ],
    };
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(prisma.user.count).toHaveBeenCalledWith({ where });
  });

  it('montre un compte sans nom d’utilisateur', async () => {
    prisma.user.findMany.mockResolvedValue([account({ username: null })]);

    await client
      .connecte('get', '/admin/users')
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ items: [{ ...row, username: null }] }),
      );
  });

  it.each([
    ['recent', { createdAt: 'desc' }],
    ['name', { displayName: 'asc' }],
    ['mixes', { mixes: { _count: 'desc' } }],
  ])('trie par %s, puis par identifiant', async (sort, first) => {
    await client.connecte('get', `/admin/users?sort=${sort}`).expect(200);
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [first, { id: 'asc' }] }),
    );
  });

  it.each([
    'sort=hasard',
    'page=0',
    'limit=100',
    `q=${'a'.repeat(101)}`,
    'q=a%00b',
  ])('refuse la liste avec ?%s', async (parameter) => {
    await client.connecte('get', `/admin/users?${parameter}`).expect(400);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('rend un compte, et ce qui partirait avec lui', async () => {
    prisma.fourneeMix.findMany.mockResolvedValue([
      { fournee: { number: 21 } },
      { fournee: { number: 3 } },
      { fournee: { number: 21 } },
    ]);

    await client.connecte('get', '/admin/users/u2').expect(200, {
      ...row,
      bio: 'Des mix.',
      coverUrl: 'banners/b.webp',
      signIn: ['password', 'google', 'member-card'],
      playlistsCount: 2,
      commentsCount: 5,
      deletion: { mixes: 3, playlists: 2, comments: 9, fournees: [3, 21] },
    });

    // Les siens, ceux posés sur ses mix, et les réponses aux siens.
    expect(prisma.comment.count).toHaveBeenCalledWith({
      where: {
        OR: [
          { userId: 'u2' },
          { mix: { userId: 'u2' } },
          { parent: { userId: 'u2' } },
        ],
      },
    });
    expect(prisma.fourneeMix.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { mix: { userId: 'u2' } } }),
    );
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'u2' },
      select: {
        ...ROW_SELECT,
        bio: true,
        coverUrl: true,
        password: true,
        googleId: true,
        keycloakId: true,
        _count: { select: { mixes: true, playlists: true, comments: true } },
      },
    });
  });

  it.each([
    [{ password: null }, ['google', 'member-card']],
    [{ googleId: null }, ['password', 'member-card']],
    [{ keycloakId: null }, ['password', 'google']],
    [{ password: null, googleId: null, keycloakId: null }, []],
  ])('déduit les moyens de connexion : %o', async (columns, signIn) => {
    accounts(account(columns));
    await client
      .connecte('get', '/admin/users/u2')
      .expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ signIn }));
  });

  it.each([
    ['get', '/admin/users'],
    ['get', '/admin/users/u2'],
    ['patch', '/admin/users/u2'],
  ] as const)('%s %s ne rend aucun secret', async (method, url) => {
    const { text } = await client.connecte(method, url).expect(200);

    expect(text).toContain('pierrot');
    for (const secret of Object.values(SECRETS)) {
      expect(text).not.toContain(secret);
    }
  });

  it('corrige un compte sans nom d’utilisateur, le nom rogné', async () => {
    accounts(account({ username: null }));

    await client
      .connecte('patch', '/admin/users/u2')
      .send({ displayName: `  ${'a'.repeat(50)}  `, bio: 'b'.repeat(280) })
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ id: 'u2', username: null }),
      );

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u2' },
      data: { displayName: 'a'.repeat(50), bio: 'b'.repeat(280) },
      select: { id: true },
    });
    expect(store.keys()).toEqual(['avatars/a.webp', 'banners/b.webp']);
  });

  it.each([
    { isAdmin: true },
    { email: 'x@y.fr' },
    { username: 'autre' },
    { displayName: '   ' },
    { displayName: 'a'.repeat(51) },
    { bio: 'b'.repeat(281) },
    { removeAvatar: false },
    { removeCover: 'true' },
  ])('refuse la modification %o, sans rien écrire', async (body) => {
    await client.connecte('patch', '/admin/users/u2').send(body).expect(400);
    expectNoWrite();
  });

  it.each([
    ['removeAvatar', 'avatarUrl', 'avatars/a.webp', 'banners/b.webp'],
    ['removeCover', 'coverUrl', 'banners/b.webp', 'avatars/a.webp'],
  ])('%s vide la colonne, puis efface le fichier', async (...args) => {
    const [field, column, gone, kept] = args;
    // La base change d'abord : le fichier est encore là quand elle écrit.
    let keysAtWrite: string[] = [];
    prisma.user.update.mockImplementation(() => {
      keysAtWrite = store.keys();
      return Promise.resolve({ id: 'u2' });
    });

    await client
      .connecte('patch', '/admin/users/u2')
      .send({ [field]: true })
      .expect(200);

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { [column]: null } }),
    );
    expect(keysAtWrite).toContain(gone);
    expect(store.keys()).toEqual([kept]);
  });

  it('garde le fichier quand l’écriture échoue', async () => {
    prisma.user.update.mockRejectedValue(new Error('base'));
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await client
      .connecte('patch', '/admin/users/u2')
      .send({ removeAvatar: true })
      .expect(500);

    expect(store.keys()).toContain('avatars/a.webp');
  });

  it.each([
    ['d’un autre administrateur', 'u2'],
    ['de son propre compte', USER_ID],
  ])('refuse la suppression %s, sans code', async (_label, id) => {
    accounts(account({ isAdmin: true }));

    await client.connecte('delete', `/admin/users/${id}`).expect(403, {
      statusCode: 403,
      error: 'Forbidden',
      message: "Un compte administrateur ne se supprime pas d'ici",
    });

    expectNoWrite();
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ['son nom d’utilisateur', 'pierrot', 'pierrot'],
    ['son identifiant, sans nom', null, 'u2'],
  ])('supprime un compte, journalisé sous %s', async (_l, username, owner) => {
    accounts(account({ username }));

    await client.connecte('delete', '/admin/users/u2').expect(204);

    expect(users.deleteAccount).toHaveBeenCalledExactlyOnceWith('u2');
    // Une seule ligne, et entière : aucune adresse ne peut s'y glisser.
    expect(log).toHaveBeenCalledExactlyOnceWith(
      `suppression admin=${USER_ID} nature=compte id=u2 titulaire=${owner}`,
    );
  });

  it('ne journalise rien quand la suppression échoue', async () => {
    users.deleteAccount.mockRejectedValue(new Error('base'));
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    await client.connecte('delete', '/admin/users/u2').expect(500);

    expect(log).not.toHaveBeenCalled();
  });

  it('répond 404 pour un compte absent', async () => {
    accounts(null);

    await client.connecte('get', '/admin/users/u2').expect(404);
    await client
      .connecte('patch', '/admin/users/u2')
      .send({ removeAvatar: true })
      .expect(404);
    await client.connecte('delete', '/admin/users/u2').expect(404);

    expectNoWrite();
    expect(log).not.toHaveBeenCalled();
  });
});
