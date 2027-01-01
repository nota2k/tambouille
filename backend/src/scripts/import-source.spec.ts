import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, imports, addMix, createPlaylist, appendMix, r2, fetchAudio } =
  vi.hoisted(() => ({
    prisma: {
      user: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: () => [] },
      playlist: { findFirst: vi.fn(), findMany: () => [] },
      mix: { findFirst: vi.fn(), findMany: () => [] },
      $disconnect: vi.fn(),
    },
    imports: { resolve: vi.fn(), importItem: vi.fn() },
    addMix: vi.fn(),
    r2: {
      putStreamToR2: vi.fn(),
      deleteFromR2: vi.fn(),
      putImageToR2: vi.fn(),
    },
    fetchAudio: vi.fn(),
    createPlaylist: vi.fn(),
    appendMix: vi.fn(),
  }));

vi.mock('@nestjs/core', async (original) => ({
  ...(await original<object>()),
  NestFactory: {
    createApplicationContext: () =>
      Promise.resolve({ get: () => imports, close: vi.fn() }),
  },
}));
vi.mock('../prisma/prisma.service', () => ({
  PrismaService: vi.fn(function () {
    return prisma;
  }),
}));
vi.mock('../mixes/mixes.service', () => ({
  MixesService: vi.fn(function () {
    return { add: addMix };
  }),
}));
vi.mock('../playlists/playlists.service', () => ({
  PlaylistsService: vi.fn(function () {
    return { create: createPlaylist };
  }),
}));
vi.mock('../common/upload.utils', () => r2);
vi.mock('undici', async (original) => ({
  ...(await original<object>()),
  fetch: fetchAudio,
}));
vi.mock('../playlists/playlist-items', () => ({ appendMix }));

import { lancerScript } from '../../test/script-harness';
import { copiedEntry, duPlusAncien, main, parseArgs } from './import-source';

const args = (...plus: string[]) => [
  '--url=https://emissionzero.be/',
  '--user=nota',
  '--playlist=Emission Zéro',
  ...plus,
];

beforeEach(() => {
  vi.resetAllMocks();
  prisma.user.findUnique.mockResolvedValue({ id: 'u1', username: 'Nota' });
  prisma.playlist.findFirst.mockResolvedValue({ id: 'p1' });
  prisma.mix.findFirst.mockResolvedValue(null);
  createPlaylist.mockResolvedValue({ id: 'p2' });
  addMix.mockResolvedValue({ slug: 'zero' });
  r2.putStreamToR2.mockResolvedValue('audio/k.mp3');
  fetchAudio.mockImplementation(() =>
    Promise.resolve(
      new Response('abcd', {
        headers: { 'content-type': 'audio/mpeg', 'content-length': '4' },
      }),
    ),
  );
  imports.resolve.mockResolvedValue({
    kind: 'list',
    items: [
      { ref: 'z:2', title: 'Zéro #2', publishedAt: '2011-02-28' },
      { ref: 'z:1', title: 'Zéro #1', publishedAt: '2011-02-14' },
    ],
  });
  imports.importItem.mockImplementation((ref: string) =>
    Promise.resolve({
      title: `Zéro #${ref.slice(2)}`,
      description: '(invite: JUNIOR)',
      tags: [],
      tracklist: [],
      sourceType: 'remote',
      sourcePageUrl: `https://exemple.fr/#${ref}`,
      sourceRef: `https://exemple.fr/${ref}.mp3`,
    }),
  );
});

describe('parseArgs', () => {
  it.each([
    [['--url=x', '--user=y'], '--playlist est obligatoire'],
    [args('--limit=0'), 'entier positif'],
    [args('--aply'), 'Argument inconnu'],
  ])('refuse %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });
});

it('sans dates, duPlusAncien renverse la liste', () => {
  const items = [
    { ref: 'b', title: 'B' },
    { ref: 'a', title: 'A' },
  ];
  expect(duPlusAncien(items).map(({ ref }) => ref)).toEqual(['a', 'b']);
});

describe('import-source', () => {
  it('à blanc, n’écrit rien', async () => {
    prisma.playlist.findFirst.mockResolvedValue(null);
    const { sortie, code } = await lancerScript(main, args());
    expect(sortie).toContain('À BLANC');
    expect(sortie).toContain('2 à importer, 0 déjà en place, 0 en échec');
    expect(code).toBe(0);
    expect(createPlaylist).not.toHaveBeenCalled();
    expect(addMix).not.toHaveBeenCalled();
    expect(appendMix).not.toHaveBeenCalled();
  });

  it('crée la playlist par date, puis les mix du plus ancien au plus récent', async () => {
    prisma.playlist.findFirst.mockResolvedValue(null);
    await lancerScript(main, args('--apply'));
    expect(createPlaylist).toHaveBeenCalledWith(
      'u1',
      { title: 'Emission Zéro', order: 'date' },
      undefined,
    );
    expect(
      addMix.mock.calls.map(([, mix, rangement]) => [
        (mix as { title: string }).title,
        (mix as { publishedAt: string }).publishedAt,
        rangement as unknown,
      ]),
    ).toEqual([
      [
        'Zéro #1',
        '2011-02-14',
        { playlistId: 'p2', importedAutomatically: true },
      ],
      [
        'Zéro #2',
        '2011-02-28',
        { playlistId: 'p2', importedAutomatically: true },
      ],
    ]);
  });

  it('range un mix déjà là sans le recréer, et avance', async () => {
    prisma.mix.findFirst.mockResolvedValueOnce({ id: 'deja' });
    const { sortie } = await lancerScript(main, args('--apply', '--limit=1'));
    expect(appendMix).toHaveBeenCalledWith(prisma, 'p1', 'deja', true);
    expect(addMix).toHaveBeenCalledTimes(1);
    expect(sortie).toContain('1 importés, 1 déjà en place');
  });

  it('continue après un échec, et le signale', async () => {
    imports.importItem.mockRejectedValueOnce(new Error('panne'));
    const { erreurs, sortie, code } = await lancerScript(main, args('--apply'));
    expect(erreurs).toContain('ÉCHEC Zéro #1');
    expect(sortie).toContain('1 importés, 0 déjà en place, 1 en échec');
    expect(code).toBe(1);
  });

  it('refuse un compte inconnu et l’adresse d’un seul épisode', async () => {
    imports.resolve.mockResolvedValue({ kind: 'mix', mix: {} });
    const seul = await lancerScript(main, args('--apply'));
    expect(seul.erreurs).toContain('un seul épisode');
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.findFirst.mockResolvedValue(null);
    const inconnu = await lancerScript(main, args('--apply'));
    expect(inconnu.erreurs).toContain('Aucun compte');
    expect(inconnu.code).toBe(1);
  });

  it('à blanc avec --copy-audio, ouvre les fichiers sans les envoyer', async () => {
    const { sortie } = await lancerScript(main, args('--copy-audio'));
    expect(fetchAudio).toHaveBeenCalledTimes(2);
    expect(sortie).toContain('2 à importer');
    expect(r2.putStreamToR2).not.toHaveBeenCalled();
    expect(addMix).not.toHaveBeenCalled();
  });

  it('copie l’audio, et garde la page dans la description', async () => {
    await lancerScript(main, args('--copy-audio', '--apply', '--limit=1'));
    expect(r2.putStreamToR2).toHaveBeenCalledWith(
      'audio',
      expect.anything(),
      4,
      'audio/mpeg',
      '.mp3',
    );
    expect(addMix).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        audioUrl: 'audio/k.mp3',
        sourceType: null,
        sourceRef: null,
        sourcePageUrl: null,
        description: '(invite: JUNIOR)\n\nSource : https://exemple.fr/#z:1',
      }),
      { playlistId: 'p1', importedAutomatically: false },
    );
  });

  it('enregistre la durée lue pendant la copie', async () => {
    const fichier = Buffer.alloc(64);
    fichier.set([0xff, 0xfb, 0x90, 0x00]);
    fichier.write('Info', 36, 'latin1');
    fichier.writeUInt32BE(1, 40);
    fichier.writeUInt32BE(137_813, 44);
    fetchAudio.mockResolvedValue(
      new Response(fichier, {
        headers: { 'content-type': 'audio/mpeg', 'content-length': '64' },
      }),
    );
    r2.putStreamToR2.mockImplementation(
      async (_dossier: string, source: AsyncIterable<Uint8Array>) => {
        let recu = 0;
        for await (const partie of source) recu += partie.length;
        expect(recu).toBe(64);
        return 'audio/k.mp3';
      },
    );
    await lancerScript(main, args('--copy-audio', '--apply', '--limit=1'));
    expect(addMix).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ durationSec: 3600 }),
      { playlistId: 'p1', importedAutomatically: false },
    );
  });

  it('donne une copie de la pochette à la playlist et à chaque mix', async () => {
    prisma.playlist.findFirst.mockResolvedValue(null);
    let n = 0;
    r2.putImageToR2.mockImplementation(() =>
      Promise.resolve(`covers/${++n}.webp`),
    );
    await lancerScript(main, args(`--cover=${__filename}`, '--apply'));
    expect(createPlaylist).toHaveBeenCalledWith(
      'u1',
      expect.anything(),
      'covers/1.webp',
    );
    expect(
      addMix.mock.calls.map(
        ([, mix]) => (mix as { coverUrl?: string }).coverUrl,
      ),
    ).toEqual(['covers/2.webp', 'covers/3.webp']);
  });

  it('s’arrête avant tout si la pochette est introuvable', async () => {
    const { code } = await lancerScript(
      main,
      args('--cover=/nulle/part.png', '--apply'),
    );
    expect(code).toBe(1);
    expect(addMix).not.toHaveBeenCalled();
  });

  it('retrouve un mix copié par son titre et sa date', async () => {
    await lancerScript(main, args('--limit=1'));
    expect(prisma.mix.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'u1',
          OR: [
            { sourceRef: 'https://exemple.fr/z:1.mp3' },
            { title: 'Zéro #1', publishedAt: new Date('2011-02-14') },
          ],
        },
      }),
    );
  });

  it('efface l’audio d’un mix refusé', async () => {
    addMix.mockRejectedValue(new Error('refus'));
    const { code } = await lancerScript(main, args('--copy-audio', '--apply'));
    expect(r2.deleteFromR2).toHaveBeenCalledWith(['audio/k.mp3']);
    expect(code).toBe(1);
  });

  it('refuse une page servie à la place du fichier', async () => {
    fetchAudio.mockResolvedValue(
      new Response('<p>', { headers: { 'content-type': 'text/html' } }),
    );
    const { erreurs } = await lancerScript(
      main,
      args('--copy-audio', '--apply', '--limit=1'),
    );
    expect(erreurs).toContain('la source répond 200 (text/html)');
    expect(r2.putStreamToR2).not.toHaveBeenCalled();
  });

  it('ne coupe jamais l’adresse de la source', () => {
    const entree = copiedEntry(
      {
        title: 'Long',
        description: 'a'.repeat(3000),
        tags: [],
        tracklist: [],
        sourceType: 'remote',
        sourceRef: 'https://exemple.fr/a.mp3',
        sourceLabel: 'Exemple',
        sourcePageUrl: 'https://exemple.fr/#a',
      },
      'audio/k.mp3',
    );
    expect(entree.description).toHaveLength(2000);
    expect(entree.description).toMatch(/Source : https:\/\/exemple\.fr\/#a$/);
  });

  it('sort en 2 sur un argument inconnu', async () => {
    expect((await lancerScript(main, ['--aply'])).code).toBe(2);
  });
});
