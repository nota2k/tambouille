import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryFileStore, storedFilesOn } from '../../test/memory-file-store';

type Row = Record<string, string | null>;

/** Une base réduite à ses colonnes de fichiers, avec le filtre qu'on lui passe. */
function base(tables: { user?: Row[]; mix?: Row[]; playlist?: Row[] } = {}) {
  const table = (rows: Row[] = []) => ({
    findUnique: vi.fn(() => Promise.resolve(rows[0] ?? null)),
    findMany: vi.fn(({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(
        rows.filter((row) =>
          Object.entries(where).every(([column, filter]) => {
            if (column === 'userId') return true;
            const among = (filter as { in?: string[] }).in;
            const value = row[column] ?? null;
            return value !== null && (!among || among.includes(value));
          }),
        ),
      ),
    ),
  });
  return {
    user: table(tables.user),
    mix: table(tables.mix),
    playlist: table(tables.playlist),
  };
}

describe('StoredFilesService', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  describe('remplacer', () => {
    it('efface l’ancienne image avec ses variantes, et garde la neuve', async () => {
      const store = new MemoryFileStore('covers/a.webp', 'covers/a-400.webp');
      const files = storedFilesOn(base(), store);
      const neuve = await files.storeImage('covers', Buffer.from('x'));
      await files.eraseReplaced('covers/a.webp', neuve);
      expect(store.keys()).toContain(neuve);
      expect(store.keys().join()).not.toContain('covers/a');
    });

    it('n’efface rien si la clé est la même', async () => {
      const store = new MemoryFileStore('covers/a.webp');
      await storedFilesOn(base(), store).eraseReplaced(
        'covers/a.webp',
        'covers/a.webp',
      );
      expect(store.keys()).toEqual(['covers/a.webp']);
    });
  });

  it('un effacement raté va au journal sans rien faire échouer', async () => {
    const store = new MemoryFileStore();
    vi.spyOn(store, 'delete').mockRejectedValue(new Error('R2 en panne'));
    await expect(
      storedFilesOn(base(), store).erase(['audio/a.mp3']),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  it('ne demande jamais d’effacer une adresse distante ou un vide', async () => {
    const store = new MemoryFileStore();
    const effacer = vi.spyOn(store, 'delete');
    await storedFilesOn(base(), store).erase([
      null,
      undefined,
      'https://ailleurs.test/a.jpg',
    ]);
    expect(effacer).not.toHaveBeenCalled();
  });

  describe('enregistrer', () => {
    it('rend le résultat, et garde le fichier', async () => {
      const store = new MemoryFileStore('audio/a.mp3');
      await expect(
        storedFilesOn(base(), store).eraseOnFailure(['audio/a.mp3'], () =>
          Promise.resolve('mix'),
        ),
      ).resolves.toBe('mix');
      expect(store.keys()).toEqual(['audio/a.mp3']);
    });

    it('en cas d’échec, efface le fichier et laisse passer l’erreur', async () => {
      const store = new MemoryFileStore('audio/a.mp3');
      await expect(
        storedFilesOn(base(), store).eraseOnFailure(['audio/a.mp3'], () =>
          Promise.reject(new Error('refusé')),
        ),
      ).rejects.toThrow('refusé');
      expect(store.keys()).toEqual([]);
    });

    it.each([
      ['mix', 'audioUrl'],
      ['mix', 'coverUrl'],
      ['user', 'avatarUrl'],
      ['user', 'coverUrl'],
      ['playlist', 'coverUrl'],
    ])('garde un fichier que %s.%s désigne déjà', async (table, column) => {
      const store = new MemoryFileStore('covers/a.webp', 'covers/b.webp');
      await storedFilesOn(
        base({ [table]: [{ [column]: 'covers/a.webp' }] }),
        store,
      ).eraseUnreferenced(['covers/a.webp', 'covers/b.webp']);
      expect(store.keys()).toEqual(['covers/a.webp']);
    });

    it('garde tout quand la base ne répond pas', async () => {
      const store = new MemoryFileStore('covers/a.webp');
      const prisma = base();
      prisma.mix.findMany.mockRejectedValue(new Error('base coupée'));
      await storedFilesOn(prisma, store).eraseUnreferenced(['covers/a.webp']);
      expect(store.keys()).toEqual(['covers/a.webp']);
      expect(warn).toHaveBeenCalled();
    });
  });

  describe('supprimer un compte', () => {
    const tables = {
      user: [{ avatarUrl: 'avatars/a.webp', coverUrl: 'banners/b.webp' }],
      mix: [
        { audioUrl: 'audio/1.mp3', coverUrl: 'covers/1.webp' },
        { audioUrl: null, coverUrl: null },
      ],
      playlist: [{ coverUrl: 'covers/p.webp' }],
    };
    const siens = [
      'avatars/a.webp',
      'banners/b.webp',
      'audio/1.mp3',
      'covers/1.webp',
      'covers/p.webp',
    ];

    it('efface l’audio et toutes les images du compte, et rien d’autre', async () => {
      const store = new MemoryFileStore(...siens, 'audio/autre.mp3');
      const supprimer = vi.fn(() => {
        // Le compte part d'abord, ses fichiers ensuite.
        expect(store.keys()).toHaveLength(6);
        return Promise.resolve();
      });
      const prisma = base(tables);
      await storedFilesOn(prisma, store).eraseWithAccount('u1', supprimer);
      expect(supprimer).toHaveBeenCalledOnce();
      expect(store.keys()).toEqual(['audio/autre.mp3']);
      for (const { findMany } of [prisma.mix, prisma.playlist]) {
        expect(findMany.mock.calls[0][0].where).toEqual({ userId: 'u1' });
      }
    });

    it('n’efface rien si le compte n’a pas pu être supprimé', async () => {
      const store = new MemoryFileStore(...siens);
      await expect(
        storedFilesOn(base(tables), store).eraseWithAccount('u1', () =>
          Promise.reject(new Error('base coupée')),
        ),
      ).rejects.toThrow('base coupée');
      expect(store.keys()).toEqual(siens);
    });
  });

  describe('chercher les oublis', () => {
    it('rend les vieux fichiers que rien ne désigne', async () => {
      const store = new MemoryFileStore(
        'audio/1.mp3',
        'audio/perdu.mp3',
        'covers/1.webp',
        'covers/1-400.webp',
        'covers/perdue-400.webp',
        'covers/entiere.webp',
      );
      // Un envoi en cours : rien ne le désigne encore.
      store.put('audio/neuf.mp3', new Date());
      const { orphans, total } = await storedFilesOn(
        base({
          mix: [
            { audioUrl: 'audio/1.mp3', coverUrl: 'covers/1.webp' },
            { coverUrl: 'https://fichiers.test/covers/entiere.webp' },
          ],
        }),
        store,
      ).orphans();
      expect(total).toBe(7);
      expect(orphans.map(({ key }) => key)).toEqual([
        'audio/perdu.mp3',
        'covers/perdue-400.webp',
      ]);
    });

    it('refuse une base vide devant un stockage plein', async () => {
      await expect(
        storedFilesOn(base(), new MemoryFileStore('audio/1.mp3')).orphans(),
      ).rejects.toThrow('pas la bonne');
    });
  });
});
