import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { catchError, type Observable } from 'rxjs';
import { StoredFilesService } from './stored-files.service';

/**
 * Efface les fichiers d'une demande qui échoue.
 *
 * Multer range les fichiers avant que la route ne valide quoi que ce soit : un
 * titre trop long ou un mix d'un autre compte les laisserait derrière. Posé sur
 * toute l'application, pour qu'une nouvelle route de dépôt en hérite.
 */
@Injectable()
export class RefusedUploadInterceptor implements NestInterceptor {
  constructor(private readonly storedFiles: StoredFilesService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError(async (error: unknown) => {
        const request = context.switchToHttp().getRequest<Request>();
        await this.storedFiles.eraseUnreferenced(uploadedKeys(request));
        throw error;
      }),
    );
  }
}

/** Multer range un fichier seul dans `file`, et plusieurs dans `files`. */
function uploadedKeys({ file, files }: Request): (string | undefined)[] {
  const several = Array.isArray(files) ? files : Object.values(files ?? {});
  return [file, ...several.flat()].map(
    (uploaded) => (uploaded as { key?: string } | undefined)?.key,
  );
}
