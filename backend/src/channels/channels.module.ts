import { forwardRef, Module } from '@nestjs/common';
import { FeedsModule } from '../feeds/feeds.module';
import { ImportsModule } from '../imports/imports.module';
import { MixesModule } from '../mixes/mixes.module';
import { ChannelSourceService } from './channel-source.service';
import { ChannelSyncService } from './channel-sync.service';
import {
  ChannelsController,
  UserChannelsController,
} from './channels.controller';
import { ChannelsService } from './channels.service';

@Module({
  // La relecture des sources pend à `GET /mixes` et crée des mix : les deux
  // modules ont besoin l'un de l'autre, comme `IncongruesModule`.
  imports: [ImportsModule, FeedsModule, forwardRef(() => MixesModule)],
  controllers: [ChannelsController, UserChannelsController],
  providers: [ChannelsService, ChannelSourceService, ChannelSyncService],
  exports: [ChannelSyncService],
})
export class ChannelsModule {}
