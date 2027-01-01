import { Injectable, Logger } from '@nestjs/common';
import { fetchCover } from '../common/cover-source';
import { StoredFilesService } from '../stored-files/stored-files.service';

/**
 * Imports the cover the user picked at the source. The fetch happens here, at
 * mix creation, rather than at import time: the mix does not exist until the
 * user submits the form.
 *
 * A failure returns null rather than throwing. A missing cover is an
 * annoyance; a refused create is lost work.
 */
@Injectable()
export class CoverImportService {
  private readonly logger = new Logger(CoverImportService.name);

  constructor(private readonly storedFiles: StoredFilesService) {}

  /** The R2 object key the cover was stored under, or null if it could not be fetched. */
  async importFromUrl(coverSourceUrl: string): Promise<string | null> {
    try {
      const cover = await fetchCover(coverSourceUrl);
      return await this.storedFiles.storeImage('covers', cover.buffer);
    } catch (err) {
      this.logger.warn(
        `Pochette non importée depuis ${coverSourceUrl}: ${String(err)}`,
      );
      return null;
    }
  }

  /**
   * La pochette à enregistrer : un fichier envoyé l'emporte toujours sur une
   * pochette distante.
   *
   * Extraite du contrôleur pour que le chemin automatique n'en tienne pas une
   * seconde copie — un mix importé à la main aurait sa pochette et un mix
   * automatique non, dès le premier changement ici.
   *
   * `undefined` et non `null` : c'est ce qu'attend `files.coverUrl` de
   * `MixesService.create`.
   */
  async resolveCoverUrl(
    uploadedKey: string | undefined,
    coverSourceUrl: string | undefined,
  ): Promise<string | undefined> {
    if (uploadedKey) return uploadedKey;
    if (!coverSourceUrl) return undefined;
    // Au mieux : une source dont la pochette échoue rend quand même un mix.
    return (await this.importFromUrl(coverSourceUrl)) ?? undefined;
  }
}
