import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { MixesService, filtreDeMix, toMixResponse } from './mixes.service';
import { assertExactlyOneAudioSource } from './mix-entry';
import { PrismaService } from '../prisma/prisma.service';
import { MemoryFileStore, storedFilesOn } from '../../test/memory-file-store';
import { CoverImportService } from './cover-import.service';
import type { MixImport } from '../imports/source-importer';
import { callArg } from '../../test/mock-calls';

/** `createFromImport` ne touche jamais R2 lui-même : la résolution de
 *  pochette est déléguée, donc simulée ici sans vrai fetch. */
function createCoverImportMock() {
  return { resolveCoverUrl: vi.fn().mockResolvedValue(undefined) };
}

/**
 * Prisma is mocked: these cover the service's own rule — that a mix carries
 * exactly one audio source, either an R2 object key or a sourceType/sourceRef
 * pair — not the database itself. Prisma cannot express the rule, so it lives
 * here and is tested here.
 */
function createPrismaMock() {
  return {
    mix: {
      findUnique: vi.fn(),
      // `create` interroge les slugs déjà pris du compte avant d'en choisir un.
      // Sans valeur par défaut, chaque test de création devrait s'en occuper
      // alors qu'aucun ne parle de slug : `null` veut dire « la place est libre ».
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    favorite: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    playHistory: {
      upsert: vi.fn(),
      updateMany: vi.fn(),
      findMany: vi.fn(),
      groupBy: vi.fn(),
    },
    follow: {
      findMany: vi.fn(),
    },
    playlist: { findUnique: vi.fn(), findMany: vi.fn() },
    playlistItem: { findFirst: vi.fn().mockResolvedValue(null) },
    $queryRaw: vi.fn(),
    deletedSource: {
      upsert: vi.fn(),
    },
  };
}

/** Ce que ces tests relisent d'une requête `mix.findMany`. */
interface FindManyArgs {
  where: Record<string, unknown>;
  select?: unknown;
  orderBy?: unknown;
  take?: number;
}

const USER_ID = 'user-id';
const MIX_ID = 'mix-id';
const SOURCE_TYPE = 'mixcloud';
const SOURCE_REF = '/Notamusic/vorwerk-7-passages-pas-sages/';
const AUDIO_KEY = 'audio/1234-abcd.mp3';

/** What `create`/`update` return through `buildMixInclude`, so `toMixResponse` has something to flatten. */
function mixRow(overrides: Record<string, unknown> = {}) {
  return {
    id: MIX_ID,
    title: 'A mix',
    audioUrl: null,
    sourceType: null,
    sourceRef: null,
    userId: USER_ID,
    user: {
      id: USER_ID,
      username: 'nota',
      displayName: 'Nota',
      avatarUrl: null,
    },
    tracklist: [],
    _count: { favorites: 0, comments: 0 },
    favorites: [],
    ...overrides,
  };
}

describe('MixesService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let coverImport: ReturnType<typeof createCoverImportMock>;
  let service: MixesService;

  beforeEach(() => {
    prisma = createPrismaMock();
    coverImport = createCoverImportMock();
    service = new MixesService(
      prisma as unknown as PrismaService,
      coverImport as unknown as CoverImportService,
      storedFilesOn(prisma),
    );
    prisma.mix.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve(mixRow(data)),
    );
    prisma.mix.update.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve(mixRow(data)),
    );
  });

  describe('create — exactly one audio source', () => {
    it('accepts an uploaded audio file and stores no remote source', async () => {
      const result = await service.create(
        USER_ID,
        { title: 'A mix' },
        { audioUrl: AUDIO_KEY },
      );

      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            audioUrl: AUDIO_KEY,
            sourceType: null,
            sourceRef: null,
          }) as unknown,
        }),
      );
      expect(result.audioUrl).toBe(AUDIO_KEY);
    });

    it('accepts a remote source with no audio file, and stores no audio key', async () => {
      const result = await service.create(
        USER_ID,
        { title: 'A mix', sourceType: SOURCE_TYPE, sourceRef: SOURCE_REF },
        {},
      );

      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            audioUrl: null,
            sourceType: SOURCE_TYPE,
            sourceRef: SOURCE_REF,
          }) as unknown,
        }),
      );
      expect(result).toMatchObject({
        sourceType: SOURCE_TYPE,
        sourceRef: SOURCE_REF,
      });
    });

    it('rejects a mix with neither source, naming both possibilities', async () => {
      await expect(
        service.create(USER_ID, { title: 'A mix' }, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.create(USER_ID, { title: 'A mix' }, {}),
      ).rejects.toThrow(
        'A mix must have either an audio file or a remote source',
      );
      expect(prisma.mix.create).not.toHaveBeenCalled();
    });

    it('rejects a mix with both sources, saying it cannot have both', async () => {
      const both = () =>
        service.create(
          USER_ID,
          { title: 'A mix', sourceType: SOURCE_TYPE, sourceRef: SOURCE_REF },
          { audioUrl: AUDIO_KEY },
        );

      await expect(both()).rejects.toBeInstanceOf(BadRequestException);
      await expect(both()).rejects.toThrow(
        'A mix cannot have both an audio file and a remote source',
      );
      expect(prisma.mix.create).not.toHaveBeenCalled();
    });

    it('treats an empty sourceType/sourceRef as absent rather than as a source', async () => {
      await expect(
        service.create(
          USER_ID,
          { title: 'A mix', sourceType: '' as never, sourceRef: '' },
          {},
        ),
      ).rejects.toThrow(
        'A mix must have either an audio file or a remote source',
      );
      expect(prisma.mix.create).not.toHaveBeenCalled();
    });

    it('rejects half a pair: a sourceType with no sourceRef', async () => {
      await expect(
        service.create(
          USER_ID,
          { title: 'A mix', sourceType: SOURCE_TYPE },
          {},
        ),
      ).rejects.toThrow('A remote source needs both sourceType and sourceRef');
      expect(prisma.mix.create).not.toHaveBeenCalled();
    });
  });

  describe('createFromImport', () => {
    const IMPORT: MixImport = {
      title: 'Un titre',
      description: 'Une description',
      tags: ['house', 'live'],
      artist: 'Richard Foe',
      coverSourceUrl: 'https://thumbnailer.mixcloud.com/x.jpg',
      durationSec: 3600,
      tracklist: [{ artist: 'A', title: 'B', timecodeSec: 12 }],
      sourceType: 'mixcloud',
      sourceRef: '/richardfoe/x/',
      sourceLabel: 'Mixcloud',
      sourcePageUrl: 'https://www.musiques-incongrues.net/d/15617-x',
    };

    const enregistre = () =>
      (callArg(prisma.mix.create) as { data: Record<string, unknown> }).data;

    beforeEach(() => {
      prisma.mix.create.mockResolvedValue(mixRow());
    });

    it('enregistre ce que la source publie', async () => {
      await service.createFromImport(USER_ID, IMPORT);
      expect(enregistre()).toMatchObject({
        tags: ['house', 'live'],
        tracklist: { create: IMPORT.tracklist },
        sourceRef: '/richardfoe/x/',
        importedAutomatically: false,
      });
      expect(enregistre()).not.toHaveProperty('sourceLabel');
    });

    it('garde le rang des morceaux sans minutage', async () => {
      const sansMinutage = ['C', 'A', 'B'].map((title) => ({
        artist: '',
        title,
        timecodeSec: 0,
      }));
      await service.createFromImport(USER_ID, {
        ...IMPORT,
        tracklist: sansMinutage,
      });
      expect(enregistre().tracklist).toEqual({
        create: sansMinutage.map((entry, position) => ({ ...entry, position })),
      });
    });

    it('importe la pochette distante et la passe en clé R2', async () => {
      coverImport.resolveCoverUrl.mockResolvedValue('covers/importee.webp');
      await service.createFromImport(USER_ID, IMPORT);

      expect(coverImport.resolveCoverUrl).toHaveBeenCalledWith(
        undefined,
        IMPORT.coverSourceUrl,
      );
      expect(enregistre().coverUrl).toBe('covers/importee.webp');
    });

    it('refuse une source illisible sans télécharger sa pochette', async () => {
      await expect(
        service.createFromImport(USER_ID, {
          ...IMPORT,
          sourceType: 'remote',
          sourceRef: 'https://192.0.2.1/a.mp3',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(coverImport.resolveCoverUrl).not.toHaveBeenCalled();
      expect(prisma.mix.create).not.toHaveBeenCalled();
    });

    it('range dans la playlist et marque ce qui arrive seul', async () => {
      prisma.playlist.findUnique.mockResolvedValue({ userId: USER_ID });
      await service.createFromImport(USER_ID, IMPORT, 'c1');
      expect(enregistre()).toMatchObject({
        importedAutomatically: true,
        playlistItems: { create: { playlistId: 'c1' } },
      });
    });

    it('crée le mix même quand la pochette ne peut pas être récupérée', async () => {
      coverImport.resolveCoverUrl.mockResolvedValue(undefined);
      await expect(
        service.createFromImport(USER_ID, IMPORT),
      ).resolves.toBeDefined();
    });
  });

  describe('sourcePageUrl — la page d’origine chez la source', () => {
    const PAGE_URL = 'https://www.mixcloud.com/Notamusic/vorwerk-2/';

    it('enregistre la page que l’import a rapportée', async () => {
      const result = await service.create(
        USER_ID,
        {
          title: 'A mix',
          sourceType: SOURCE_TYPE,
          sourceRef: SOURCE_REF,
          sourcePageUrl: PAGE_URL,
        },
        {},
      );

      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sourcePageUrl: PAGE_URL }) as unknown,
        }),
      );
      expect(result.sourcePageUrl).toBe(PAGE_URL);
    });

    it('laisse la colonne à null quand l’import n’a rapporté aucune page', async () => {
      await service.create(
        USER_ID,
        { title: 'A mix', sourceType: SOURCE_TYPE, sourceRef: SOURCE_REF },
        {},
      );

      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sourcePageUrl: null }) as unknown,
        }),
      );
    });

    it('refuse une page d’origine sur un mix qui n’a pas de source distante', async () => {
      await expect(
        service.create(
          USER_ID,
          { title: 'A mix', sourcePageUrl: PAGE_URL },
          { audioUrl: AUDIO_KEY },
        ),
      ).rejects.toThrow('A source page needs a remote source');
      expect(prisma.mix.create).not.toHaveBeenCalled();
    });

    it('corrige la page d’origine d’un mix déjà en base', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: USER_ID,
        audioUrl: null,
        sourceType: SOURCE_TYPE,
        sourceRef: SOURCE_REF,
        sourcePageUrl: null,
      });

      await service.update(MIX_ID, USER_ID, { sourcePageUrl: PAGE_URL });

      expect(prisma.mix.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sourcePageUrl: PAGE_URL }) as unknown,
        }),
      );
    });

    it('efface la page d’origine quand le champ arrive vide', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: USER_ID,
        audioUrl: null,
        sourceType: SOURCE_TYPE,
        sourceRef: SOURCE_REF,
        sourcePageUrl: PAGE_URL,
      });

      await service.update(MIX_ID, USER_ID, { sourcePageUrl: '' });

      expect(prisma.mix.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ sourcePageUrl: null }) as unknown,
        }),
      );
    });
  });

  describe('tracklist — a half-filled row is stored, not refused', () => {
    /**
     * A source publishes what it publishes: "Intro" credited to nobody, or a
     * name with no track beside it. Refusing the request over one such row
     * lost the whole mix, so an absent name is stored as the empty string.
     */
    it('accepts an entry with no artist, and one with no title', async () => {
      await service.create(
        USER_ID,
        {
          title: 'A mix',
          tracklist: JSON.stringify([
            { artist: '', title: 'Jingle Ouïedire', timecodeSec: 0 },
            { artist: 'Los Chichos', title: '', timecodeSec: 40 },
          ]),
        },
        { audioUrl: AUDIO_KEY },
      );

      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tracklist: {
              create: [
                {
                  artist: '',
                  title: 'Jingle Ouïedire',
                  timecodeSec: 0,
                  position: 0,
                },
                {
                  artist: 'Los Chichos',
                  title: '',
                  timecodeSec: 40,
                  position: 1,
                },
              ],
            },
          }) as unknown,
        }),
      );
    });

    it('still refuses an entry whose shape is wrong', async () => {
      await expect(
        service.create(
          USER_ID,
          {
            title: 'A mix',
            tracklist: JSON.stringify([{ artist: 'X', title: 'Y' }]),
          },
          { audioUrl: AUDIO_KEY },
        ),
      ).rejects.toThrow('Invalid tracklist entry at index 0');
      expect(prisma.mix.create).not.toHaveBeenCalled();
    });
  });

  describe('update — exactly one audio source', () => {
    it('refuses to add a remote source to a mix that already has audio', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: USER_ID,
        audioUrl: AUDIO_KEY,
        sourceType: null,
        sourceRef: null,
      });

      await expect(
        service.update(MIX_ID, USER_ID, {
          sourceType: SOURCE_TYPE,
          sourceRef: SOURCE_REF,
        }),
      ).rejects.toThrow(
        'A mix cannot have both an audio file and a remote source',
      );
      expect(prisma.mix.update).not.toHaveBeenCalled();
    });

    it('refuses to clear the source of a mix that has no audio', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: USER_ID,
        audioUrl: null,
        sourceType: SOURCE_TYPE,
        sourceRef: SOURCE_REF,
      });

      await expect(
        service.update(MIX_ID, USER_ID, {
          sourceType: '' as never,
          sourceRef: '',
        }),
      ).rejects.toThrow(
        'A mix must have either an audio file or a remote source',
      );
      expect(prisma.mix.update).not.toHaveBeenCalled();
    });

    it('allows correcting the sourceRef of a remotely-hosted mix', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: USER_ID,
        audioUrl: null,
        sourceType: SOURCE_TYPE,
        sourceRef: SOURCE_REF,
      });

      await service.update(MIX_ID, USER_ID, {
        sourceRef: '/Notamusic/another-mix/',
      });

      expect(prisma.mix.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            sourceType: SOURCE_TYPE,
            sourceRef: '/Notamusic/another-mix/',
          }) as unknown,
        }),
      );
    });

    it('refuses half a pair: a sourceRef edit that would leave sourceType behind alone unset', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: USER_ID,
        audioUrl: null,
        sourceType: null,
        sourceRef: null,
      });

      await expect(
        service.update(MIX_ID, USER_ID, { sourceRef: SOURCE_REF }),
      ).rejects.toThrow('A remote source needs both sourceType and sourceRef');
      expect(prisma.mix.update).not.toHaveBeenCalled();
    });

    it('leaves an untouched audio source alone when editing other fields', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: USER_ID,
        audioUrl: AUDIO_KEY,
        sourceType: null,
        sourceRef: null,
      });

      await service.update(MIX_ID, USER_ID, { title: 'Renamed' });

      const { data } = callArg(prisma.mix.update) as { data: unknown };
      expect(data).toEqual({ title: 'Renamed' });
    });

    it('still refuses an edit by someone other than the owner', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: 'someone-else',
        audioUrl: AUDIO_KEY,
        sourceType: null,
        sourceRef: null,
      });

      await expect(
        service.update(MIX_ID, USER_ID, {
          sourceType: SOURCE_TYPE,
          sourceRef: SOURCE_REF,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('still reports a missing mix as missing', async () => {
      prisma.mix.findUnique.mockResolvedValue(null);

      await expect(
        service.update(MIX_ID, USER_ID, {
          sourceType: SOURCE_TYPE,
          sourceRef: SOURCE_REF,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  /**
   * `playsCount` is Tambouille's own number and it drives public ordering —
   * `sort=plays` on Discover, and the following feed. A remotely-hosted mix is
   * streamed by its host, so its plays belong to that host's counter and the UI
   * never shows one for it. Counting them here would leave an invisible number
   * ranking those lists, so the endpoint itself refuses to move the counter —
   * not the client, which anyone can bypass by POSTing the public route.
   */
  describe('registerPlay — only a Tambouille-hosted play counts', () => {
    it('increments the count for a mix whose audio Tambouille serves', async () => {
      prisma.mix.findUnique.mockResolvedValue({ sourceType: null });

      await service.registerPlay(MIX_ID);

      expect(prisma.mix.update).toHaveBeenCalledWith({
        where: { id: MIX_ID },
        data: { playsCount: { increment: 1 } },
      });
    });

    it('leaves the count alone for a remotely-hosted mix', async () => {
      prisma.mix.findUnique.mockResolvedValue({ sourceType: SOURCE_TYPE });

      await service.registerPlay(MIX_ID);

      // Not "no increment among other writes": no write to the mix row at all.
      // The counter is the only thing this route may touch on it.
      expect(prisma.mix.update).not.toHaveBeenCalled();
    });

    it('still records a remotely-hosted play in the listener’s own history', async () => {
      prisma.mix.findUnique.mockResolvedValue({ sourceType: SOURCE_TYPE });

      await service.registerPlay(MIX_ID, USER_ID);

      // "What I played recently" is a personal trail, not a public score, and
      // it would lie about the user's own listening if it skipped these.
      expect(prisma.playHistory.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_mixId: { userId: USER_ID, mixId: MIX_ID } },
        }),
      );
      expect(prisma.mix.update).not.toHaveBeenCalled();
    });

    it('reports a play on a mix that does not exist as missing', async () => {
      prisma.mix.findUnique.mockResolvedValue(null);

      await expect(
        service.registerPlay(MIX_ID, USER_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.mix.update).not.toHaveBeenCalled();
      expect(prisma.playHistory.upsert).not.toHaveBeenCalled();
    });
  });

  /** Le calcul lui-même se prouve sur une base : `test/listening.e2e-spec.ts`. */
  describe('registerListening', () => {
    it('ne retient rien sans compte', async () => {
      await service.registerListening(MIX_ID, 60);
      expect(prisma.playHistory.upsert).not.toHaveBeenCalled();
    });

    it('refuse un mix qui n’existe pas', async () => {
      prisma.mix.findUnique.mockResolvedValue(null);
      await expect(
        service.registerListening(MIX_ID, 60, USER_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.playHistory.upsert).not.toHaveBeenCalled();
    });

    it.each([
      [1200, 601],
      [1201, 601],
      [null, 600],
      [0, 600],
    ])(
      'pour une durée de %s s, pose le statut à %i s',
      async (durationSec, playedSec) => {
        prisma.mix.findUnique.mockResolvedValue({ durationSec });
        await service.registerListening(MIX_ID, 60, USER_ID);
        expect(prisma.playHistory.updateMany).toHaveBeenLastCalledWith({
          where: {
            userId: USER_ID,
            mixId: MIX_ID,
            listenedAt: null,
            playedSec: { gte: playedSec },
          },
          data: { listenedAt: expect.any(Date) as Date },
        });
      },
    );
  });

  describe('la playlist et la date de parution', () => {
    const DEPOT = {
      title: 'A mix',
      sourceType: 'remote' as const,
      sourceRef: 'https://a.test/x.mp3',
    };
    const ecrit = () =>
      (callArg(prisma.mix.create) as { data: Record<string, unknown> }).data;

    it.each([
      [
        'une date passée',
        '2015-03-01T10:00:00Z',
        new Date('2015-03-01T10:00:00Z'),
      ],
      ['aucune date', undefined, undefined],
      ['une date illisible', 'hier soir', undefined],
      ['une date future', '2999-01-01', undefined],
      ['une année absurde', '0015-01-01', undefined],
    ])('%s', async (_nom, publishedAt, attendu) => {
      await service.create(USER_ID, { ...DEPOT, publishedAt }, {});
      // `undefined` laisse la base mettre la date de dépôt.
      expect(ecrit().publishedAt).toEqual(attendu);
    });

    it('range un mix à la fin d’une playlist du compte, dans la même écriture', async () => {
      prisma.playlist.findUnique.mockResolvedValue({ userId: USER_ID });
      prisma.playlistItem.findFirst.mockResolvedValue({ position: 7 });
      await service.create(USER_ID, { ...DEPOT, playlistId: 'c1' }, {});
      expect(ecrit().playlistItems).toEqual({
        create: { playlistId: 'c1', position: 8, byOwner: true },
      });

      await service.create(USER_ID, DEPOT, {});
      expect(
        (callArg(prisma.mix.create, 1) as { data: { playlistItems: unknown } })
          .data.playlistItems,
      ).toBeUndefined();
    });

    it.each([
      ['d’un autre compte', { userId: 'autre' }, ForbiddenException],
      ['inconnue', null, NotFoundException],
    ])(
      'refuse une playlist %s sans rien écrire',
      async (_nom, cible, refus) => {
        prisma.playlist.findUnique.mockResolvedValue(cible);
        await expect(
          service.create(USER_ID, { ...DEPOT, playlistId: 'c1' }, {}),
        ).rejects.toBeInstanceOf(refus);
        expect(prisma.mix.create).not.toHaveBeenCalled();
      },
    );

    it('nomme une playlist au plus, et n’en laisse pas sortir la relation', () => {
      const playlist = { id: 'c1', title: 'Nuits', slug: 'nuits' };
      const mix = toMixResponse({ playlistItems: [{ playlist }] });
      expect(mix).toMatchObject({ playlist });
      expect(mix).not.toHaveProperty('playlistItems');
      expect(toMixResponse({ playlistItems: [] }).playlist).toBeNull();
    });
  });

  // L'ordre, le regroupement et la pagination sont dans la requête : c'est
  // `test/playlists.e2e-spec.ts` qui les prouve, sur une vraie base.
  describe('listFollowingFeed', () => {
    it('rend les mix dans l’ordre des arrivées, avec ce qui les amène', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([
          { mixId: 'm2', playlistId: 'p1' },
          { mixId: 'parti', playlistId: null },
          { mixId: 'm1', playlistId: null },
        ])
        .mockResolvedValueOnce([{ total: 41 }]);
      prisma.mix.findMany.mockResolvedValue([{ id: 'm1' }, { id: 'm2' }]);
      const via = { id: 'p1', title: 'Nuits' };
      prisma.playlist.findMany.mockResolvedValue([via]);

      const page = await service.listFollowingFeed(USER_ID, { page: 2 });
      // `parti` : supprimé entre les deux requêtes.
      expect(page.items).toEqual([
        expect.objectContaining({ id: 'm2', via }),
        expect.objectContaining({ id: 'm1', via: null }),
      ]);
      expect(page).toMatchObject({ total: 41, page: 2, totalPages: 3 });
    });

    it('rend une page vide à qui ne suit personne', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ total: 0 }]);
      prisma.mix.findMany.mockResolvedValue([]);
      prisma.playlist.findMany.mockResolvedValue([]);
      await expect(service.listFollowingFeed(USER_ID, {})).resolves.toEqual({
        items: [],
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 1,
      });
    });
  });

  /**
   * Les suggestions sont un classement, et un classement qui n'arrive pas au client dans
   * son ordre n'est pas un classement. Deux choses peuvent le perdre en silence : `findMany`
   * avec un `in`, qui ne promet aucun ordre, et le remplissage par tags, qui doit rester
   * derrière le signal collaboratif au lieu de s'y mélanger.
   */
  describe('listSuggestions', () => {
    const SOURCE = 'source-mix';

    /**
     * `mix.findMany` sert à deux choses ici : chercher des mixs à ajouter (`select`) et
     * relire ceux retenus (`include`). Le mock les distingue par leur forme, jamais par
     * leur rang d'appel : le nombre de paliers de repli interrogés dépend de ce que les
     * précédents ont trouvé, donc un enchaînement de `mockResolvedValueOnce` se décale
     * dès qu'on touche à la cascade — et casse des tests qui n'ont rien à voir.
     */
    function mockFill(...roundsInOrder: string[][]) {
      const rounds = [...roundsInOrder];
      prisma.mix.findMany.mockImplementation((args: FindManyArgs) => {
        if (args.select)
          return Promise.resolve((rounds.shift() ?? []).map((id) => ({ id })));
        return Promise.resolve(
          (args.where.id as { in: string[] }).in.map((id) => mixRow({ id })),
        );
      });
    }

    beforeEach(() => {
      prisma.mix.findUnique.mockResolvedValue({
        id: SOURCE,
        tags: ['italo disco'],
      });
      prisma.playHistory.findMany.mockResolvedValue([
        { userId: 'u1' },
        { userId: 'u2' },
      ]);
      prisma.playHistory.groupBy.mockResolvedValue([]);
      mockFill();
    });

    it('rend les mixs dans l’ordre du classement, pas dans celui de la base', async () => {
      prisma.playHistory.groupBy.mockResolvedValue([
        { mixId: 'best', _count: { userId: 9 } },
        { mixId: 'middle', _count: { userId: 4 } },
        { mixId: 'worst', _count: { userId: 1 } },
      ]);
      // Prisma renvoie ce que l'index lui donne, jamais l'ordre du `in` : on le prend
      // volontairement à rebours du classement.
      prisma.mix.findMany.mockImplementation((args: FindManyArgs) =>
        args.select
          ? Promise.resolve([])
          : Promise.resolve([
              mixRow({ id: 'worst' }),
              mixRow({ id: 'best' }),
              mixRow({ id: 'middle' }),
            ]),
      );

      const result = await service.listSuggestions(SOURCE, 3);

      expect(result.items.map((item) => item.id)).toEqual([
        'best',
        'middle',
        'worst',
      ]);
    });

    it('ne se suggère jamais lui-même', async () => {
      await service.listSuggestions(SOURCE, 3);

      const args = callArg(prisma.playHistory.groupBy) as {
        where: { mixId: { notIn: string[] } };
      };
      expect(args.where.mixId.notIn).toContain(SOURCE);
    });

    it('écarte du signal comme des résultats ce que le visiteur a déjà écouté', async () => {
      prisma.playHistory.findMany
        .mockResolvedValueOnce([{ mixId: 'already-heard' }])
        .mockResolvedValueOnce([{ userId: 'u1' }]);

      await service.listSuggestions(SOURCE, 3, USER_ID);

      // Son propre historique ne doit pas alimenter le score, sinon il se recommande lui-même.
      const coListenerArgs = callArg(prisma.playHistory.findMany, 1) as {
        where: Record<string, unknown>;
      };
      expect(coListenerArgs.where.userId).toEqual({ not: USER_ID });

      const groupArgs = callArg(prisma.playHistory.groupBy) as {
        where: { mixId: { notIn: string[] } };
      };
      expect(groupArgs.where.mixId.notIn).toContain('already-heard');
    });

    it('complète par les tags seulement quand le signal ne remplit pas la liste', async () => {
      prisma.playHistory.groupBy.mockResolvedValue([
        { mixId: 'ranked', _count: { userId: 2 } },
      ]);
      mockFill(['tagged', 'tagged2']);

      const result = await service.listSuggestions(SOURCE, 3);

      const fillerArgs = callArg(prisma.mix.findMany) as FindManyArgs;
      expect(fillerArgs.take).toBe(2);
      expect(fillerArgs.where.tags).toEqual({ hasSome: ['italo disco'] });
      // Le remplissage vient après le classement, il ne s'y intercale pas.
      expect(result.items.map((item) => item.id)).toEqual([
        'ranked',
        'tagged',
        'tagged2',
      ]);
    });

    /**
     * Le bug qui a fait disparaître la section : connecté, l'utilisateur le plus actif
     * voyait le bandeau vide. Aucun co-auditeur, et tout ce qui partageait les tags était
     * déjà dans son historique, donc exclu. Les deux paliers suivants existent pour ça.
     */
    describe('quand le signal et les tags ne suffisent pas', () => {
      it('complète par les mixs récents, tous tags confondus', async () => {
        mockFill([], ['recent1', 'recent2', 'recent3']);

        const result = await service.listSuggestions(SOURCE, 3);

        const secondFill = callArg(prisma.mix.findMany, 1) as FindManyArgs;
        // Deuxième palier : plus aucune contrainte de tag, mais toujours les exclusions.
        expect(secondFill.where.tags).toBeUndefined();
        expect(result.items.map((item) => item.id)).toEqual([
          'recent1',
          'recent2',
          'recent3',
        ]);
      });

      it('accepte en dernier recours ce que le visiteur a déjà écouté', async () => {
        prisma.playHistory.findMany
          .mockResolvedValueOnce([{ mixId: 'heard1' }, { mixId: 'heard2' }])
          .mockResolvedValueOnce([]);
        // Les deux premiers paliers ne trouvent rien : tout est dans l'historique.
        mockFill([], [], ['heard1', 'heard2']);

        const result = await service.listSuggestions(SOURCE, 3, USER_ID);

        const dernier = callArg(prisma.mix.findMany, 2) as {
          where: { id: { notIn: string[] } };
        };
        // Le mix affiché reste exclu — se proposer lui-même n'aurait aucun sens…
        expect(dernier.where.id.notIn).toContain(SOURCE);
        // …mais l'historique, lui, redevient éligible.
        expect(dernier.where.id.notIn).not.toContain('heard1');
        expect(result.items.map((item) => item.id)).toEqual([
          'heard1',
          'heard2',
        ]);
      });

      it('n’interroge aucun palier de repli quand le classement a déjà rempli la liste', async () => {
        prisma.playHistory.groupBy.mockResolvedValue([
          { mixId: 'a', _count: { userId: 3 } },
          { mixId: 'b', _count: { userId: 2 } },
          { mixId: 'c', _count: { userId: 1 } },
        ]);

        await service.listSuggestions(SOURCE, 3);

        // Seule la relecture finale doit toucher la base, aucune recherche de remplissage.
        const recherches = prisma.mix.findMany.mock.calls.filter(
          ([args]: [FindManyArgs]) => args.select,
        );
        expect(recherches).toHaveLength(0);
      });
    });

    it('ne cherche aucun co-auditeur quand personne n’a écouté le mix', async () => {
      prisma.playHistory.findMany.mockResolvedValue([]);

      await service.listSuggestions(SOURCE, 3);

      expect(prisma.playHistory.groupBy).not.toHaveBeenCalled();
    });

    it('signale un mix inexistant plutôt que de suggérer à partir de rien', async () => {
      prisma.mix.findUnique.mockResolvedValue(null);

      await expect(service.listSuggestions('nope', 3)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  /**
   * Ce que la section « Aussi de … » promet : les mixs de cet artiste-là, et
   * personne d'autre. Les deux définitions de « cet artiste » — la colonne
   * quand elle est remplie, le compte sinon — sont testées séparément parce
   * que confondre les deux attribue une œuvre à quelqu'un qui ne l'a pas
   * faite, ce qui est pire qu'une section vide.
   */
  describe('listByArtist', () => {
    const SOURCE = 'source-mix';

    beforeEach(() => {
      prisma.mix.findMany.mockResolvedValue([mixRow({ id: 'autre' })]);
    });

    it('cherche sur le nom de l’artiste, sans regarder la casse', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: SOURCE,
        artist: '  Vorwerk  ',
        userId: USER_ID,
      });

      const result = await service.listByArtist(SOURCE, 3);

      const args = callArg(prisma.mix.findMany) as FindManyArgs;
      expect(args.where.artist).toEqual({
        equals: 'Vorwerk',
        mode: 'insensitive',
      });
      expect(args.where.id).toEqual({ not: SOURCE });
      expect(args.take).toBe(3);
      expect(result.items.map((item) => item.id)).toEqual(['autre']);
    });

    /**
     * Sans `artist: null` dans ce filtre, un compte qui importe le mix de
     * quelqu'un d'autre le verrait remonter ici comme s'il en était l'auteur.
     */
    it('se rabat sur les mixs signés du compte quand l’artiste n’est pas renseigné', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: SOURCE,
        artist: '   ',
        userId: USER_ID,
      });

      await service.listByArtist(SOURCE, 3);

      const args = callArg(prisma.mix.findMany) as FindManyArgs;
      expect(args.where).toEqual({
        userId: USER_ID,
        artist: null,
        id: { not: SOURCE },
      });
    });

    it('signale un mix inexistant plutôt que de chercher à partir de rien', async () => {
      prisma.mix.findUnique.mockResolvedValue(null);

      await expect(service.listByArtist('nope', 3)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  // Chaque test ici passe `{ audioUrl: AUDIO_KEY }` en troisième argument
  // uniquement pour satisfaire assertExactlyOneAudioSource, une règle
  // préexistante et sans rapport avec l'artiste : sans source, service.create
  // lève avant même d'atteindre Prisma. Ce n'est qu'un figurant.
  describe('artist', () => {
    it('écrit l’artiste sur le mix', async () => {
      await service.create(
        USER_ID,
        { title: 'A mix', artist: 'Dj PUTE ACIER' },
        { audioUrl: AUDIO_KEY },
      );

      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ artist: 'Dj PUTE ACIER' }) as unknown,
        }),
      );
    });

    it('pose un slug tiré du titre', async () => {
      await service.create(
        USER_ID,
        { title: 'Souvenir des séquelles' },
        { audioUrl: AUDIO_KEY },
      );

      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            slug: 'souvenir-des-sequelles',
          }) as unknown,
        }),
      );
    });

    /**
     * Le doublon existe déjà en base — « HzBen - mix 57 » est publié deux fois
     * par le même compte. Le second ne doit pas écraser l'adresse du premier.
     */
    it('décline le slug quand ce compte l’utilise déjà', async () => {
      prisma.mix.findFirst
        .mockResolvedValueOnce({ id: 'un-autre' }) // « hzben-mix-57 » est pris
        .mockResolvedValueOnce(null); // « hzben-mix-57-2 » est libre

      await service.create(
        USER_ID,
        { title: 'HzBen - mix 57' },
        { audioUrl: AUDIO_KEY },
      );

      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ slug: 'hzben-mix-57-2' }) as unknown,
        }),
      );
    });

    /**
     * L'unicité est par compte, pas globale : la recherche d'une place libre
     * doit donc être filtrée sur le compte, sans quoi deux personnes ne
     * pourraient pas publier « mix 57 » chacune de leur côté.
     */
    it('ne cherche une place libre que parmi les mix de ce compte', async () => {
      await service.create(
        USER_ID,
        { title: 'Vorwerk' },
        { audioUrl: AUDIO_KEY },
      );

      expect(prisma.mix.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER_ID, slug: 'vorwerk' },
        }),
      );
    });

    it('n’invente pas d’artiste quand le formulaire n’en donne pas', async () => {
      await service.create(
        USER_ID,
        { title: 'A mix' },
        { audioUrl: AUDIO_KEY },
      );

      // NULL explicite, l'état de tout mix déposé à la main.
      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ artist: null }) as unknown,
        }),
      );
    });

    it('stocke un artiste vide ou fait d’espaces à NULL, pas en chaîne vide', async () => {
      await service.create(
        USER_ID,
        { title: 'A mix', artist: '   ' },
        { audioUrl: AUDIO_KEY },
      );

      expect(prisma.mix.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ artist: null }) as unknown,
        }),
      );
    });

    /**
     * Le slug est figé à la création. Un titre corrigé ne doit pas changer
     * l'adresse : les liens déjà partagés valent plus qu'une URL exactement à
     * jour. C'est une décision, et une omission dans le code — d'où ce test,
     * qui la rend visible.
     */
    it('ne touche pas au slug quand le titre change', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: USER_ID,
        audioUrl: AUDIO_KEY,
        sourceType: null,
        sourceRef: null,
      });

      await service.update(MIX_ID, USER_ID, { title: 'Un tout autre titre' });

      expect(prisma.mix.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: 'Un tout autre titre',
          }) as unknown,
        }),
      );
      // L'absence de la clé, et non une valeur : le slug ne doit pas être
      // réécrit, fût-ce avec sa propre valeur.
      expect(prisma.mix.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.not.objectContaining({
            slug: expect.anything() as unknown,
          }) as unknown,
        }),
      );
    });

    it('à la mise à jour, un artiste vidé retombe à NULL plutôt qu’à une chaîne vide', async () => {
      prisma.mix.findUnique.mockResolvedValue({
        id: MIX_ID,
        userId: USER_ID,
        audioUrl: AUDIO_KEY,
        sourceType: null,
        sourceRef: null,
      });

      await service.update(MIX_ID, USER_ID, { artist: '  ' });

      expect(prisma.mix.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ artist: null }) as unknown,
        }),
      );
    });

    it('trie du plus ancien au plus récent quand on le demande', async () => {
      prisma.mix.findMany.mockResolvedValue([]);
      prisma.mix.count.mockResolvedValue(0);

      await service.findAll({ sort: 'oldest' });

      expect(prisma.mix.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { createdAt: 'asc' } }),
      );
    });

    it('applique la recherche AUX FAVORIS, qui l’ignoraient', async () => {
      prisma.favorite.findMany.mockResolvedValue([]);
      prisma.favorite.count.mockResolvedValue(0);

      await service.listFavorites('user-1', { q: 'dub', page: 1, limit: 25 });

      // Le DTO acceptait `q` et le service n'en faisait rien : la collection
      // filtrait après coup, sur ce qu'elle avait chargé. Paginée, elle
      // n'aurait plus cherché que dans la page affichée.
      const appel = callArg(prisma.favorite.findMany) as {
        where: { userId: string; mix: { AND: unknown[] } };
      };
      expect(appel.where.userId).toBe('user-1');
      expect(appel.where.mix.AND).toContainEqual(
        expect.objectContaining({
          OR: expect.arrayContaining([
            { title: { contains: 'dub', mode: 'insensitive' } },
          ]) as unknown,
        }),
      );
    });

    it('trie les favoris sur le MIX, pas sur la date de mise en favori', async () => {
      prisma.favorite.findMany.mockResolvedValue([]);
      prisma.favorite.count.mockResolvedValue(0);

      await service.listFavorites('user-1', { sort: 'oldest' });

      // « Plus ancien » désigne le mix, comme dans l'onglet voisin. Trier sur
      // la date de mise en favori aurait donné un ordre que rien n'annonce.
      expect(prisma.favorite.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { mix: { createdAt: 'asc' } } }),
      );
    });

    it('retrouve un mix par la référence de sa source, pour le contrôle de doublon', async () => {
      prisma.mix.findFirst.mockResolvedValue({ id: 'mix-1' });

      await service.findBySource('/Notamusic/antimythes/', undefined);

      expect(prisma.mix.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              { OR: [{ sourceRef: '/Notamusic/antimythes/' }] },
              { OR: [{ importedAutomatically: false }] },
            ],
          },
        }),
      );
    });

    it('cherche AUSSI sur la page d’origine : une source qui réhéberge change de `sourceRef`', async () => {
      prisma.mix.findFirst.mockResolvedValue(null);

      await service.findBySource(
        'https://cdn/a.mp3',
        'https://ouiedire.net/e/54',
      );

      expect(prisma.mix.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: [
                  { sourceRef: 'https://cdn/a.mp3' },
                  { sourcePageUrl: 'https://ouiedire.net/e/54' },
                ],
              },
              { OR: [{ importedAutomatically: false }] },
            ],
          },
        }),
      );
    });

    it('compte le relais automatique du compte lui-même, pas celui des autres', async () => {
      await service.findBySource('/a/b/', undefined, USER_ID);
      const { where } = callArg(prisma.mix.findFirst) as {
        where: { AND: unknown[] };
      };
      expect(where.AND[1]).toEqual({
        OR: [{ importedAutomatically: false }, { userId: USER_ID }],
      });
    });

    it('rend le plus ancien quand plusieurs mix partagent la source', async () => {
      prisma.mix.findFirst.mockResolvedValue({ id: 'mix-1' });

      await service.findBySource('/Notamusic/antimythes/', undefined);

      // C'est l'original qu'on veut montrer, pas le doublon déjà créé.
      expect(prisma.mix.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { createdAt: 'asc' } }),
      );
    });

    it('n’interroge PAS la base sans critère, qui rendrait le premier mix venu', async () => {
      prisma.mix.findFirst.mockClear();

      await expect(
        service.findBySource(undefined, undefined),
      ).resolves.toBeNull();

      // `OR: []` ne filtre rien chez Prisma : le formulaire aurait annoncé un
      // doublon à tout le monde.
      expect(prisma.mix.findFirst).not.toHaveBeenCalled();
    });

    it('rend null quand la source est inconnue — c’est le cas normal d’un premier import', async () => {
      prisma.mix.findFirst.mockResolvedValue(null);

      await expect(
        service.findBySource('/jamais/vu/', undefined),
      ).resolves.toBeNull();
    });

    it('borne la fenêtre de fraîcheur à la date du jour moins `sinceDays`', async () => {
      prisma.mix.findMany.mockResolvedValue([]);
      prisma.mix.count.mockResolvedValue(0);

      const avant = Date.now();
      await service.findAll({ sinceDays: 30 });
      const apres = Date.now();

      const appel = callArg(prisma.mix.findMany) as {
        where: { AND: { createdAt?: { gte: Date } }[] };
      };
      const fenetre = appel.where.AND.find((clause) => clause.createdAt);
      expect(fenetre).toBeDefined();

      // La borne est calculée à la requête, pas au démarrage du serveur : elle
      // doit tomber entre « il y a 30 jours » mesuré avant l'appel et après.
      const trenteJours = 30 * 24 * 60 * 60 * 1000;
      const gte = fenetre!.createdAt!.gte.getTime();
      expect(gte).toBeGreaterThanOrEqual(avant - trenteJours);
      expect(gte).toBeLessThanOrEqual(apres - trenteJours);
    });

    it('ne borne rien quand `sinceDays` est absent', async () => {
      prisma.mix.findMany.mockResolvedValue([]);
      prisma.mix.count.mockResolvedValue(0);

      await service.findAll({});

      const appel = callArg(prisma.mix.findMany) as {
        where: { AND: { createdAt?: unknown }[] };
      };
      expect(appel.where.AND.some((clause) => clause.createdAt)).toBe(false);
    });

    it('trie par écoutes décroissantes quand on le demande', async () => {
      prisma.mix.findMany.mockResolvedValue([]);
      prisma.mix.count.mockResolvedValue(0);

      await service.findAll({ sort: 'plays', sinceDays: 30, limit: 1 });

      expect(prisma.mix.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { playsCount: 'desc' },
          take: 1,
        }),
      );
    });

    it('cherche aussi dans la tracklist, nom ou titre du morceau', () => {
      const [search] = filtreDeMix({ q: 'kraftwerk', page: 1, limit: 20 })
        .AND as { OR: unknown[] }[];

      const match = { contains: 'kraftwerk', mode: 'insensitive' };
      expect(search.OR).toContainEqual({
        tracklist: { some: { OR: [{ artist: match }, { title: match }] } },
      });
    });

    it('ne garde que les mix d’un artiste, au nom exact et sans la casse', () => {
      // Égalité et non `contains` : suivre le lien « Dub » ne doit pas ramener
      // « Dubstep Radio ».
      const query = { artist: ' The Brain Radioshow ', page: 1, limit: 20 };
      expect(filtreDeMix(query).AND).toContainEqual({
        artist: { equals: 'The Brain Radioshow', mode: 'insensitive' },
      });
    });

    it('un artiste réduit à des espaces ne filtre rien', () => {
      const { AND } = filtreDeMix({ artist: '   ', page: 1, limit: 20 });
      expect(AND.some((clause) => 'artist' in clause)).toBe(false);
    });

    it('cherche aussi dans l’artiste, sans tenir compte de la casse', async () => {
      prisma.mix.findMany.mockResolvedValue([]);
      prisma.mix.count.mockResolvedValue(0);

      await service.findAll({ q: 'pute acier' });

      // Sans cette clause, chercher un artiste cesserait de trouver les mix
      // importés après ce changement, tout en continuant à trouver les anciens
      // dont l'artiste est resté dans les tags.
      expect(prisma.mix.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({
                OR: expect.arrayContaining([
                  { artist: { contains: 'pute acier', mode: 'insensitive' } },
                ]) as unknown,
              }),
            ]) as unknown,
          }) as unknown,
        }),
      );
    });
  });
});

describe('assertExactlyOneAudioSource', () => {
  const valid: [string | null, string | null, string | null][] = [
    ['audio/abc.mp3', null, null],
    [null, 'mixcloud', '/Notamusic/antimythes/'],
    [null, 'remote', 'https://archive.org/download/x/y.mp3'],
  ];
  it.each(valid)(
    'accepts audioUrl=%s type=%s ref=%s',
    (audioUrl, type, ref) => {
      expect(() =>
        assertExactlyOneAudioSource(audioUrl, type, ref),
      ).not.toThrow();
    },
  );

  const invalid: [string, string | null, string | null, string | null][] = [
    ['no source at all', null, null, null],
    ['both sources', 'audio/abc.mp3', 'remote', 'https://example.org/x.mp3'],
    ['half a pair: type without ref', null, 'remote', null],
    ['half a pair: ref without type', null, null, 'https://example.org/x.mp3'],
  ];
  it.each(invalid)('rejects %s', (_label, audioUrl, type, ref) => {
    expect(() => assertExactlyOneAudioSource(audioUrl, type, ref)).toThrow(
      BadRequestException,
    );
  });
});

describe('remove', () => {
  const store = new MemoryFileStore();
  let asMock: MockInstance<MemoryFileStore['delete']>;

  beforeEach(() => {
    asMock = vi.spyOn(store, 'delete');
  });

  function serviceOwning(mix: Record<string, unknown>) {
    const prisma = createPrismaMock();
    prisma.mix.findUnique.mockResolvedValue(mix);
    prisma.mix.delete.mockResolvedValue(mix);
    return {
      prisma,
      service: new MixesService(
        prisma as unknown as PrismaService,
        { resolveCoverUrl: vi.fn() } as unknown as CoverImportService,
        storedFilesOn(prisma, store),
      ),
    };
  }

  it('deletes the audio and the cover together', async () => {
    const { prisma, service } = serviceOwning({
      id: MIX_ID,
      userId: USER_ID,
      audioUrl: AUDIO_KEY,
      coverUrl: 'covers/abcd.jpg',
    });

    await service.remove(MIX_ID, USER_ID);

    expect(prisma.mix.delete).toHaveBeenCalledWith({ where: { id: MIX_ID } });
    expect(asMock).toHaveBeenCalledWith([AUDIO_KEY, 'covers/abcd.jpg']);
  });

  it('deletes the audio alone when the mix has no cover', async () => {
    const { service } = serviceOwning({
      id: MIX_ID,
      userId: USER_ID,
      audioUrl: AUDIO_KEY,
      coverUrl: null,
    });

    await service.remove(MIX_ID, USER_ID);

    expect(asMock).toHaveBeenCalledWith([AUDIO_KEY]);
  });

  it('never passes sourceRef, which belongs to somebody else', async () => {
    const { service } = serviceOwning({
      id: MIX_ID,
      userId: USER_ID,
      audioUrl: null,
      coverUrl: null,
      sourceType: SOURCE_TYPE,
      sourceRef: SOURCE_REF,
    });

    await service.remove(MIX_ID, USER_ID);

    expect(asMock).not.toHaveBeenCalled();
  });

  it('still succeeds when the cleanup fails', async () => {
    asMock.mockRejectedValueOnce(new Error('R2 down'));
    const { prisma, service } = serviceOwning({
      id: MIX_ID,
      userId: USER_ID,
      audioUrl: AUDIO_KEY,
      coverUrl: null,
    });

    await expect(service.remove(MIX_ID, USER_ID)).resolves.toBeUndefined();
    expect(prisma.mix.delete).toHaveBeenCalled();
  });

  // Sans cette trace, la synchronisation avec le forum, qui réimporte toute
  // discussion sans mix, recréait le mix au passage suivant.
  it('retient la page source d’un mix supprimé, pour son propriétaire', async () => {
    const PAGE = 'https://www.musiques-incongrues.net/d/15653-badd-block-mix-2';
    const { prisma, service } = serviceOwning({
      id: MIX_ID,
      userId: USER_ID,
      audioUrl: null,
      coverUrl: null,
      sourcePageUrl: PAGE,
    });

    await service.remove(MIX_ID, USER_ID);

    expect(prisma.deletedSource.upsert).toHaveBeenCalledWith({
      where: { userId_sourcePageUrl: { userId: USER_ID, sourcePageUrl: PAGE } },
      create: { userId: USER_ID, sourcePageUrl: PAGE },
      update: {},
    });
    expect(prisma.mix.delete).toHaveBeenCalled();
  });

  it('ne retient rien pour un mix sans page source', async () => {
    const { prisma, service } = serviceOwning({
      id: MIX_ID,
      userId: USER_ID,
      audioUrl: AUDIO_KEY,
      coverUrl: null,
      sourcePageUrl: null,
    });

    await service.remove(MIX_ID, USER_ID);

    expect(prisma.deletedSource.upsert).not.toHaveBeenCalled();
  });

  it('deletes nothing when the mix belongs to someone else', async () => {
    const { prisma, service } = serviceOwning({
      id: MIX_ID,
      userId: 'someone-else',
      audioUrl: AUDIO_KEY,
      coverUrl: 'covers/abcd.jpg',
    });

    await expect(service.remove(MIX_ID, USER_ID)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.mix.delete).not.toHaveBeenCalled();
    expect(prisma.deletedSource.upsert).not.toHaveBeenCalled();
    expect(asMock).not.toHaveBeenCalled();
  });

  it('deletes nothing when the mix does not exist', async () => {
    const prisma = createPrismaMock();
    prisma.mix.findUnique.mockResolvedValue(null);
    const service = new MixesService(
      prisma as unknown as PrismaService,
      { resolveCoverUrl: vi.fn() } as unknown as CoverImportService,
      storedFilesOn(prisma, store),
    );

    await expect(service.remove(MIX_ID, USER_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(asMock).not.toHaveBeenCalled();
  });
});

describe('update — the cover it replaces', () => {
  const store = new MemoryFileStore();
  let asMock: MockInstance<MemoryFileStore['delete']>;
  const OLD_COVER = 'covers/old-1111.jpg';
  const NEW_COVER = 'covers/new-2222.jpg';

  function serviceHolding(mix: Record<string, unknown>) {
    const prisma = createPrismaMock();
    prisma.mix.findUnique.mockResolvedValue(mix);
    prisma.mix.update.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve(mixRow(data)),
    );
    return {
      prisma,
      service: new MixesService(
        prisma as unknown as PrismaService,
        { resolveCoverUrl: vi.fn() } as unknown as CoverImportService,
        storedFilesOn(prisma, store),
      ),
    };
  }

  const remoteMix = {
    id: MIX_ID,
    userId: USER_ID,
    audioUrl: null,
    sourceType: SOURCE_TYPE,
    sourceRef: SOURCE_REF,
  };

  beforeEach(() => {
    asMock = vi.spyOn(store, 'delete');
  });

  it('deletes the cover it just replaced', async () => {
    const { service } = serviceHolding({ ...remoteMix, coverUrl: OLD_COVER });

    await service.update(MIX_ID, USER_ID, {}, NEW_COVER);

    expect(asMock).toHaveBeenCalledWith([OLD_COVER]);
  });

  it('deletes nothing when no new cover was uploaded', async () => {
    const { service } = serviceHolding({ ...remoteMix, coverUrl: OLD_COVER });

    await service.update(MIX_ID, USER_ID, { title: 'Retitled' });

    expect(asMock).not.toHaveBeenCalled();
  });

  it('deletes nothing when the mix had no cover to replace', async () => {
    const { service } = serviceHolding({ ...remoteMix, coverUrl: null });

    await service.update(MIX_ID, USER_ID, {}, NEW_COVER);

    expect(asMock).not.toHaveBeenCalled();
  });

  it('never deletes the cover it just set, if the keys somehow match', async () => {
    // multer mints a fresh uuid per upload so this cannot happen today. It is
    // guarded because the cost of being wrong is destroying the live cover.
    const { service } = serviceHolding({ ...remoteMix, coverUrl: NEW_COVER });

    await service.update(MIX_ID, USER_ID, {}, NEW_COVER);

    expect(asMock).not.toHaveBeenCalled();
  });

  it('leaves the old cover alone when the update itself fails', async () => {
    const prisma = createPrismaMock();
    prisma.mix.findUnique.mockResolvedValue({
      ...remoteMix,
      coverUrl: OLD_COVER,
    });
    prisma.mix.update.mockRejectedValue(new Error('write failed'));
    const service = new MixesService(
      prisma as unknown as PrismaService,
      { resolveCoverUrl: vi.fn() } as unknown as CoverImportService,
      storedFilesOn(prisma, store),
    );

    await expect(
      service.update(MIX_ID, USER_ID, {}, NEW_COVER),
    ).rejects.toThrow('write failed');
    // The row still points at it.
    expect(asMock).not.toHaveBeenCalled();
  });

  it('deletes nothing when the mix belongs to someone else', async () => {
    const { service } = serviceHolding({
      ...remoteMix,
      userId: 'someone-else',
      coverUrl: OLD_COVER,
    });

    await expect(
      service.update(MIX_ID, USER_ID, {}, NEW_COVER),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(asMock).not.toHaveBeenCalled();
  });
});

describe('MixesService.resolveAudio', () => {
  const BASES = { r2: 'https://cdn.example', api: 'https://api.example' };

  function serviceFor(mix: Record<string, unknown> | null) {
    const prisma = createPrismaMock();
    prisma.mix.findUnique.mockResolvedValue(mix);
    return new MixesService(
      prisma as unknown as PrismaService,
      { resolveCoverUrl: vi.fn() } as unknown as CoverImportService,
      storedFilesOn(prisma),
    );
  }

  it('redirige temporairement un mix hébergé vers le bucket public', async () => {
    const service = serviceFor({
      audioUrl: AUDIO_KEY,
      sourceType: null,
      sourceRef: null,
    });

    await expect(service.resolveAudio(MIX_ID, BASES)).resolves.toEqual({
      url: `https://cdn.example/${AUDIO_KEY}`,
      // 302 et non 301 : un client qui mémorise la destination annule le seul
      // bénéfice de cette indirection.
      statusCode: 302,
    });
  });

  it('redirige temporairement un mix distant vers sa source', async () => {
    const service = serviceFor({
      audioUrl: null,
      sourceType: 'remote',
      sourceRef: 'https://ailleurs.example/episode.mp3',
    });

    await expect(service.resolveAudio(MIX_ID, BASES)).resolves.toEqual({
      url: 'https://ailleurs.example/episode.mp3',
      statusCode: 302,
    });
  });

  it('refuse un mix Mixcloud par un 404', async () => {
    const service = serviceFor({
      audioUrl: null,
      sourceType: SOURCE_TYPE,
      sourceRef: SOURCE_REF,
    });

    await expect(service.resolveAudio(MIX_ID, BASES)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuse un mix inexistant par un 404', async () => {
    await expect(
      serviceFor(null).resolveAudio(MIX_ID, BASES),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('assertCanEdit — avant toute écriture', () => {
    let prisma: ReturnType<typeof createPrismaMock>;
    let service: MixesService;

    beforeEach(() => {
      prisma = createPrismaMock();
      service = new MixesService(
        prisma as unknown as PrismaService,
        createCoverImportMock() as unknown as CoverImportService,
        storedFilesOn(prisma),
      );
    });

    it('répond 404 sans mix', async () => {
      prisma.mix.findUnique.mockResolvedValue(null);
      await expect(service.assertCanEdit('mix-1', USER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('répond 403 à un autre compte', async () => {
      prisma.mix.findUnique.mockResolvedValue({ id: 'mix-1', userId: 'autre' });
      await expect(service.assertCanEdit('mix-1', USER_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('laisse passer le propriétaire', async () => {
      prisma.mix.findUnique.mockResolvedValue({ id: 'mix-1', userId: USER_ID });
      await expect(
        service.assertCanEdit('mix-1', USER_ID),
      ).resolves.toBeUndefined();
    });
  });
});

describe('MixesService — favoris, écoutes récentes, adresses et tags', () => {
  function harnais() {
    const prisma = {
      ...createPrismaMock(),
      user: {
        findUnique: vi.fn().mockResolvedValue({ id: USER_ID }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      favorite: {
        upsert: vi.fn(),
        deleteMany: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
      },
      playHistory: {
        findMany: vi.fn().mockResolvedValue([{ mix: mixRow() }]),
        count: vi.fn().mockResolvedValue(21),
      },
      $queryRaw: vi.fn().mockResolvedValue([{ tag: 'dub' }, { tag: 'house' }]),
    };
    return {
      prisma,
      sujet: new MixesService(prisma as never, {} as never, {} as never),
    };
  }

  it('met un mix en favori sans créer de doublon', async () => {
    const { sujet, prisma } = harnais();
    prisma.mix.findUnique.mockResolvedValue(mixRow());
    await sujet.addFavorite(USER_ID, MIX_ID);
    expect(prisma.favorite.upsert).toHaveBeenCalledWith({
      where: { userId_mixId: { userId: USER_ID, mixId: MIX_ID } },
      create: { userId: USER_ID, mixId: MIX_ID },
      update: {},
    });
  });

  it('refuse de mettre en favori un mix inexistant', async () => {
    const { sujet, prisma } = harnais();
    prisma.mix.findUnique.mockResolvedValue(null);
    await expect(sujet.addFavorite(USER_ID, MIX_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.favorite.upsert).not.toHaveBeenCalled();
  });

  it('retire un favori, absent ou non', async () => {
    const { sujet, prisma } = harnais();
    await sujet.removeFavorite(USER_ID, MIX_ID);
    expect(prisma.favorite.deleteMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, mixId: MIX_ID },
    });
  });

  it('pagine les écoutes récentes, la dernière d’abord', async () => {
    const { sujet, prisma } = harnais();
    const page = await sujet.listRecentlyPlayed(USER_ID, { page: 2 });

    expect(page).toMatchObject({ total: 21, page: 2, totalPages: 2 });
    expect(page.items).toEqual([expect.objectContaining({ id: MIX_ID })]);
    expect(prisma.playHistory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { playedAt: 'desc' },
        skip: 20,
        take: 20,
      }),
    );
  });

  it('cherche dans l’historique, et le trie par date d’écoute', async () => {
    const { sujet, prisma } = harnais();
    prisma.playHistory.findMany.mockResolvedValue([]);
    prisma.playHistory.count.mockResolvedValue(0);
    await sujet.listRecentlyPlayed(USER_ID, { q: 'dub', sort: 'oldest' });

    const where = {
      userId: USER_ID,
      mix: {
        AND: expect.arrayContaining([
          expect.objectContaining({
            OR: expect.arrayContaining([
              { title: { contains: 'dub', mode: 'insensitive' } },
            ]) as unknown,
          }),
        ]) as unknown,
      },
    };
    expect(prisma.playHistory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, orderBy: { playedAt: 'asc' } }),
    );
    // Le total suit la recherche, sinon les pages seraient fausses.
    expect(prisma.playHistory.count).toHaveBeenCalledWith({ where });
  });

  it('retrouve un mix par son adresse', async () => {
    const { sujet, prisma } = harnais();
    prisma.mix.findUnique.mockResolvedValue(mixRow());
    await expect(sujet.findBySlug('nota', 'a-mix')).resolves.toMatchObject({
      id: MIX_ID,
      isFavorited: false,
    });
    expect(prisma.mix.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_slug: { userId: USER_ID, slug: 'a-mix' } },
      }),
    );
  });

  it('filtre les mix et les favoris d’un compte par son identifiant', async () => {
    const { sujet, prisma } = harnais();
    prisma.mix.findMany.mockResolvedValue([]);
    prisma.mix.count.mockResolvedValue(0);
    await sujet.findAll({ username: 'nota' });
    await sujet.listFavorites(USER_ID, { username: 'nota' });
    const filtre = expect.arrayContaining([
      { userId: { in: [USER_ID] } },
    ]) as unknown;
    expect(prisma.mix.count).toHaveBeenCalledWith({ where: { AND: filtre } });
    expect(prisma.favorite.count).toHaveBeenCalledWith({
      where: { userId: USER_ID, mix: { AND: filtre } },
    });
  });

  it('ne rend rien pour un nom inconnu, plutôt que tout le site', async () => {
    const { sujet, prisma } = harnais();
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.mix.findMany.mockResolvedValue([]);
    prisma.mix.count.mockResolvedValue(0);
    await sujet.findAll({ username: 'fantome' });
    expect(prisma.mix.count).toHaveBeenCalledWith({
      where: {
        AND: expect.arrayContaining([{ userId: { in: [] } }]) as unknown,
      },
    });
    await expect(sujet.findAllTags('fantome')).resolves.toEqual([]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('retrouve un mix par son identifiant', async () => {
    const { sujet, prisma } = harnais();
    prisma.mix.findUnique.mockResolvedValue(
      mixRow({ favorites: [{ id: 'f1' }] }),
    );
    await expect(sujet.findOne(MIX_ID, USER_ID)).resolves.toMatchObject({
      isFavorited: true,
    });
  });

  it('répond 404 à une adresse ou un identifiant inconnus', async () => {
    const { sujet, prisma } = harnais();
    prisma.mix.findUnique.mockResolvedValue(null);
    await expect(sujet.findBySlug('nota', 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(sujet.findOne('x')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('liste les tags, le compte passant en paramètre et non dans le SQL', async () => {
    const { sujet, prisma } = harnais();
    await expect(sujet.findAllTags()).resolves.toEqual(['dub', 'house']);

    await sujet.findAllTags('nota');
    const [sql, ...valeurs] = prisma.$queryRaw.mock.calls[1] as [
      string[],
      ...string[],
    ];
    expect(sql.join('')).not.toContain(USER_ID);
    expect(valeurs).toEqual([USER_ID]);
  });
});

describe('les gestes d’un administrateur', () => {
  const PAGE = 'https://www.musiques-incongrues.net/d/15653-badd-block-mix-2';
  const owned = {
    id: MIX_ID,
    userId: 'owner',
    audioUrl: AUDIO_KEY,
    coverUrl: 'covers/abcd.jpg',
    sourceType: null,
    sourceRef: null,
    sourcePageUrl: PAGE,
  };
  let prisma: ReturnType<typeof createPrismaMock>;
  let store: MemoryFileStore;
  let service: MixesService;

  beforeEach(() => {
    prisma = createPrismaMock();
    prisma.mix.findUnique.mockResolvedValue(owned);
    prisma.mix.update.mockResolvedValue(mixRow({ userId: 'owner' }));
    store = new MemoryFileStore();
    service = new MixesService(
      prisma as unknown as PrismaService,
      createCoverImportMock() as unknown as CoverImportService,
      storedFilesOn(prisma, store),
    );
  });

  it('updateAsAdmin modifie le mix d’un autre', async () => {
    await service.updateAsAdmin(MIX_ID, USER_ID, { title: 'Corrigé' });

    // Ni `userId` ni `slug` : le mix garde son titulaire et son adresse.
    expect(callArg(prisma.mix.update)).toMatchObject({
      where: { id: MIX_ID },
      data: { title: 'Corrigé' },
    });
    expect(
      Object.keys((callArg(prisma.mix.update) as { data: object }).data),
    ).toEqual(['title']);
  });

  it('removeAsAdmin garde la trace au nom du titulaire', async () => {
    await expect(service.removeAsAdmin(MIX_ID)).resolves.toEqual({
      id: MIX_ID,
      userId: 'owner',
    });

    expect(prisma.deletedSource.upsert).toHaveBeenCalledWith({
      where: { userId_sourcePageUrl: { userId: 'owner', sourcePageUrl: PAGE } },
      create: { userId: 'owner', sourcePageUrl: PAGE },
      update: {},
    });
  });

  it('removeAsAdmin efface l’audio et la pochette, après la suppression', async () => {
    const erase = vi.spyOn(store, 'delete');

    await service.removeAsAdmin(MIX_ID);

    expect(erase).toHaveBeenCalledWith([AUDIO_KEY, 'covers/abcd.jpg']);
    expect(erase.mock.invocationCallOrder[0]).toBeGreaterThan(
      prisma.mix.delete.mock.invocationCallOrder[0],
    );
  });

  it.each([
    ['updateAsAdmin', () => service.updateAsAdmin(MIX_ID, USER_ID, {})],
    ['removeAsAdmin', () => service.removeAsAdmin(MIX_ID)],
    ['assertExists', () => service.assertExists(MIX_ID)],
  ])('%s répond 404 pour un mix absent', async (_name, call) => {
    prisma.mix.findUnique.mockResolvedValue(null);

    await expect(call()).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.mix.update).not.toHaveBeenCalled();
    expect(prisma.mix.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['update', () => service.update(MIX_ID, USER_ID, { title: 'x' })],
    ['remove', () => service.remove(MIX_ID, USER_ID)],
  ])('%s refuse toujours un autre compte', async (_name, call) => {
    await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.mix.update).not.toHaveBeenCalled();
    expect(prisma.mix.delete).not.toHaveBeenCalled();
  });
});
