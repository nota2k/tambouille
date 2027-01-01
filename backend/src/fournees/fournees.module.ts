import { Module } from '@nestjs/common';
import { AdminFourneesController } from './admin-fournees.controller';
import { FourneesController } from './fournees.controller';
import { FourneesService } from './fournees.service';

@Module({
  controllers: [FourneesController, AdminFourneesController],
  providers: [FourneesService],
})
export class FourneesModule {}
