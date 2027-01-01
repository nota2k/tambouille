import { clesDeVariantes } from '../src/common/image-variantes';
import type { PrismaService } from '../src/prisma/prisma.service';
import { FileStore, type StoredFile } from '../src/stored-files/file-store';
import { StoredFilesService } from '../src/stored-files/stored-files.service';

/** Le stockage des tests : même contrat que R2, sans réseau ni identifiants. */
export class MemoryFileStore extends FileStore {
  private readonly files = new Map<string, StoredFile>();

  constructor(...keys: string[]) {
    super();
    for (const key of keys) this.put(key);
  }

  put(key: string, modifiedAt = new Date(0), bytes = 1): void {
    this.files.set(key, { key, bytes, modifiedAt });
  }

  keys(): string[] {
    return [...this.files.keys()];
  }

  putImage(directory: string): Promise<string> {
    const key = `${directory}/image-${this.files.size}.webp`;
    for (const each of [key, ...clesDeVariantes(key)]) this.put(each);
    return Promise.resolve(key);
  }

  delete(keys: readonly string[]): Promise<void> {
    for (const key of keys.flatMap((k) => [k, ...clesDeVariantes(k)])) {
      this.files.delete(key);
    }
    return Promise.resolve();
  }

  async *list(): AsyncGenerator<StoredFile> {
    yield* await Promise.resolve([...this.files.values()]);
  }
}

/** Le vrai service, sur la base et le stockage donnés. */
export function storedFilesOn(
  prisma: unknown,
  store: FileStore = new MemoryFileStore(),
): StoredFilesService {
  return new StoredFilesService(prisma as PrismaService, store);
}
