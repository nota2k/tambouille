import { Module } from '@nestjs/common';
import { MixesModule } from '../mixes/mixes.module';
import { UsersModule } from '../users/users.module';
import { AdminMixesController } from './admin-mixes.controller';
import { AdminMixesService } from './admin-mixes.service';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';

/** Les routes du backoffice. Elles appellent les mêmes services que le site. */
@Module({
  imports: [MixesModule, UsersModule],
  controllers: [AdminMixesController, AdminUsersController],
  providers: [AdminMixesService, AdminUsersService],
})
export class AdminModule {}
