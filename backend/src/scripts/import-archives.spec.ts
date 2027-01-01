import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, r2, createMix, createPlaylist, getPost } = vi.hoisted(() => {
  const prisma = {
    user: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: () => [] },
    playlist: { findFirst: vi.fn(), findMany: () => [] },
    mix: { findFirst: vi.fn(), findMany: () => [] },
    $disconnect: vi.fn(),
  };
  const r2 = { putStreamToR2: vi.fn(), deleteFromR2: vi.fn() };
  const createMix = vi.fn();
  const createPlaylist = vi.fn();
  const getPost = vi.fn();
  return { prisma, r2, createMix, createPlaylist, getPost };
});

vi.mock('../prisma/prisma.service', () => ({
  PrismaService: vi.fn(function () {
    return prisma;
  }),
}));
vi.mock('../common/upload.utils', () => r2);
vi.mock('../mixes/mixes.service', () => ({
  MixesService: vi.fn(function () {
    return { add: createMix };
  }),
}));
vi.mock('../mixes/cover-import.service', () => ({
  CoverImportService: vi.fn(),
}));
vi.mock('../playlists/playlists.service', () => ({
  PlaylistsService: vi.fn(function () {
    return { create: createPlaylist };
  }),
}));
vi.mock('../imports/flarum.client', () => ({
  FORUM_ORIGIN: 'https://www.musiques-incongrues.net',
  FlarumClient: vi.fn(function () {
    return { getPost };
  }),
}));

import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { lancerScript } from '../../test/script-harness';
import {
  describeEpisode,
  main,
  manifestSchema,
  openAudio,
  parseArgs,
  parseMessage,
} from './import-archives';

/** La forme relevée sur le forum, discussion 12548. */
const MESSAGE =
  'Bonjour à tout-e-s,<br><br>Cette semaine, Le Secret célèbre l?été au c?ur de Lorient. Envie ?<br><br>' +
  '<a href="https://www.mixcloud.com/x">Le Secret 10.16</a><br><br>Avec :  <br>' +
  '<b>Serpentwithfeet</b> : A comma (Apparition EP, Secretly Canadian 2020)<br>' +
  '<b>YG &amp; Nas</b>: Fight the power (2020 remix)<br>Mareaboba : Lúcidos<br>[1ère partie : interview]<br><br>Bonne écoute,<br>Syd';

let dossier: string;
const args = (...plus: string[]) => [
  `--manifest=${join(dossier, 'm.json')}`,
  `--source=${dossier}`,
  '--user=tristan',
  '--playlist=Le Secret',
  ...plus,
];
const manifeste = (episodes: unknown) =>
  writeFile(join(dossier, 'm.json'), JSON.stringify(episodes));
const EPISODES = [
  { file: 'a.mp3', title: 'A', publishedAt: '2020-06-23', post: '12548/1' },
  { file: 'b.mp3', title: 'B' },
];

beforeEach(async () => {
  vi.clearAllMocks();
  dossier = await mkdtemp(join(tmpdir(), 'archives-'));
  await writeFile(join(dossier, 'a.mp3'), 'aaaa');
  await writeFile(join(dossier, 'b.mp3'), 'bb');
  await manifeste(EPISODES);
  prisma.user.findUnique.mockResolvedValue(null);
  prisma.user.findFirst.mockResolvedValue({ id: 'u1', username: 'Tristan' });
  prisma.playlist.findFirst.mockResolvedValue({ id: 'c1' });
  prisma.mix.findFirst.mockResolvedValue(null);
  createPlaylist.mockResolvedValue({ id: 'c2' });
  createMix.mockResolvedValue({ slug: 'le-secret-10-16' });
  getPost.mockResolvedValue({ contentHtml: MESSAGE });
  r2.putStreamToR2.mockResolvedValue('audio/k.mp3');
});
afterEach(() => rm(dossier, { recursive: true }));

describe('parseMessage', () => {
  it('tire le titre, le texte et les morceaux', () => {
    expect(parseMessage(MESSAGE)).toEqual({
      title: 'Le Secret 10.16',
      description:
        'Cette semaine, Le Secret célèbre l’été au cœur de Lorient. Envie ?',
      tracklist: [
        {
          artist: 'Serpentwithfeet',
          title: 'A comma (Apparition EP, Secretly Canadian 2020)',
          timecodeSec: 0,
        },
        {
          artist: 'YG & Nas',
          title: 'Fight the power (2020 remix)',
          timecodeSec: 0,
        },
        { artist: 'Mareaboba', title: 'Lúcidos', timecodeSec: 0 },
      ],
    });
  });

  it('ne devine pas de titre sans la ligne « Avec »', () => {
    expect(parseMessage('Salut<br>Du texte')).toEqual({
      title: undefined,
      description: 'Du texte',
      tracklist: [],
    });
  });
});

it('garde le lien du forum entier sous la borne du formulaire', () => {
  const texte = describeEpisode('x'.repeat(3000), '12548/1');
  expect(texte).toHaveLength(2000);
  expect(texte).toMatch(/\/d\/12548\/1$/);
});

describe('parseArgs', () => {
  it.each([
    [['--apply'], /--manifest est obligatoire/],
    [['--aply'], /--aply/],
    [
      ['--manifest=m', '--source=http://x', '--user=u', '--playlist=c'],
      /https/,
    ],
    [
      ['--manifest=m', '--source=d', '--user=u', '--playlist=c', '--limit=0'],
      /--limit/,
    ],
  ])('refuse %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });
});

it('accepte encore `--channel`, le nom d’avant la fusion', () => {
  expect(
    parseArgs([
      '--manifest=m',
      '--source=d',
      '--user=u',
      '--channel=Le Secret',
    ]),
  ).toMatchObject({ playlist: 'Le Secret' });
});

it('refuse un manifeste qui sortirait du dossier', () => {
  expect(
    manifestSchema.safeParse([{ file: '../a.mp3', title: 'A' }]).success,
  ).toBe(false);
});

describe('openAudio en WebDAV', () => {
  const repond = (corps: string, type: string) =>
    vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(corps, {
        headers: { 'content-type': type, 'content-length': '4' },
      }),
    );
  afterEach(() => vi.restoreAllMocks());

  it('encode le nom du fichier', async () => {
    const appel = repond('aaaa', 'audio/mpeg');
    expect((await openAudio('https://nuage/x/', 'a#2 b.mp3')).size).toBe(4);
    expect(appel.mock.calls[0][0]).toBe('https://nuage/x/a%232%20b.mp3');
  });

  it('refuse une page de connexion', async () => {
    repond('html', 'text/html');
    await expect(openAudio('https://nuage/x', 'a.mp3')).rejects.toThrow('html');
  });
});

describe('import-archives', () => {
  it('à blanc, n’écrit rien, pas même la playlist', async () => {
    prisma.playlist.findFirst.mockResolvedValue(null);
    const { sortie, code } = await lancerScript(main, args());
    expect(code).toBe(0);
    expect(sortie).toContain('Le Secret 10.16, 2020-06-23, 3 morceaux');
    expect(sortie).toContain('2 à importer');
    expect(createPlaylist).not.toHaveBeenCalled();
    expect(r2.putStreamToR2).not.toHaveBeenCalled();
    expect(createMix).not.toHaveBeenCalled();
  });

  it('à blanc, signale un fichier absent du dossier', async () => {
    await rm(join(dossier, 'b.mp3'));
    const { sortie, erreurs, code } = await lancerScript(main, args());
    expect(erreurs).toContain('ÉCHEC b.mp3');
    expect(sortie).toContain('1 à importer, 0 déjà en place, 1 en échec');
    expect(code).toBe(1);
  });

  it('garde le titre du manifeste quand le forum en donne un autre', async () => {
    getPost.mockResolvedValue({ contentHtml: 'Épisode 7.1<br>Avec :<br>' });
    const { sortie } = await lancerScript(main, args('--limit=1'));
    expect(sortie).toContain('a.mp3 → A, 2020-06-23, 0 morceaux');
  });

  it('crée la playlist, envoie l’audio puis le mix', async () => {
    prisma.playlist.findFirst.mockResolvedValue(null);
    const { sortie } = await lancerScript(main, args('--apply', '--limit=1'));
    expect(createPlaylist).toHaveBeenCalledWith('u1', {
      title: 'Le Secret',
      order: 'date',
    });
    expect(r2.putStreamToR2).toHaveBeenCalledTimes(1);
    expect(createMix).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        title: 'Le Secret 10.16',
        publishedAt: '2020-06-23',
        artist: 'Le Secret',
        tags: ['radio'],
        audioUrl: 'audio/k.mp3',
      }),
      { playlistId: 'c2' },
    );
    expect(sortie).toContain('/mixes/Tristan/le-secret-10-16');
  });

  it('relancé, saute ce qui est en place et avance', async () => {
    prisma.mix.findFirst.mockResolvedValueOnce({ id: 'deja' });
    const { sortie } = await lancerScript(main, args('--apply', '--limit=1'));
    expect(sortie).toContain('1 importés, 1 déjà en place');
    expect(createMix).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ title: 'B', description: undefined }),
      expect.anything(),
    );
  });

  it('efface l’audio d’un mix refusé et continue', async () => {
    createMix.mockRejectedValueOnce(new Error('refus'));
    const { sortie, code } = await lancerScript(main, args('--apply'));
    expect(r2.deleteFromR2).toHaveBeenCalledWith(['audio/k.mp3']);
    expect(sortie).toContain('1 importés, 0 déjà en place, 1 en échec');
    expect(code).toBe(1);
  });

  it('s’arrête sur un compte inconnu', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    const { code, erreurs } = await lancerScript(main, args('--apply'));
    expect(code).toBe(1);
    expect(erreurs).toContain('tristan');
    expect(createPlaylist).not.toHaveBeenCalled();
  });

  it('sort en 2 sur un argument inconnu', async () => {
    expect((await lancerScript(main, ['--aply'])).code).toBe(2);
  });
});
