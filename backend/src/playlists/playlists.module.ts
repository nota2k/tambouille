import { forwardRef, Module } from '@nestjs/common';
import { FeedsModule } from '../feeds/feeds.module';
import { ImportsModule } from '../imports/imports.module';
import { MixesModule } from '../mixes/mixes.module';
import { PlaylistSourceService } from './playlist-source.service';
import { PlaylistSyncService } from './playlist-sync.service';
import {
  PlaylistFeedController,
  PlaylistsController,
  UserPlaylistsController,
} from './playlists.controller';
import { PlaylistsService } from './playlists.service';

@Module({
  // La relecture des sources pend à `GET /mixes` et crée des mix : les deux
  // modules ont besoin l'un de l'autre, comme `IncongruesModule`.
  imports: [ImportsModule, FeedsModule, forwardRef(() => MixesModule)],
  controllers: [
    PlaylistsController,
    PlaylistFeedController,
    UserPlaylistsController,
  ],
  providers: [PlaylistsService, PlaylistSourceService, PlaylistSyncService],
  exports: [PlaylistSyncService],
})
export class PlaylistsModule {}
