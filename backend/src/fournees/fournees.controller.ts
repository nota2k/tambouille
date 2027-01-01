import { Controller, Get, UseGuards } from '@nestjs/common';
import { OptionalUserId } from '../auth/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { FourneesService } from './fournees.service';

@Controller('fournees')
export class FourneesController {
  constructor(private readonly fournees: FourneesService) {}

  @Get('current')
  @UseGuards(OptionalJwtAuthGuard)
  current(@OptionalUserId() currentUserId?: string) {
    return this.fournees.current(currentUserId);
  }
}
