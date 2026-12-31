import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { FeedsController } from './feeds.controller';
import { FeedsService } from './feeds.service';

@Module({
  imports: [PrismaModule],
  controllers: [FeedsController],
  providers: [FeedsService],
  // Le flux d'une playlist est servi par `PlaylistsModule`, avec ses autres routes.
  exports: [FeedsService],
})
export class FeedsModule {}
