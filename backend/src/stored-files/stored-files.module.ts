import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FileStore } from './file-store';
import { R2FileStore } from './r2-file-store';
import { RefusedUploadInterceptor } from './refused-upload.interceptor';
import { StoredFilesService } from './stored-files.service';

/** Global, comme `PrismaModule` : mix, playlists et comptes en ont besoin. */
@Global()
@Module({
  providers: [
    StoredFilesService,
    { provide: FileStore, useClass: R2FileStore },
    { provide: APP_INTERCEPTOR, useClass: RefusedUploadInterceptor },
  ],
  exports: [StoredFilesService],
})
export class StoredFilesModule {}
