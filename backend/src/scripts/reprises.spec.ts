import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Les six reprises, menées de bout en bout sur des doubles de la base et de
 * R2. Leur promesse commune est dangereuse à casser sans bruit : à blanc, rien
 * n'est écrit ; et un élément en échec n'arrête pas les autres.
 */
const { prisma, r2, image, disque, reseau } = vi.hoisted(() => {
  const prisma = {
    mix: { findMany: vi.fn(), update: vi.fn() },
    user: { findMany: vi.fn(), update: vi.fn() },
    $disconnect: vi.fn(),
  };
  const r2 = {
    R2_CACHE_CONTROL: 'public, max-age=31536000, immutable',
    deleteFromR2: vi.fn(),
    enTetesDeR2: vi.fn(),
    getBufferFromR2: vi.fn(),
    getRangeFromR2: vi.fn(),
    listerClesR2: vi.fn(),
    poserCacheControlR2: vi.fn(),
    putBufferToR2: vi.fn(),
    putBufferToR2At: vi.fn(),
  };
  const image = { toWebp: vi.fn(), toWebpLargeur: vi.fn() };
  const disque = {
    readFile: vi.fn(),
    writeFile: vi.fn(),
    unlink: vi.fn(),
  };
  const reseau = { safeFetch: vi.fn(), getCloudcast: vi.fn() };
  return { prisma, r2, image, disque, reseau };
});

vi.mock('../../generated/prisma/client', () => ({
  PrismaClient: vi.fn(function () {
    return prisma;
  }),
}));
vi.mock('@prisma/adapter-pg', () => ({ PrismaPg: vi.fn() }));
vi.mock('../common/upload.utils', () => r2);
vi.mock('../common/image', () => image);
vi.mock('../common/safe-fetch', () => ({ safeFetch: reseau.safeFetch }));
vi.mock('../mixcloud/mixcloud.service', async () => ({
  ...(await vi.importActual<object>('../mixcloud/mixcloud.service')),
  MixcloudService: vi.fn(function () {
    return { getCloudcast: reseau.getCloudcast };
  }),
}));
vi.mock('fs/promises', async () => ({
  ...(await vi.importActual<object>('fs/promises')),
  ...disque,
}));

import { PrismaClient } from '../../generated/prisma/client';
import { lancerScript } from '../../test/script-harness';
import { main as cacheControl } from './backfill-cache-control';
import { main as durees } from './backfill-durations';
import { main as slugs } from './backfill-slugs';
import { main as pagesSource } from './backfill-source-page-urls';
import { main as variantes } from './backfill-variantes';
import { main as webp } from './backfill-webp';

/** Un générateur comme `listerClesR2`, sur des clés connues par préfixe. */
function bucket(contenu: Record<string, string[]>) {
  r2.listerClesR2.mockImplementation(async function* (prefixe: string) {
    await Promise.resolve();
    yield* contenu[prefixe] ?? [];
  });
}

beforeEach(() => {
  vi.mocked(PrismaClient).mockImplementation(function () {
    return prisma as never;
  });
  for (const double of [
    prisma.mix.findMany,
    prisma.mix.update,
    prisma.user.findMany,
    prisma.user.update,
    prisma.$disconnect,
    r2.deleteFromR2,
    r2.enTetesDeR2,
    r2.getBufferFromR2,
    r2.getRangeFromR2,
    r2.poserCacheControlR2,
    r2.putBufferToR2,
    r2.putBufferToR2At,
    ...Object.values(image),
    ...Object.values(disque),
    ...Object.values(reseau),
  ]) {
    double.mockReset();
  }
  prisma.mix.findMany.mockResolvedValue([]);
  prisma.user.findMany.mockResolvedValue([]);
  disque.unlink.mockResolvedValue(undefined);
  bucket({});
});

describe.each([
  ['backfill-cache-control', cacheControl],
  ['backfill-durations', durees],
  ['backfill-slugs', slugs],
  ['backfill-source-page-urls', pagesSource],
  ['backfill-webp', webp],
])('%s — la ligne de commande', (nom, main) => {
  it('sort en 2 sur un argument inconnu, sans ouvrir la base', async () => {
    const { code, erreurs } = await lancerScript(main, ['--aply']);
    expect(code).toBe(2);
    expect(erreurs).toContain(`Usage : ${nom}`);
    expect(prisma.mix.findMany).not.toHaveBeenCalled();
  });

  it('affiche son usage et s’arrête là', async () => {
    const { code, sortie } = await lancerScript(main, ['--help']);
    expect(code).toBe(0);
    expect(sortie).toBe((await lancerScript(main, ['-h'])).sortie);
    expect(sortie).toContain(nom);
    expect(prisma.mix.findMany).not.toHaveBeenCalled();
  });
});

describe('backfill-durations', () => {
  const mix = (id: string, over: object) => ({
    id,
    title: `Mix ${id}`,
    audioUrl: null,
    sourceType: null,
    sourceRef: null,
    ...over,
  });
  const HEBERGE = mix('r2', { audioUrl: 'audio/a.mp3' });
  const DISTANT = mix('loin', {
    sourceType: 'remote',
    sourceRef: 'https://ailleurs.test/b.mp3',
  });
  const MIXCLOUD = mix('mc', {
    sourceType: 'mixcloud',
    sourceRef: '/Notamusic/vorwerk/',
  });
  const SOUNDCLOUD = mix('sc', {
    sourceType: 'soundcloud',
    sourceRef: 'https://soundcloud.com/a/b',
  });

  /** Un mp3 de 128 kbit/s précédé d'une étiquette ID3 de 2 Mio. */
  const ID3 = 2 * 1024 * 1024 + 10;
  function mp3(frames: number, enTete: boolean): Buffer {
    const one = Buffer.alloc(417);
    one.set([0xff, 0xfb, 0x90, 0x00]);
    const son = Buffer.concat(Array.from({ length: frames }, () => one));
    if (enTete) {
      son.write('Info', 36, 'latin1');
      son.writeUInt32BE(1, 40);
      son.writeUInt32BE(137_813, 44);
    }
    const id3 = Buffer.alloc(ID3);
    id3.write('ID3', 'latin1');
    id3.set([0x01, 0x00, 0x00, 0x00], 6); // 2^21 octets
    return Buffer.concat([id3, son]);
  }
  const extrait = (fichier: Buffer, start: number, length: number) =>
    fichier.subarray(start, start + length);

  beforeEach(() => {
    const annonce = mp3(400, true);
    const constant = mp3(4000, false);
    r2.getRangeFromR2.mockImplementation(
      (_cle: string, start: number, length: number) =>
        Promise.resolve({
          bytes: extrait(annonce, start, length),
          size: annonce.length,
        }),
    );
    reseau.safeFetch.mockImplementation(
      (_url: string, { range }: { range: { start: number; length: number } }) =>
        Promise.resolve({
          body: extrait(constant, range.start, range.length),
          totalBytes: constant.length,
        }),
    );
    reseau.getCloudcast.mockResolvedValue({ audioLengthSec: 2889 });
    prisma.mix.findMany.mockResolvedValue([
      HEBERGE,
      DISTANT,
      MIXCLOUD,
      SOUNDCLOUD,
    ]);
  });

  it('à blanc, annonce les durées et ce qui reste, sans rien écrire', async () => {
    const { code, sortie } = await lancerScript(durees, []);
    expect(sortie).toContain('1:00:00  [à blanc]   ← Mix r2');
    expect(sortie).toContain('48:09  [à blanc]   ← Mix mc');
    expect(sortie).toContain('Mix sc\n    https://soundcloud.com/a/b');
    expect(sortie).toContain('3 durées posées, 1 introuvables, 0 en échec');
    expect(prisma.mix.update).not.toHaveBeenCalled();
    expect(prisma.$disconnect).toHaveBeenCalled();
    expect(code).toBe(0);
  });

  it('écrit la durée annoncée, calculée ou donnée par Mixcloud', async () => {
    await lancerScript(durees, ['--apply']);
    expect(prisma.mix.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { durationSec: null } }),
    );
    expect(
      prisma.mix.update.mock.calls.map(([appel]) => appel as unknown),
    ).toEqual([
      { where: { id: 'r2' }, data: { durationSec: 3600 } },
      // 4000 trames de 417 octets, à 128 kbit/s.
      { where: { id: 'loin' }, data: { durationSec: 104 } },
      { where: { id: 'mc' }, data: { durationSec: 2889 } },
    ]);
  });

  it('ne devine rien d’un fichier sans trames ni d’un serveur sans taille', async () => {
    prisma.mix.findMany.mockResolvedValue([HEBERGE, DISTANT]);
    r2.getRangeFromR2.mockResolvedValue({
      bytes: Buffer.alloc(4096),
      size: 9000,
    });
    reseau.safeFetch.mockResolvedValue({ body: Buffer.alloc(10) });
    const { sortie } = await lancerScript(durees, ['--apply']);
    expect(sortie).toContain('0 durées posées, 2 introuvables');
    expect(prisma.mix.update).not.toHaveBeenCalled();
  });

  it('nomme un mix en échec, continue, et sort en 1', async () => {
    r2.getRangeFromR2.mockRejectedValue(new Error('503'));
    const { code, sortie, erreurs } = await lancerScript(durees, ['--apply']);
    expect(erreurs).toContain('ÉCHEC Mix r2');
    expect(sortie).toContain('2 durées posées, 1 introuvables, 1 en échec');
    expect(code).toBe(1);
  });
});

describe('backfill-slugs', () => {
  const MIXES = [
    { id: 'a', title: 'Mix 57', slug: 'mix-57', userId: 'u1' },
    { id: 'b', title: 'Mix 57', slug: null, userId: 'u1' },
    { id: 'c', title: 'Mix 57', slug: null, userId: 'u1' },
    { id: 'd', title: 'Mix 57', slug: null, userId: 'u2' },
  ];

  it('à blanc, annonce les mêmes adresses mais n’écrit rien', async () => {
    prisma.mix.findMany.mockResolvedValue(MIXES);
    const { sortie } = await lancerScript(slugs, []);

    expect(sortie).toContain('mix-57-2  [à blanc]');
    expect(sortie).toContain('mix-57-3  [à blanc]');
    expect(sortie).toContain('3 slugs posés, 1 déjà remplis, 0 en échec');
    expect(prisma.mix.update).not.toHaveBeenCalled();
    expect(prisma.$disconnect).toHaveBeenCalled();
  });

  it('numérote les doublons d’un compte sans toucher à ceux d’un autre', async () => {
    prisma.mix.findMany.mockResolvedValue(MIXES);
    const { code, sortie } = await lancerScript(slugs, ['--apply']);

    expect(
      prisma.mix.update.mock.calls.map(([appel]) => appel as unknown),
    ).toEqual([
      { where: { id: 'b' }, data: { slug: 'mix-57-2' } },
      { where: { id: 'c' }, data: { slug: 'mix-57-3' } },
      { where: { id: 'd' }, data: { slug: 'mix-57' } },
    ]);
    expect(code).toBe(0);
    expect(sortie).toContain('20260829120100_mix_slug_obligatoire');
  });

  it('nomme un mix en échec, continue, et sort en 1', async () => {
    prisma.mix.findMany.mockResolvedValue(MIXES);
    prisma.mix.update.mockRejectedValueOnce(new Error('verrou'));
    const { code, erreurs, sortie } = await lancerScript(slugs, ['--apply']);

    expect(code).toBe(1);
    expect(erreurs).toContain('ÉCHEC b');
    expect(prisma.mix.update).toHaveBeenCalledTimes(3);
    // La migration suivante échouerait : ne pas inviter à la lancer.
    expect(sortie).not.toContain('mix_slug_obligatoire');
  });
});

describe('backfill-source-page-urls', () => {
  const MIXES = [
    {
      id: 'a',
      title: 'Chez Mixcloud',
      sourceType: 'mixcloud',
      sourceRef: '/Notamusic/vorwerk/',
    },
    {
      id: 'b',
      title: 'Orphelin',
      sourceType: 'audio',
      sourceRef: 'https://ailleurs.test/a.mp3',
    },
    {
      id: 'c',
      title: 'Illisible',
      sourceType: 'audio',
      sourceRef: 'pas-une-url',
    },
  ];

  it('à blanc, montre la page déduite et liste ce qui reste', async () => {
    prisma.mix.findMany.mockResolvedValue(MIXES);
    const { code, sortie } = await lancerScript(pagesSource, []);

    expect(sortie).toContain('https://www.mixcloud.com/Notamusic/vorwerk/');
    expect(sortie).toContain('Orphelin\n    https://ailleurs.test/a.mp3');
    expect(sortie).toContain('1 pages posées, 2 sans page retrouvée');
    expect(prisma.mix.update).not.toHaveBeenCalled();
    // Une source muette n'est pas une panne : la reprise passe en déploiement.
    expect(code).toBe(0);
  });

  it('n’écrit que les pages retrouvées', async () => {
    prisma.mix.findMany.mockResolvedValue(MIXES);
    await lancerScript(pagesSource, ['--apply']);
    expect(prisma.mix.update).toHaveBeenCalledTimes(1);
    expect(prisma.mix.update).toHaveBeenCalledWith({
      where: { id: 'a' },
      data: { sourcePageUrl: 'https://www.mixcloud.com/Notamusic/vorwerk/' },
    });
  });
});

describe('backfill-cache-control', () => {
  beforeEach(() => {
    bucket({
      audio: ['audio/a.mp3', 'audio/b.mp3'],
      covers: ['covers/ok.webp', 'covers/sans-type', 'covers/casse.webp'],
    });
    r2.enTetesDeR2.mockImplementation((cle: string) => {
      if (cle === 'covers/casse.webp') return Promise.reject(new Error('503'));
      return Promise.resolve({
        cacheControl:
          cle === 'covers/ok.webp' ? r2.R2_CACHE_CONTROL : undefined,
        contentType: cle === 'covers/sans-type' ? undefined : 'audio/mpeg',
      });
    });
  });

  it('à blanc, ne réécrit aucun en-tête', async () => {
    const { sortie } = await lancerScript(cacheControl, ['--only=audio']);
    expect(sortie).toContain('audio/a.mp3  [à blanc]');
    expect(sortie).toContain('2 en-têtes posés');
    expect(r2.poserCacheControlR2).not.toHaveBeenCalled();
  });

  it('redonne son type à chaque objet, et s’arrête à la limite', async () => {
    await lancerScript(cacheControl, ['--apply', '--only=audio', '--limit=1']);
    expect(r2.poserCacheControlR2.mock.calls).toEqual([
      ['audio/a.mp3', 'audio/mpeg'],
    ]);
  });

  // Réécrire sans type rendrait la pochette téléchargeable au lieu d'affichée.
  it('refuse un objet sans type, survit à un objet illisible, et sort en 1', async () => {
    const { code, sortie, erreurs } = await lancerScript(cacheControl, [
      '--apply',
    ]);
    expect(erreurs).toContain('covers/sans-type : aucun Content-Type');
    expect(erreurs).toContain('covers/casse.webp');
    expect(sortie).toContain('2 en-têtes posés, 1 déjà à jour, 2 en échec');
    expect(code).toBe(1);
  });
});

describe('backfill-variantes', () => {
  beforeEach(() => {
    prisma.mix.findMany.mockResolvedValue([
      { id: 'm1', coverUrl: 'covers/a.webp' },
      { id: 'm2', coverUrl: 'https://ailleurs.test/b.jpg' },
      { id: 'm3', coverUrl: 'covers/faite.webp' },
    ]);
    bucket({
      covers: [
        'covers/a-400.webp',
        'covers/faite-400.webp',
        'covers/faite-800.webp',
      ],
    });
    r2.getBufferFromR2.mockResolvedValue(Buffer.from('image'));
    image.toWebpLargeur.mockResolvedValue({
      buffer: Buffer.alloc(2048),
      contentType: 'image/webp',
    });
  });

  it('affiche son usage', async () => {
    const { sortie } = await lancerScript(variantes, ['--help']);
    expect(sortie).toContain('backfill-variantes');
  });

  it('à blanc, compte ce qui manque sans rien télécharger', async () => {
    const { sortie } = await lancerScript(variantes, []);
    expect(sortie).toContain('covers/a.webp → 1 à produire');
    expect(sortie).toContain(
      '1 variantes à écrire, 3 déjà présentes, 1 hors périmètre, 0 en échec',
    );
    expect(r2.getBufferFromR2).not.toHaveBeenCalled();
    expect(r2.putBufferToR2At).not.toHaveBeenCalled();
  });

  it('ne produit que la largeur absente', async () => {
    const { sortie } = await lancerScript(variantes, [
      '--apply',
      '--only=covers',
    ]);
    expect(image.toWebpLargeur).toHaveBeenCalledWith(expect.any(Buffer), 800);
    expect(r2.putBufferToR2At.mock.calls.map(([cle]) => cle as string)).toEqual(
      ['covers/a-800.webp'],
    );
    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(sortie).toContain('2 Kio ajoutés');
  });

  it.each([
    ['la lecture', () => r2.getBufferFromR2.mockRejectedValue(new Error('x'))],
    ['l’écriture', () => r2.putBufferToR2At.mockRejectedValue(new Error('x'))],
  ])('sort en 1 quand %s échoue', async (_cas, casser) => {
    casser();
    const { code, sortie } = await lancerScript(variantes, ['--apply']);
    expect(sortie).toContain('1 en échec');
    expect(code).toBe(1);
  });
});

describe('backfill-webp', () => {
  const AVANT = Buffer.alloc(4 * 1024 * 1024);
  const APRES = Buffer.alloc(1024 * 1024);

  beforeEach(() => {
    prisma.mix.findMany.mockResolvedValue([
      { id: 'm1', coverUrl: 'covers/a.jpg' },
      { id: 'm2', coverUrl: 'https://ailleurs.test/b.jpg' },
    ]);
    r2.getBufferFromR2.mockResolvedValue(AVANT);
    disque.readFile.mockResolvedValue(AVANT);
    r2.putBufferToR2.mockResolvedValue('covers/neuve.webp');
    image.toWebp.mockResolvedValue({
      buffer: APRES,
      contentType: 'image/webp',
      extension: '.webp',
    });
  });

  it('à blanc, annonce le gain sans rien écrire ni supprimer', async () => {
    const { sortie } = await lancerScript(webp, []);
    expect(sortie).toContain('(−75 %)  [à blanc]');
    expect(sortie).toContain('1 converties, 0 déjà en WebP, 1 hors périmètre');
    expect(sortie).toContain('4.0 Mo → 1.0 Mo');
    expect(r2.putBufferToR2).not.toHaveBeenCalled();
    expect(prisma.mix.update).not.toHaveBeenCalled();
    expect(r2.deleteFromR2).not.toHaveBeenCalled();
  });

  // L'ordre protège d'une interruption : supprimer avant d'avoir mis la
  // colonne à jour laisserait un mix sans pochette.
  it('écrit la neuve, met la colonne à jour, puis supprime l’ancienne', async () => {
    await lancerScript(webp, ['--apply', '--only=covers']);
    expect(prisma.mix.update).toHaveBeenCalledWith({
      where: { id: 'm1' },
      data: { coverUrl: 'covers/neuve.webp' },
    });
    expect(r2.deleteFromR2).toHaveBeenCalledWith(['covers/a.jpg']);

    const [ecriture] = r2.putBufferToR2.mock.invocationCallOrder;
    const [colonne] = prisma.mix.update.mock.invocationCallOrder;
    const [suppression] = r2.deleteFromR2.mock.invocationCallOrder;
    expect(ecriture).toBeLessThan(colonne);
    expect(colonne).toBeLessThan(suppression);
  });

  it('garde l’originale avec --keep-original', async () => {
    await lancerScript(webp, ['--apply', '--keep-original']);
    expect(prisma.mix.update).toHaveBeenCalled();
    expect(r2.deleteFromR2).not.toHaveBeenCalled();
  });

  it('traite un fichier resté sur disque à côté de l’ancien, jamais par-dessus', async () => {
    prisma.mix.findMany.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValueOnce([
      { id: 'u1', avatarUrl: '/uploads/avatars/a.png', coverUrl: null },
    ]);
    await lancerScript(webp, ['--apply', '--only=avatars']);

    const [[chemin]] = disque.writeFile.mock.calls as [[string]];
    expect(chemin).toMatch(/uploads\/avatars\/[\w-]+\.webp$/);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: {
        avatarUrl: expect.stringMatching(
          /^\/uploads\/avatars\/[\w-]+\.webp$/,
        ) as string,
      },
    });
    expect(disque.unlink).toHaveBeenCalledWith(
      expect.stringMatching(/uploads\/avatars\/a\.png$/),
    );
  });

  it('saute une image déjà convertie : la reprise se relance sans risque', async () => {
    image.toWebp.mockResolvedValue({ buffer: AVANT });
    const { sortie } = await lancerScript(webp, ['--apply']);
    expect(sortie).toContain('0 converties, 1 déjà en WebP');
    expect(prisma.mix.update).not.toHaveBeenCalled();
  });

  it('signale une image illisible et sort en 1', async () => {
    r2.getBufferFromR2.mockRejectedValue(new Error('absent'));
    const { code, erreurs } = await lancerScript(webp, ['--apply']);
    expect(erreurs).toContain('ÉCHEC covers/a.jpg');
    expect(code).toBe(1);
  });
});
