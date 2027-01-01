import { Module } from '@nestjs/common';
import { MixesModule } from '../mixes/mixes.module';
import { AdminMixesController } from './admin-mixes.controller';
import { AdminMixesService } from './admin-mixes.service';

/** Les routes du backoffice. Elles appellent les mêmes services que le site. */
@Module({
  imports: [MixesModule],
  controllers: [AdminMixesController],
  providers: [AdminMixesService],
})
export class AdminModule {}
