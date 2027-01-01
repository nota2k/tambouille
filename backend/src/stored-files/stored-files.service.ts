import { Injectable, Logger } from '@nestjs/common';
import { clesDeVariantes } from '../common/image-variantes';
import { r2KeysOnly } from '../common/r2-keys';
import { PrismaService } from '../prisma/prisma.service';
import { FileStore, type StoredFile } from './file-store';

type Key = string | null | undefined;

/** Un fichier plus récent peut appartenir à un envoi encore en cours. */
const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Les fichiers déposés : l'audio et les images que Tambouille garde, et qu'elle
 * doit effacer.
 *
 * Deux règles valent partout. La base change d'abord, le fichier part ensuite :
 * au pire il reste un fichier que rien ne désigne, jamais une page sans son
 * audio. Et un effacement raté n'annule pas ce que la personne a demandé : il
 * va au journal.
 */
@Injectable()
export class StoredFilesService {
  private readonly logger = new Logger(StoredFilesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly store: FileStore,
  ) {}

  /** Range une image et ses variantes, et rend sa clé. */
  storeImage(directory: string, original: Buffer): Promise<string> {
    return this.store.putImage(directory, original);
  }

  /** À appeler une fois que la base ne désigne plus ces fichiers. */
  async erase(keys: readonly Key[]): Promise<void> {
    const stored = r2KeysOnly(keys);
    if (stored.length === 0) return;
    try {
      await this.store.delete(stored);
    } catch (error) {
      this.logger.warn(`Fichiers non effacés : ${String(error)}`);
    }
  }

  /** Efface l'ancien fichier d'une colonne qui vient d'en recevoir un autre. */
  async eraseReplaced(previous: Key, current: Key): Promise<void> {
    if (previous !== current) await this.erase([previous]);
  }

  /**
   * Lance `save`, qui doit enregistrer ces fichiers. S'il échoue, ils sont
   * effacés et l'erreur continue sa route.
   */
  async eraseOnFailure<T>(
    keys: readonly Key[],
    save: () => Promise<T>,
  ): Promise<T> {
    try {
      return await save();
    } catch (error) {
      await this.eraseUnreferenced(keys);
      throw error;
    }
  }

  /**
   * Efface ceux de ces fichiers que la base ne désigne pas. Une demande peut
   * échouer après avoir enregistré : son fichier est alors en service.
   */
  async eraseUnreferenced(keys: readonly Key[]): Promise<void> {
    const candidates = r2KeysOnly(keys);
    if (candidates.length === 0) return;
    try {
      const used = await this.referenced(candidates);
      await this.erase(candidates.filter((key) => !used.has(key)));
    } catch (error) {
      // Dans le doute, on garde.
      this.logger.warn(
        `Fichiers gardés faute de vérification : ${String(error)}`,
      );
    }
  }

  /**
   * Supprime un compte par `deleteAccount`, puis tous les fichiers qu'il avait
   * déposés. La base efface ses mix en cascade : il faut relever leurs fichiers
   * avant.
   */
  async eraseWithAccount(
    userId: string,
    deleteAccount: () => Promise<unknown>,
  ): Promise<void> {
    const [user, mixes, playlists] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { avatarUrl: true, coverUrl: true },
      }),
      this.prisma.mix.findMany({
        where: { userId },
        select: { audioUrl: true, coverUrl: true },
      }),
      this.prisma.playlist.findMany({
        where: { userId },
        select: { coverUrl: true },
      }),
    ]);
    await deleteAccount();
    await this.erase([
      user?.avatarUrl,
      user?.coverUrl,
      ...mixes.flatMap((mix) => [mix.audioUrl, mix.coverUrl]),
      ...playlists.map((playlist) => playlist.coverUrl),
    ]);
  }

  /** Les fichiers rangés depuis plus d'un jour que rien ne désigne. */
  async orphans(): Promise<{ orphans: StoredFile[]; total: number }> {
    const files: StoredFile[] = [];
    for await (const file of this.store.list()) files.push(file);

    // La base après le stockage : un fichier mis en service entre-temps est vu.
    const used = await this.referenced();
    if (files.length > 0 && used.size === 0) {
      throw new Error(
        'La base ne désigne aucun fichier : ce n’est sans doute pas la bonne',
      );
    }
    // `répertoire/nom`, même si la colonne porte une adresse entière : dans un
    // script qui efface, un doute profite au fichier.
    const kept = new Set(
      [...used]
        .map((value) => value.split('/').slice(-2).join('/'))
        .flatMap((key) => [key, ...clesDeVariantes(key)]),
    );
    const limit = Date.now() - ORPHAN_MIN_AGE_MS;
    return {
      total: files.length,
      orphans: files.filter(
        ({ key, modifiedAt }) => !kept.has(key) && modifiedAt.getTime() < limit,
      ),
    };
  }

  /**
   * Ce que les colonnes de fichiers contiennent, parmi ces clés ou en tout.
   *
   * Seul endroit qui énumère les colonnes de fichiers : une colonne oubliée ici
   * ferait passer ses fichiers pour des oublis.
   */
  private async referenced(among?: string[]): Promise<Set<string>> {
    const value = among ? { in: among } : { not: null };
    const [audios, covers, avatars, banners, playlistCovers] =
      await Promise.all([
        this.prisma.mix.findMany({
          where: { audioUrl: value },
          select: { audioUrl: true },
        }),
        this.prisma.mix.findMany({
          where: { coverUrl: value },
          select: { coverUrl: true },
        }),
        this.prisma.user.findMany({
          where: { avatarUrl: value },
          select: { avatarUrl: true },
        }),
        this.prisma.user.findMany({
          where: { coverUrl: value },
          select: { coverUrl: true },
        }),
        this.prisma.playlist.findMany({
          where: { coverUrl: value },
          select: { coverUrl: true },
        }),
      ]);
    return new Set(
      [
        ...audios.map((row) => row.audioUrl),
        ...avatars.map((row) => row.avatarUrl),
        ...[...covers, ...banners, ...playlistCovers].map(
          (row) => row.coverUrl,
        ),
      ].filter((value) => value !== null),
    );
  }
}
