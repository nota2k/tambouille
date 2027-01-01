import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryFileStore } from '../../test/memory-file-store';
import { lancerScript } from '../../test/script-harness';

interface Doubles {
  prisma: Record<string, unknown>;
  store: unknown;
}
const doubles = vi.hoisted((): Doubles => ({ prisma: {}, store: null }));
vi.mock('../prisma/prisma.service', () => ({
  PrismaService: vi.fn(function () {
    return doubles.prisma;
  }),
}));
vi.mock('../stored-files/r2-file-store', () => ({
  R2FileStore: vi.fn(function () {
    return doubles.store;
  }),
}));

import { isOnline, main } from './clean-stored-files';

describe('clean-stored-files', () => {
  let store: MemoryFileStore;

  beforeEach(() => {
    vi.stubEnv('FRONTEND_URL', 'https://tambouille.test');
    store = new MemoryFileStore('audio/1.mp3', 'audio/perdu.mp3');
    doubles.store = store;
    const rien = { findMany: () => Promise.resolve([]) };
    doubles.prisma = {
      mix: {
        findMany: () =>
          Promise.resolve([{ audioUrl: 'audio/1.mp3', coverUrl: null }]),
      },
      user: rien,
      playlist: rien,
      $disconnect: vi.fn(),
    };
  });
  afterEach(() => vi.unstubAllEnvs());

  it('à blanc, liste sans rien effacer', async () => {
    const { sortie, code } = await lancerScript(main, []);
    expect(sortie).toContain('audio/perdu.mp3');
    expect(sortie).toContain('1 fichiers que rien ne désigne sur 2');
    expect(store.keys()).toHaveLength(2);
    expect(code).toBe(0);
  });

  it('avec --apply, n’efface que les oublis', async () => {
    const { sortie, code } = await lancerScript(main, ['--apply']);
    expect(sortie).toContain('1 effacés, 0 en échec');
    expect(store.keys()).toEqual(['audio/1.mp3']);
    expect(code).toBe(0);
  });

  it('signale ce qui n’a pas pu être effacé', async () => {
    vi.spyOn(store, 'delete').mockResolvedValue();
    const { sortie, code } = await lancerScript(main, ['--apply']);
    expect(sortie).toContain('0 effacés, 1 en échec');
    expect(code).toBe(1);
  });

  it('refuse --apply hors de la production', async () => {
    vi.stubEnv('FRONTEND_URL', 'http://localhost:5173');
    const { erreurs, code } = await lancerScript(main, ['--apply']);
    expect(erreurs).toContain('Refusé');
    expect(store.keys()).toHaveLength(2);
    expect(code).toBe(2);
  });

  it('refuse un argument inconnu, et rend 1 sur une panne', async () => {
    expect((await lancerScript(main, ['--aply'])).code).toBe(2);
    doubles.prisma.mix = {
      findMany: () => Promise.reject(new Error('base coupée')),
    };
    const { erreurs, code } = await lancerScript(main, []);
    expect(erreurs).toContain('base coupée');
    expect(code).toBe(1);
  });

  it.each([
    ['https://tambouille.test', true],
    ['https://localhost:5173', false],
    ['http://tambouille.test', false],
    ['n’importe quoi', false],
    [undefined, false],
  ])('%s est en ligne : %s', (url, attendu) => {
    expect(isOnline(url)).toBe(attendu);
  });
});
