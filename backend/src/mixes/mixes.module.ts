import { forwardRef, Module } from '@nestjs/common';
import { MixesService } from './mixes.service';
import { MixesController } from './mixes.controller';
import { CoverImportService } from './cover-import.service';
import { IncongruesModule } from '../incongrues/incongrues.module';
import { PlaylistsModule } from '../playlists/playlists.module';
import { ImportsModule } from '../imports/imports.module';
import { MixSourceService } from './mix-source.service';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';

@Module({
  // `IncongruesModule` importe déjà `MixesModule` (Task 7) : le contrôleur a
  // maintenant besoin de `IncongruesSyncService` pour le filet de rattrapage,
  // ce qui referme la boucle. `forwardRef` des deux côtés est la seule façon
  // dont Nest peut résoudre un cycle entre modules.
  // `PlaylistsModule` est dans le même cas.
  imports: [
    forwardRef(() => IncongruesModule),
    forwardRef(() => PlaylistsModule),
    ImportsModule,
  ],
  // Le menu d'abord : `GET /mixes/:id` prendrait `menu` pour un identifiant.
  controllers: [MenuController, MixesController],
  providers: [MixesService, CoverImportService, MixSourceService, MenuService],
  exports: [MixesService, CoverImportService, MixSourceService],
})
export class MixesModule {}
