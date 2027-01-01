import { FileInterceptor } from '@nestjs/platform-express';
import {
  COVER_MAX_BYTES,
  fileFilterFor,
  IMAGE_MIME_TYPES,
  r2StorageFor,
  type UploadedFile,
} from '../common/upload.utils';
import type { StoredFilesService } from '../stored-files/stored-files.service';
import type { CoverImportService } from './cover-import.service';
import type { UpdateMixDto } from './dto/update-mix.dto';

/** Reçoit la pochette d'un mix modifié, pour le titulaire comme pour un administrateur. */
export const CoverUploadInterceptor = FileInterceptor('cover', {
  storage: r2StorageFor('covers'),
  fileFilter: fileFilterFor(IMAGE_MIME_TYPES),
  limits: { fileSize: COVER_MAX_BYTES },
});

/**
 * Enregistre une modification de mix avec sa pochette, envoyée ou relue à la
 * source. À appeler après le contrôle des droits : inutile de télécharger une
 * image pour une modification refusée.
 */
export async function saveWithCover<T extends object>(
  {
    coverImport,
    storedFiles,
  }: { coverImport: CoverImportService; storedFiles: StoredFilesService },
  dto: UpdateMixDto,
  file: UploadedFile | undefined,
  write: (coverUrl?: string) => Promise<T>,
): Promise<T & { pochetteNonImportee: boolean }> {
  // Un import raté rend `undefined` : la pochette actuelle reste.
  const coverUrl = await coverImport.resolveCoverUrl(
    file?.key,
    dto.coverSourceUrl,
  );
  const mix = await storedFiles.eraseOnFailure([coverUrl], () =>
    write(coverUrl),
  );
  // Dit au formulaire que la pochette qu'il montrait en aperçu n'a pas été
  // prise : sans ça, l'ancienne reste en silence alors que l'écran
  // promettait la nouvelle.
  const pochetteNonImportee =
    !file && Boolean(dto.coverSourceUrl) && coverUrl === undefined;
  return { ...mix, pochetteNonImportee };
}
