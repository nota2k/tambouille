import { Injectable } from '@nestjs/common';
import {
  deleteFromR2,
  listerObjetsR2,
  putImageToR2,
} from '../common/upload.utils';
import { FileStore, type StoredFile } from './file-store';

/** Les répertoires que le serveur écrit. Le reste du bucket n'est pas à lui. */
const DIRECTORIES = ['audio', 'covers', 'avatars', 'banners'];

@Injectable()
export class R2FileStore extends FileStore {
  putImage(directory: string, original: Buffer): Promise<string> {
    return putImageToR2(directory, original);
  }

  delete(keys: readonly string[]): Promise<void> {
    return deleteFromR2(keys);
  }

  async *list(): AsyncGenerator<StoredFile> {
    for (const directory of DIRECTORIES) yield* listerObjetsR2(directory);
  }
}
