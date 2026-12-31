jest.mock('../common/upload.utils', () => ({ deleteFromR2: jest.fn() }));

import { Logger, NotFoundException } from '@nestjs/common';
import type { SourceItem } from '../imports/source-importer';
import { ChannelSyncService, MAX_ATTEMPTS } from './channel-sync.service';

const HEURE = 60 * 60 * 1000;
const ilYA = (ms: number) => new Date(Date.now() - ms);

interface Ligne {
  ref: string;
  status: string;
  attempts: number;
  updatedAt: Date;
}
interface MixEnBase {
  id: string;
  sourceRef: string;
  channelId: string | null;
}

/**
 * Une base minuscule plutôt que des réponses toutes faites : ce qui compte ici
 * est ce qu'un passage laisse au suivant.
 */
function harnais(options: { items?: SourceItem[]; registre?: Ligne[] } = {}) {
  const source = {
    id: 's1',
    url: 'https://radio.test/rss',
    linkedAt: ilYA(24 * HEURE),
    fetchedAt: ilYA(2 * HEURE),
    lastError: null as string | null,
    channelId: 'c1',
    channel: { userId: 'u1' },
  };
  const registre: Ligne[] = options.registre ?? [];
  const mixes: MixEnBase[] = [];
  const liste = { items: options.items ?? [] };

  const prisma = {
    channelSource: {
      findMany: jest.fn(() =>
        Promise.resolve(source.fetchedAt < ilYA(HEURE) ? [source] : []),
      ),
      findUnique: jest.fn().mockResolvedValue(source),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { fetchedAt?: { lt: Date } };
          data: object;
        }) => {
          if (where.fetchedAt && !(source.fetchedAt < where.fetchedAt.lt)) {
            return Promise.resolve({ count: 0 });
          }
          Object.assign(source, data);
          return Promise.resolve({ count: 1 });
        },
      ),
    },
    channelSourceItem: {
      findMany: jest.fn(() => Promise.resolve(registre.map((l) => ({ ...l })))),
      create: jest.fn(({ data }: { data: Ligne }) => {
        if (registre.some((l) => l.ref === data.ref)) {
          return Promise.reject(
            Object.assign(new Error('unique'), { code: 'P2002' }),
          );
        }
        registre.push({ ...data, updatedAt: new Date() });
        return Promise.resolve();
      }),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { ref: string; OR?: { status: string }[] };
          data: { status: string; attempts?: unknown };
        }) => {
          const ligne = registre.find((l) => l.ref === where.ref);
          if (!ligne) return Promise.resolve({ count: 0 });
          if (where.OR && !where.OR.some((o) => o.status === ligne.status)) {
            return Promise.resolve({ count: 0 });
          }
          ligne.status = data.status;
          if (data.attempts) ligne.attempts += 1;
          ligne.updatedAt = new Date();
          return Promise.resolve({ count: 1 });
        },
      ),
    },
    mix: {
      findFirst: jest.fn(({ where }: { where: { sourceRef: string } }) =>
        Promise.resolve(
          mixes.find((m) => m.sourceRef === where.sourceRef) ?? null,
        ),
      ),
      updateMany: jest.fn(
        ({ where, data }: { where: { id: string }; data: MixEnBase }) => {
          const mix = mixes.find((m) => m.id === where.id && !m.channelId);
          if (mix) mix.channelId = data.channelId;
          return Promise.resolve({ count: mix ? 1 : 0 });
        },
      ),
    },
  };
  const imports = {
    resolve: jest.fn((): Promise<unknown> =>
      Promise.resolve({ kind: 'list', items: liste.items }),
    ),
    importItem: jest.fn((ref: string) =>
      Promise.resolve({ title: ref, sourceRef: `https://audio/${ref}` }),
    ),
  };
  const mixesService = {
    createFromImport: jest.fn(
      (_u: string, imp: { sourceRef: string }, channelId: string) => {
        mixes.push({
          id: `m${mixes.length}`,
          sourceRef: imp.sourceRef,
          channelId,
        });
        return Promise.resolve();
      },
    ),
  };
  const service = new ChannelSyncService(
    prisma as never,
    imports as never,
    mixesService as never,
  );
  return {
    service,
    source,
    registre,
    mixes,
    liste,
    prisma,
    imports,
    mixesService,
    titres: () => mixes.map((m) => m.sourceRef.replace('https://audio/', '')),
    /** Une heure et quelque passe, puis quelqu'un visite. */
    async plusTard() {
      source.fetchedAt = ilYA(2 * HEURE);
      await service.refreshDue();
    },
  };
}

/** Le plus récent d'abord, comme une source les liste. */
function episodes(...jours: number[]): SourceItem[] {
  return jours.map((jour) => ({
    ref: `e${jour}`,
    title: `Épisode ${jour}`,
    publishedAt: ilYA(1000 - jour).toISOString(),
  }));
}

const connu = (ref: string): Ligne => ({
  ref,
  status: 'connu',
  attempts: 0,
  updatedAt: ilYA(48 * HEURE),
});

describe('ChannelSyncService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  it('importe le seul épisode nouveau, daté comme sa source le dit', async () => {
    const h = harnais({ items: episodes(77, 76), registre: [connu('e76')] });
    await h.service.refreshDue();
    expect(h.titres()).toEqual(['e77']);
    expect(h.mixesService.createFromImport).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ publishedAt: h.liste.items[0].publishedAt }),
      'c1',
    );
    expect(h.source.lastError).toBeNull();
  });

  it('laisse un ancien qui rentre dans la liste, et ce qui n’est pas paru', async () => {
    const h = harnais({
      items: [
        { ref: 'futur', title: 'x', publishedAt: '2999-01-01' },
        { ref: 'vieux', title: 'x', publishedAt: '2015-01-01' },
      ],
    });
    await h.service.refreshDue();
    expect(h.titres()).toEqual([]);
    expect(h.registre).toEqual([]);
  });

  it('étale douze épisodes en trois passages, les plus anciens d’abord', async () => {
    const h = harnais({
      items: episodes(12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1),
    });
    await h.service.refreshDue();
    expect(h.titres()).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
    await h.plusTard();
    expect(h.mixes).toHaveLength(10);
    await h.plusTard();
    expect(h.titres()[11]).toBe('e12');
  });

  it('remonte la liste quand rien n’est daté', async () => {
    const h = harnais({
      items: ['c', 'b', 'a'].map((ref) => ({ ref, title: ref })),
    });
    await h.service.refreshDue();
    expect(h.titres()).toEqual(['a', 'b', 'c']);
  });

  it('ne lit la source qu’une fois, pour deux visites comme pour mille', async () => {
    const h = harnais({ items: episodes(1) });
    await Promise.all([
      h.service.refreshDue(),
      h.service.refreshDue(),
      h.service.refreshChannel('c1'),
    ]);
    await h.service.refreshChannel('c1');
    expect(h.imports.resolve).toHaveBeenCalledTimes(1);
    expect(h.titres()).toEqual(['e1']);
  });

  it('cède l’épisode qu’un autre processus vient de réserver', async () => {
    const h = harnais({ items: episodes(1), registre: [connu('e1')] });
    h.prisma.channelSourceItem.findMany.mockResolvedValue([]);
    await h.service.refreshDue();
    expect(h.mixes).toEqual([]);
  });

  it('range un mix déjà déposé à la main au lieu d’en créer un', async () => {
    const h = harnais({ items: episodes(1) });
    h.mixes.push({
      id: 'main',
      sourceRef: 'https://audio/e1',
      channelId: null,
    });
    await h.service.refreshDue();
    expect(h.mixes).toEqual([
      { id: 'main', sourceRef: 'https://audio/e1', channelId: 'c1' },
    ]);
  });

  it('ne recrée pas un mix supprimé, et continue avec les suivants', async () => {
    const h = harnais({ items: episodes(1) });
    await h.service.refreshDue();
    h.mixes.length = 0;
    h.liste.items = episodes(2, 1);
    await h.plusTard();
    expect(h.titres()).toEqual(['e2']);
  });

  it('isole un épisode cassé, le retente, et renonce au cinquième essai', async () => {
    const h = harnais({ items: episodes(3, 2, 1) });
    h.imports.importItem.mockImplementation((ref) =>
      ref === 'e2'
        ? Promise.reject(new NotFoundException('Fichier absent'))
        : Promise.resolve({ title: ref, sourceRef: `https://audio/${ref}` }),
    );
    await h.service.refreshDue();
    expect(h.titres()).toEqual(['e1', 'e3']);
    expect(h.source.lastError).toBe(
      '« Épisode 2 » n’a pas pu être importé : Fichier absent',
    );
    for (let i = 0; i < 6; i++) await h.plusTard();
    const essais = h.imports.importItem.mock.calls.filter(
      ([ref]) => ref === 'e2',
    );
    expect(essais).toHaveLength(MAX_ATTEMPTS);
  });

  it('reprend une réservation abandonnée, pas une réservation en cours', async () => {
    const ligne = (ref: string, age: number): Ligne => ({
      ref,
      status: 'en_cours',
      attempts: 1,
      updatedAt: ilYA(age),
    });
    const h = harnais({
      items: episodes(2, 1),
      registre: [ligne('e1', 2 * HEURE), ligne('e2', 1000)],
    });
    await h.service.refreshDue();
    expect(h.titres()).toEqual(['e1']);
  });

  it('garde la panne d’une source pour son titulaire, sans fuite technique', async () => {
    const h = harnais();
    h.imports.resolve.mockRejectedValueOnce(new NotFoundException('Absente'));
    await h.service.refreshDue();
    expect(h.source.lastError).toBe('La source ne se lit pas : Absente');

    h.imports.resolve.mockRejectedValueOnce(new Error('SELECT secret'));
    await h.plusTard();
    expect(h.source.lastError).toBe(
      'La source ne se lit pas : erreur inattendue',
    );

    h.imports.resolve.mockResolvedValueOnce({ kind: 'mix' });
    await h.plusTard();
    expect(h.source.lastError).toContain('un seul épisode');

    await h.plusTard();
    expect(h.source.lastError).toBeNull();
  });

  it('ne lève jamais : personne ne l’attend', async () => {
    const h = harnais({ items: episodes(1) });
    h.prisma.channelSourceItem.create.mockRejectedValueOnce(new Error('base'));
    await expect(h.service.refreshDue()).resolves.toBeUndefined();
    h.prisma.channelSource.findMany.mockRejectedValueOnce(new Error('base'));
    await expect(h.service.refreshDue()).resolves.toBeUndefined();
    h.prisma.channelSource.findUnique.mockResolvedValueOnce(null);
    await expect(h.service.refreshChannel('x')).resolves.toBeUndefined();
  });
});
