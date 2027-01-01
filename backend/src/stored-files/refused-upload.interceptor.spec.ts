import {
  ConflictException,
  Controller,
  Post,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import {
  FileFieldsInterceptor,
  FileInterceptor,
} from '@nestjs/platform-express';
import type { StorageEngine } from 'multer';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { monterControleurs, type Client } from '../../test/http-harness';
import { MemoryFileStore, storedFilesOn } from '../../test/memory-file-store';
import { RefusedUploadInterceptor } from './refused-upload.interceptor';
import { StoredFilesService } from './stored-files.service';

let store: MemoryFileStore;
const refuser = vi.fn();

/** Range comme le fait le moteur de R2 : avant que la route ne s'exécute. */
const storage: StorageEngine = {
  _handleFile(_request, file, callback) {
    file.stream.resume();
    file.stream.on('end', () => {
      const key = `covers/${file.fieldname}.webp`;
      store.put(key);
      callback(null, { key } as never);
    });
  },
  _removeFile: (_request, _file, callback) => callback(null),
};

@Controller('essai')
class EssaiController {
  @Post('un')
  @UseInterceptors(FileInterceptor('cover', { storage }))
  un(@UploadedFile() file: unknown) {
    refuser(file);
  }

  @Post('plusieurs')
  @UseInterceptors(
    FileFieldsInterceptor([{ name: 'audio' }, { name: 'cover' }], { storage }),
  )
  plusieurs(@UploadedFiles() files: unknown) {
    refuser(files);
  }

  @Post('sans')
  sans() {
    refuser();
  }
}

describe('RefusedUploadInterceptor', () => {
  let client: Client;
  const rien = { findMany: () => Promise.resolve([]) };

  beforeAll(async () => {
    store = new MemoryFileStore();
    client = await monterControleurs(
      [EssaiController],
      [
        {
          provide: StoredFilesService,
          useValue: storedFilesOn(
            { mix: rien, user: rien, playlist: rien },
            store,
          ),
        },
        { provide: APP_INTERCEPTOR, useClass: RefusedUploadInterceptor },
      ],
    );
  });
  afterAll(() => client.fermer());
  // Les accolades comptent : Vitest rappellerait la fonction rendue.
  beforeEach(() => {
    refuser.mockReset();
  });

  const envoyer = (route: string, ...champs: string[]) =>
    champs.reduce(
      (requete, champ) => requete.attach(champ, Buffer.from('x'), 'a.webp'),
      client.anonyme('post', `/essai/${route}`),
    );
  const refus = () => {
    throw new ConflictException('refusé');
  };

  it('garde le fichier d’une demande acceptée', async () => {
    await envoyer('un', 'cover').expect(201);
    expect(store.keys()).toEqual(['covers/cover.webp']);
  });

  it.each([
    ['un', ['cover']],
    ['plusieurs', ['audio', 'cover']],
  ])('efface ceux d’une demande refusée (%s)', async (route, champs) => {
    refuser.mockImplementation(refus);
    await envoyer(route, ...champs).expect(409);
    expect(refuser).toHaveBeenCalled();
    expect(store.keys()).toEqual([]);
  });

  it('laisse passer l’erreur d’une route sans fichier', async () => {
    refuser.mockImplementation(refus);
    await envoyer('sans').expect(409);
  });
});
