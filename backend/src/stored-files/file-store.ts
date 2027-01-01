/** Un fichier tel que le stockage le décrit. */
export interface StoredFile {
  key: string;
  bytes: number;
  modifiedAt: Date;
}

/**
 * Là où vivent les fichiers déposés : R2 en service, la mémoire dans les tests.
 *
 * Une classe et non une `interface` : Nest a besoin d'une valeur pour injecter.
 */
export abstract class FileStore {
  /** Range une image et ses variantes, et rend la clé de l'originale. */
  abstract putImage(directory: string, original: Buffer): Promise<string>;

  /** Efface ces fichiers et leurs variantes. Ne lève jamais. */
  abstract delete(keys: readonly string[]): Promise<void>;

  /** Tout ce que Tambouille a rangé, variantes comprises. */
  abstract list(): AsyncIterable<StoredFile>;
}
